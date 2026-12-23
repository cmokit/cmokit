// The operator's restore path (NFR-07, ADR-0030): one brand back to a restore point in the last 30 days
// with its store's point-in-time recovery, or rebuilt from a nightly copy in the locked bucket, and a
// drill that proves both work. It runs from the restore workflow, never from a page.
//
// A restore point is the store's exact bookmark, recorded in the locked bucket each night and before
// each deploy, at `points/<slug>/<at>.json`. Restores go to recorded points, not to a time, because
// the store's lookup of a time can land minutes before it.
//
// A restore must not bring back a person who deleted their account (ADR-0053). Deleting an account
// writes a deletion record to the same locked bucket, kept as long as the copies it overrides, and
// every restore does again what each record since the restored point did. A record holds the
// person's id, their brands, and hashes of the address and Instagram account they were forgotten by.

import { forgottenHash, type StoreBackup } from './customer.ts';
import type { Manifest } from './backup.ts';

/** The part of an R2 bucket the restore path reads and writes. */
export interface RestoreBucket {
  put(
    key: string,
    value: string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  list(options: {
    prefix: string;
    cursor?: string;
  }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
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

/** A brand's exact place in its store's history, recorded so a restore can go back to it. */
export interface RestorePoint {
  brand: string;
  /** When it was recorded, as an ISO time; it names the point. */
  at: string;
  /** What it was recorded for: the nightly backup, a deploy, the drill. */
  reason: string;
  bookmark: string;
}

/** What the restore path does to one brand's store. */
export interface BrandStore {
  /** Sets the store to come back at a bookmark when it next starts; returns the bookmark that undoes it. */
  pointInTime(bookmark: string): Promise<string>;
  /** The store's bookmark now. */
  bookmark(): Promise<string>;
  /** Stops the store, so it starts again restored. */
  restart(): Promise<void>;
  restore(copy: StoreBackup): Promise<{ rows: Record<string, number> }>;
  /** Every row the store holds now, as the nightly backup reads it. */
  backup(): Promise<StoreBackup>;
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
export async function recordDeletion(
  bucket: RestoreBucket,
  person: string,
  brands: string[],
  emails: readonly string[],
  instagram: string | null,
  at = Date.now(),
): Promise<void> {
  const forgotten = [
    ...(await Promise.all(emails.map((email) => forgottenHash('email', email)))),
    ...(instagram ? [await forgottenHash('instagram', instagram)] : []),
  ];
  const record: Deletion = { person, at, brands, forgotten };
  await bucket.put(
    `deletions/${new Date(at).toISOString()}-${person}.json`,
    JSON.stringify(record),
    json,
  );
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
export async function forgetAgain(
  deps: RestoreDeps,
  slug: string,
  since: number,
  into = slug,
): Promise<number> {
  const records = (await deletionsSince(deps.bucket, since)).filter(
    (r) => r.brands.includes(slug) || slug === deps.owner,
  );
  if (!records.length) return 0;
  await deps.brand(into).forgetAgain(
    records.filter((r) => r.brands.includes(slug)).map((r) => r.person),
    slug === deps.owner ? records.flatMap((r) => r.forgotten) : [],
  );
  return records.length;
}

/** Records where a brand's store is now, as a restore point in the bucket. */
export async function markPoint(
  deps: RestoreDeps,
  slug: string,
  reason: string,
  at: Date,
): Promise<RestorePoint> {
  const point: RestorePoint = {
    brand: slug,
    at: at.toISOString(),
    reason,
    bookmark: await deps.brand(slug).bookmark(),
  };
  await deps.bucket.put(`points/${slug}/${point.at}.json`, JSON.stringify(point), json);
  return point;
}

/** A brand's restore points, newest first. */
export async function restorePoints(bucket: RestoreBucket, slug: string): Promise<RestorePoint[]> {
  const found: RestorePoint[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: `points/${slug}/`, ...(cursor ? { cursor } : {}) });
    for (const { key } of page.objects) {
      const object = await bucket.get(key);
      if (object) found.push(JSON.parse(await object.text()) as RestorePoint);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found.sort((a, b) => b.at.localeCompare(a.at));
}

/** Puts a brand back as it was at one of its restore points in the last 30 days, and returns the bookmark that undoes it. */
export async function restoreToPoint(
  deps: RestoreDeps,
  slug: string,
  at: string,
): Promise<{ point: RestorePoint; undo: string; deletionsRedone: number }> {
  const object = await deps.bucket.get(`points/${slug}/${at}.json`);
  if (!object)
    throw new Error(`${slug} has no restore point at ${at}; list them with the points action.`);
  const point = JSON.parse(await object.text()) as RestorePoint;
  const undo = await deps.brand(slug).pointInTime(point.bookmark);
  await deps.brand(slug).restart();
  return { point, undo, deletionsRedone: await forgetAgain(deps, slug, Date.parse(point.at)) };
}

/** Puts a brand back as it was before a restore, with the bookmark that restore returned. */
export async function undoRestore(
  deps: RestoreDeps,
  slug: string,
  bookmark: string,
): Promise<{ undo: string }> {
  const undo = await deps.brand(slug).pointInTime(bookmark);
  await deps.brand(slug).restart();
  return { undo };
}

/**
 * What a brand's copy holds that belongs to that brand alone: its connections, with their credentials
 * sealed, and the one-time links, invites and Instagram sign-ins that name it.
 */
const BOUND_TO_BRAND = ['connections', 'links', 'invites', 'instagram_starts'];

/**
 * A brand's copy as another store may hold it: without what belongs to that brand alone. A store that
 * held a brand's credentials could post or spend as that brand, and erasing it would revoke them at Meta.
 */
function forAnotherStore(copy: StoreBackup): StoreBackup {
  return {
    ...copy,
    tables: Object.fromEntries(
      Object.entries(copy.tables).map(([table, rows]) => [
        table,
        BOUND_TO_BRAND.includes(table) ? [] : rows,
      ]),
    ),
  };
}

/**
 * Rebuilds a brand, or with `into` another store, from the night's copy of it. Rebuilding the brand
 * itself first marks where its store is, and returns that bookmark, which undoes the rebuild. Another
 * store gets the copy without what belongs to the brand alone.
 */
export async function restoreFromCopy(
  deps: RestoreDeps,
  slug: string,
  day: string,
  into = slug,
): Promise<{
  copiedAt: string;
  rows: Record<string, number>;
  deletionsRedone: number;
  undo?: string;
}> {
  const manifest = await deps.bucket.get(`${day}/manifest.json`);
  const copy = await deps.bucket.get(`${day}/brands/${slug}.json`);
  if (!manifest || !copy) throw new Error(`There is no copy of ${slug} from ${day}.`);
  const { at } = JSON.parse(await manifest.text()) as Manifest;
  const copied = JSON.parse(await copy.text()) as StoreBackup;
  const before =
    into === slug
      ? await markPoint(deps, slug, `before rebuild from ${day}`, new Date())
      : undefined;
  const { rows } = await deps.brand(into).restore(into === slug ? copied : forAnotherStore(copied));
  return {
    copiedAt: at,
    rows,
    deletionsRedone: await forgetAgain(deps, slug, Date.parse(at), into),
    ...(before ? { undo: before.bookmark } : {}),
  };
}

/** The latest night with a copy of a brand, as YYYY-MM-DD. */
export async function latestCopy(bucket: RestoreBucket, slug: string): Promise<string | undefined> {
  const days: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: '2', ...(cursor ? { cursor } : {}) });
    for (const { key } of page.objects)
      if (key.endsWith(`/brands/${slug}.json`)) days.push(key.slice(0, 10));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return days.sort().at(-1);
}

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
  now(): number;
}

/** Where a drill's result is kept in the evidence bucket: by the moment it started, so each is its own. */
export const drillKey = (result: DrillResult): string => `drills/${result.at}.json`;

/**
 * Keeps a drill's result in the evidence bucket, locked for 13 months (NFR-07), so a drill run a year
 * ago can still be shown; a server with no evidence bucket keeps it nowhere but the operator record.
 */
export async function keepDrill(
  bucket: RestoreBucket | undefined,
  result: DrillResult,
): Promise<void> {
  await bucket?.put(drillKey(result), JSON.stringify(result), {
    httpMetadata: { contentType: 'application/json' },
  });
}

/**
 * The restore drill (NFR-07): in a store of its own, it restores to a restore point and undoes it, then
 * rebuilds the latest nightly copy of the waitlist brand, less what belongs to that brand alone, and
 * reads the store back to check every row came back as it was copied. It empties its store after, which so revokes nothing of the brand's.
 */
export async function drill(deps: DrillDeps): Promise<DrillResult> {
  const checks: DrillResult['checks'] = [];
  const check = (name: string, passed: boolean, detail: string) =>
    checks.push({ name, passed, detail });
  const started = new Date(deps.now()).toISOString();
  try {
    await deps.erase(deps.drill);
    await deps.addUser(deps.drill, 'drill-first');
    const point = await markPoint(deps, deps.drill, 'drill', new Date(deps.now()));
    await deps.addUser(deps.drill, 'drill-second');
    const { undo } = await restoreToPoint(deps, deps.drill, point.at);
    const restored = await deps.users(deps.drill);
    check(
      'Restore to a point',
      restored.join() === 'drill-first',
      `users after: ${restored.join(', ') || 'none'}`,
    );
    await undoRestore(deps, deps.drill, undo);
    const undone = await deps.users(deps.drill);
    check(
      'Undo the restore',
      undone.join() === 'drill-first,drill-second',
      `users after: ${undone.join(', ') || 'none'}`,
    );
    const source = deps.owner;
    const day = source ? await latestCopy(deps.bucket, source) : undefined;
    if (!source || !day) {
      check('Rebuild from the nightly copy', false, 'no nightly copy found');
    } else {
      const copy = forAnotherStore(
        JSON.parse(
          await (await deps.bucket.get(`${day}/brands/${source}.json`))!.text(),
        ) as StoreBackup,
      );
      const store = deps.brand(deps.drill);
      await store.restore(copy);
      // What the store holds once rebuilt, read back from it, against the copy, table by table.
      const held = (await store.backup()).tables;
      const lost = Object.entries(copy.tables)
        .filter(([t]) => t !== 'migrations')
        .filter(([t, rows]) => {
          const back = (held[t] ?? []).map((row) => JSON.stringify(row)).toSorted();
          return (
            JSON.stringify(rows.map((row) => JSON.stringify(row)).toSorted()) !==
            JSON.stringify(back)
          );
        })
        .map(([t]) => t);
      const total = Object.entries(held)
        .filter(([t]) => t !== 'migrations')
        .reduce((a, [, rows]) => a + rows.length, 0);
      check(
        'Rebuild from the nightly copy',
        lost.length === 0,
        `${source} from ${day}: ${total} rows back${lost.length ? `; differs from the copy in ${lost.join(', ')}` : ''}`,
      );
    }
  } catch (error) {
    check('Drill ran to the end', false, error instanceof Error ? error.message : String(error));
  } finally {
    await deps.erase(deps.drill);
  }
  return { at: started, passed: checks.every((c) => c.passed), checks };
}
