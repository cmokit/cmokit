// The operator's restore path (NFR-07, ADR-0030): one brand back to a minute in the last 30 days with
// its store's point-in-time recovery, or rebuilt from a nightly copy in the locked bucket, and a drill
// that proves both work. It runs from the restore workflow, never from a page.
//
// A restore must not bring back a person who deleted their account (ADR-0053). Deleting an account
// writes a deletion record to the same locked bucket, kept as long as the copies it overrides, and
// every restore does again what each record since the restored moment did. A record holds the
// person's id, their brands, and hashes of the address and Instagram account they were forgotten by.

import { forgottenHash, type StoreBackup } from './customer.ts';
import type { Manifest } from './backup.ts';

/** The part of an R2 bucket the restore path reads and writes. */
export interface RestoreBucket {
  put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
}

export interface Deletion {
  person: string;
  /** When the account was deleted, in milliseconds. */
  at: number;
  /** The brands the person was a user of. */
  brands: string[];
  /** Hashes of the address and Instagram account they were taken off the waitlist by. */
  forgotten: string[];
}

/** What the restore path does to one brand's store. */
export interface BrandStore {
  /** Sets the store to come back at a moment, as milliseconds or a bookmark, when it next starts; returns the bookmark that undoes it. */
  pointInTime(to: number | string): Promise<string>;
  /** The bookmark for a moment, as milliseconds, or for now. Bookmarks sort in the order of the history. */
  bookmark(at?: number): Promise<string>;
  /** Stops the store, so it starts again restored. */
  restart(): Promise<void>;
  restore(copy: StoreBackup): Promise<{ rows: Record<string, number> }>;
  forgetAgain(people: string[], forgotten: string[]): Promise<void>;
}

export interface RestoreDeps {
  bucket: RestoreBucket;
  /** A brand's store, made fresh each time, since a restart breaks the one before. */
  brand(slug: string): BrandStore;
  /** The brand that runs CMOKit's waitlist, whose entries deleted people were taken off. */
  owner?: string;
}

const json = { httpMetadata: { contentType: 'application/json' } };

/** Writes the record of a deleted account, before anything is deleted, so a cut-short delete is still recorded. */
export async function recordDeletion(bucket: RestoreBucket, person: string, brands: string[], email: string | null, instagram: string | null, at = Date.now()): Promise<void> {
  const forgotten = [
    ...(email ? [await forgottenHash('email', email)] : []),
    ...(instagram ? [await forgottenHash('instagram', instagram)] : []),
  ];
  const record: Deletion = { person, at, brands, forgotten };
  await bucket.put(`deletions/${new Date(at).toISOString()}-${person}.json`, JSON.stringify(record), json);
}

/** The accounts deleted after a moment, oldest first. */
export async function deletionsSince(bucket: RestoreBucket, since: number): Promise<Deletion[]> {
  const found: Deletion[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: 'deletions/', ...(cursor ? { cursor } : {}) });
    for (const { key } of page.objects) {
      const object = await bucket.get(key);
      if (!object) continue;
      const record = JSON.parse(await object.text()) as Deletion;
      if (record.at > since) found.push(record);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found.sort((a, b) => a.at - b.at);
}

/** Does to a restored brand what each account deleted since the moment did to it. Returns how many deletions it did again. */
export async function forgetAgain(deps: RestoreDeps, slug: string, since: number, into = slug): Promise<number> {
  const records = (await deletionsSince(deps.bucket, since)).filter((r) => r.brands.includes(slug) || slug === deps.owner);
  if (!records.length) return 0;
  await deps.brand(into).forgetAgain(
    records.filter((r) => r.brands.includes(slug)).map((r) => r.person),
    slug === deps.owner ? records.flatMap((r) => r.forgotten) : [],
  );
  return records.length;
}

/** Puts a brand back as it was at a moment in the last 30 days, and returns the bookmark that undoes it. */
export async function restoreToTime(deps: RestoreDeps, slug: string, at: number): Promise<{ undo: string; deletionsRedone: number }> {
  const undo = await deps.brand(slug).pointInTime(at);
  await deps.brand(slug).restart();
  return { undo, deletionsRedone: await forgetAgain(deps, slug, at) };
}

/** Puts a brand back as it was before a restore, with the bookmark that restore returned. */
export async function undoRestore(deps: RestoreDeps, slug: string, bookmark: string): Promise<{ undo: string }> {
  const undo = await deps.brand(slug).pointInTime(bookmark);
  await deps.brand(slug).restart();
  return { undo };
}

/** Rebuilds a brand, or with `into` another store, from the night's copy of it. */
export async function restoreFromCopy(deps: RestoreDeps, slug: string, day: string, into = slug): Promise<{ copiedAt: string; rows: Record<string, number>; deletionsRedone: number }> {
  const manifest = await deps.bucket.get(`${day}/manifest.json`);
  const copy = await deps.bucket.get(`${day}/brands/${slug}.json`);
  if (!manifest || !copy) throw new Error(`There is no copy of ${slug} from ${day}.`);
  const { at } = JSON.parse(await manifest.text()) as Manifest;
  const { rows } = await deps.brand(into).restore(JSON.parse(await copy.text()) as StoreBackup);
  return { copiedAt: at, rows, deletionsRedone: await forgetAgain(deps, slug, Date.parse(at), into) };
}

/** The latest night with a copy of a brand, as YYYY-MM-DD. */
export async function latestCopy(bucket: RestoreBucket, slug: string): Promise<string | undefined> {
  const days: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: '2', ...(cursor ? { cursor } : {}) });
    for (const { key } of page.objects) if (key.endsWith(`/brands/${slug}.json`)) days.push(key.slice(0, 10));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return days.sort().at(-1);
}

/** How far the drill's moment sits from the writes before and after it. */
const GAP_MS = 30_000;
/** How long the drill waits for its moment to be found, and how often it asks. */
const LAG_LIMIT_MS = 300_000;
const LAG_STEP_MS = 15_000;

/** What a drill reports. */
export interface DrillResult {
  at: string;
  passed: boolean;
  checks: { name: string; passed: boolean; detail: string }[];
}

export interface DrillDeps extends RestoreDeps {
  /** The store the drill writes to and empties after, never a customer's. */
  drill: string;
  users(slug: string): Promise<string[]>;
  addUser(slug: string, person: string): Promise<void>;
  erase(slug: string): Promise<void>;
  wait(ms: number): Promise<void>;
  now(): number;
}

/**
 * The restore drill (NFR-07): in a store of its own, it restores to a moment and undoes it, then
 * rebuilds the latest nightly copy of the waitlist brand and checks every row came back. It empties
 * its store after.
 */
export async function drill(deps: DrillDeps): Promise<DrillResult> {
  const checks: DrillResult['checks'] = [];
  const check = (name: string, passed: boolean, detail: string) => checks.push({ name, passed, detail });
  const started = new Date(deps.now()).toISOString();
  try {
    await deps.erase(deps.drill);
    await deps.addUser(deps.drill, 'drill-first');
    const first = await deps.brand(deps.drill).bookmark();
    await deps.wait(GAP_MS);
    // A Worker's clock moves only when it does I/O, so read the store before taking the moment.
    await deps.users(deps.drill);
    const moment = deps.now();
    await deps.wait(GAP_MS);
    await deps.addUser(deps.drill, 'drill-second');
    const second = await deps.brand(deps.drill).bookmark();
    // Point-in-time recovery can find a moment as before a write made well before it, at first: ask until it does not.
    let found = await deps.brand(deps.drill).bookmark(moment);
    let waited = 0;
    while (found < first && waited < LAG_LIMIT_MS) {
      await deps.wait(LAG_STEP_MS);
      waited += LAG_STEP_MS;
      await deps.users(deps.drill);
      found = await deps.brand(deps.drill).bookmark(moment);
    }
    const where = found < first ? 'before the first write' : found >= second ? 'at or after the second write' : 'between the writes';
    const { undo } = await restoreToTime(deps, deps.drill, moment);
    const restored = await deps.users(deps.drill);
    check('Restore to a moment', restored.join() === 'drill-first',
      `users after: ${restored.join(', ') || 'none'}; ${new Date(moment).toISOString()} found a bookmark ${where} after ${waited / 1000}s`);
    await undoRestore(deps, deps.drill, undo);
    const undone = await deps.users(deps.drill);
    check('Undo the restore', undone.join() === 'drill-first,drill-second', `users after: ${undone.join(', ') || 'none'}`);
    const source = deps.owner;
    const day = source ? await latestCopy(deps.bucket, source) : undefined;
    if (!source || !day) {
      check('Rebuild from the nightly copy', false, 'no nightly copy found');
    } else {
      const copy = JSON.parse(await (await deps.bucket.get(`${day}/brands/${source}.json`))!.text()) as StoreBackup;
      const { rows } = await deps.brand(deps.drill).restore(copy);
      const expected = Object.fromEntries(Object.entries(copy.tables).filter(([t]) => t !== 'migrations').map(([t, r]) => [t, r.length]));
      const same = JSON.stringify(Object.entries(rows).sort()) === JSON.stringify(Object.entries(expected).sort());
      const total = Object.values(rows).reduce((a, b) => a + b, 0);
      check('Rebuild from the nightly copy', same, `${source} from ${day}: ${total} rows in ${Object.keys(rows).length} tables`);
    }
  } catch (error) {
    check('Drill ran to the end', false, error instanceof Error ? error.message : String(error));
  } finally {
    await deps.erase(deps.drill);
  }
  return { at: started, passed: checks.every((c) => c.passed), checks };
}
