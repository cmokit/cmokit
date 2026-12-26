// The operator path, at /operator/ on the content server (NFR-07, ADR-0058). The restore workflow calls
// it to list, mark, restore, undo, rebuild and drill a brand's records, and to delete again the accounts
// deleted since an issuer restore; the recorder calls it for a copy of a brand, a brand's clips, and to
// keep a clip it recorded. It lets in only a bearer of the operator token, derived from the server's
// CREDENTIAL_KEY as the workflows that call it derive it (operator.ts), and logs each call with the
// workflow run that made it.

import { brandsOf } from './backup.ts';
import type { Customer } from './customer.ts';
import { isSlug } from './brands.ts';
import {
  clipFile,
  clipKey,
  clipLink,
  clipOf,
  clipPath,
  isMoment,
  putBackUploads,
  uploadName,
  type FileBucket,
  type MediaStore,
} from './media.ts';
import { operatorToken, publicResult, sameSecret } from './operator.ts';
import {
  deletionsSince,
  drill,
  keepDrill,
  markPoint,
  restoreFromCopy,
  restorePoints,
  restoreToPoint,
  undoRestore,
  type BrandStore,
  type RestoreBucket,
  type RestoreDeps,
} from './restore.ts';
import type { Row } from './sql.ts';

/** What the operator path reads and writes. */
export interface OperatorDeps {
  /** The server's secret, which the operator token is derived from. */
  credentialKey: string | undefined;
  /** The locked bucket the nightly copies and the operator's records are kept in. */
  bucket: RestoreBucket | undefined;
  /** The locked bucket each restore drill's result is kept in past an audit year, where it is bound. */
  evidence?: RestoreBucket | undefined;
  /** The bucket the brands' clips, uploads and renders are kept in. */
  media: MediaStore | undefined;
  /** The backup bucket, read as files, where each upload's copy is kept (ADR-0087). */
  copies?: FileBucket | undefined;
  /** The account page's address, which a kept clip's link is made on. */
  appUrl: string | undefined;
  /** The brand that runs CMOKit's own waitlist, when the deployment names one. */
  owner: string | undefined;
  /** A brand's store as a restore uses it, through a fresh stub each time. */
  store(slug: string): BrandStore;
  /** A brand's store, by its slug. */
  brand(slug: string): Pick<
    Customer,
    'users' | 'addUser' | 'erase' | 'forgetAgain' | 'snapshot'
  > & {
    /** Puts a recorded clip's link on the beat's screen option that asked for it. */
    pieceClip(
      by: string,
      piece: string,
      beat: number,
      moment: string,
      link: string,
    ): Promise<{ replaced: string | null }>;
  };
  /** The issuer, where it is bound. */
  issuer?: {
    /** The issuer's records, which list every brand. */
    backup?(): Promise<{ tables: Record<string, Row[]> }>;
    /** Deletes a person's sign-in records. */
    deletePerson?(person: string): Promise<void>;
  };
  /** The time now. */
  now(): number;
}

/** What a restore action is given in its body. */
interface OperatorInput {
  brand?: string;
  at?: string;
  bookmark?: string;
  day?: string;
  since?: string;
  reason?: string;
}

const RECORDER = ['snapshot', 'media', 'clip'] as const;
type RecorderAction = (typeof RECORDER)[number];
const isRecorder = (action: string): action is RecorderAction =>
  (RECORDER as readonly string[]).includes(action);

const failedWith = (result: unknown): boolean =>
  Boolean(result && typeof result === 'object' && 'error' in result);

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Answers one call on the operator path; anyone without the operator token gets a 404. */
export async function operatorPath(
  request: Request,
  action: string,
  deps: OperatorDeps,
): Promise<Response> {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
  if (
    request.method !== 'POST' ||
    !deps.credentialKey ||
    !(await sameSecret(token, await operatorToken(deps.credentialKey)))
  )
    return new Response(null, { status: 404 });
  if (isRecorder(action)) return recorder(request, deps, action);
  const { bucket } = deps;
  if (!bucket) return Response.json({ error: 'The BACKUPS bucket is not bound.' }, { status: 500 });
  const input = (await request.json().catch(() => ({}))) as OperatorInput;
  let result: unknown;
  try {
    result = await restoreAction(action, input, { ...deps, bucket });
  } catch (error) {
    result = { error: message(error) };
  }
  if (result === UNKNOWN)
    return Response.json({ error: 'Unknown action or missing input.' }, { status: 400 });
  const record = JSON.stringify({
    operator: action,
    by: request.headers.get('x-operator'),
    input,
    result,
  });
  console.log(record);
  // The whole record, brands named, is kept privately in the locked bucket; the caller's run, whose
  // log is public, gets the result without them.
  await bucket
    .put(`operator/${new Date(deps.now()).toISOString()}-${action}.json`, record, {
      httpMetadata: { contentType: 'application/json' },
    })
    .catch((error: unknown) => console.error('Keeping the operator record failed:', error));
  return Response.json(publicResult(result), { status: failedWith(result) ? 500 : 200 });
}

/** Parses a time the input gives, or undefined for one missing or unreadable. */
function time(value: string | undefined): number | undefined {
  return value && !Number.isNaN(Date.parse(value)) ? Date.parse(value) : undefined;
}

/** What a restore action answers for an action it doesn't know, or one short of its input. */
const UNKNOWN = Symbol('unknown action');

/** Does one restore action, and answers what it did, or UNKNOWN. */
async function restoreAction(
  action: string,
  input: OperatorInput,
  deps: OperatorDeps & { bucket: RestoreBucket },
): Promise<unknown> {
  const { bucket } = deps;
  const restoreDeps: RestoreDeps = {
    bucket,
    brand: (slug) => deps.store(slug),
    ...(deps.owner ? { owner: deps.owner } : {}),
  };
  const brand = input.brand && isSlug(input.brand) ? input.brand : undefined;
  if (action === 'points' && brand) return { points: await restorePoints(bucket, brand) };
  if (action === 'mark' && input.reason && deps.issuer?.backup)
    return markAll(restoreDeps, await deps.issuer.backup(), input.reason, new Date(deps.now()));
  const at = time(input.at);
  if (action === 'restore' && brand && at !== undefined)
    return restoreToPoint(restoreDeps, brand, new Date(at).toISOString());
  if (action === 'undo' && brand && input.bookmark)
    return undoRestore(restoreDeps, brand, input.bookmark);
  if (action === 'rebuild' && brand && input.day && /^\d{4}-\d{2}-\d{2}$/.test(input.day))
    return restoreFromCopy(restoreDeps, brand, input.day);
  // After a restore or a rebuild, or alone: the brand's lost uploads come back for the pieces it has.
  if (action === 'uploads' && brand && deps.copies && deps.media) {
    const { tables } = await deps.brand(brand).snapshot();
    const pieces = new Set((tables.pieces ?? []).map((row) => String(row.id)));
    return putBackUploads(deps.copies, deps.media, brand, pieces);
  }
  const since = time(input.since);
  if (action === 'forget-again' && since !== undefined) {
    // After the issuer is restored with D1 Time Travel: every account deleted since is deleted again.
    const records = await deletionsSince(bucket, since);
    for (const record of records) {
      await deps.issuer?.deletePerson?.(record.person);
      for (const slug of record.brands) await deps.brand(slug).forgetAgain([record.person], []);
      if (deps.owner) await deps.brand(deps.owner).forgetAgain([], record.forgotten);
    }
    return { deletionsRedone: records.length };
  }
  if (action === 'drill') {
    const drilled = await drill({
      ...restoreDeps,
      drill: 'restore-drill',
      users: (slug) => deps.brand(slug).users(),
      addUser: (slug, person) => deps.brand(slug).addUser(person),
      erase: (slug) => deps.brand(slug).erase(),
      now: () => deps.now(),
    });
    // Kept in its own locked bucket past an audit year, beyond the nightly bucket's 91 days.
    await keepDrill(deps.evidence, drilled);
    return drilled;
  }
  return UNKNOWN;
}

/** Before a deploy: a restore point for every brand, so a deploy that harms records can be undone. */
async function markAll(
  deps: RestoreDeps,
  issuer: { tables: Record<string, Row[]> },
  reason: string,
  at: Date,
): Promise<unknown> {
  const clean = reason.replace(/[^\w .:-]/g, '').slice(0, 80);
  const slugs = brandsOf(issuer, deps.owner ? [deps.owner] : []);
  const failed: { slug: string; error: string }[] = [];
  for (const slug of slugs) {
    await markPoint(deps, slug, clean, at).catch((error: unknown) =>
      failed.push({ slug, error: message(error) }),
    );
  }
  return failed.length
    ? {
        error: `Marked ${slugs.length - failed.length} brands and failed ${failed.length}.`,
        failed,
      }
    : { marked: slugs.length, at: at.toISOString() };
}

/**
 * The recorder's three actions (ADR-0058). snapshot reads a copy of a brand, CMOKit's own unless
 * another is named, for CI's local stack. media answers one of the brand's clips, uploads or renders,
 * so the stack's cards play the clips its records link to. clip keeps a recorded clip, given as the
 * request's body, in the media bucket and puts its link on the beat's screen option that asked for it,
 * as the workflow run named in x-operator.
 */
async function recorder(
  request: Request,
  deps: OperatorDeps,
  action: RecorderAction,
): Promise<Response> {
  const by = request.headers.get('x-operator');
  const query = new URL(request.url).searchParams;
  // Each action notes its input as soon as it has read it, so a failure after is logged with it.
  const seen: Seen = { input: {} };
  let outcome: Outcome;
  try {
    if (action === 'snapshot') outcome = await snapshot(request, deps, seen);
    else if (action === 'media') outcome = await media(query, deps, seen);
    else outcome = await clip(request, query, deps, seen, by);
  } catch (error) {
    outcome = { input: seen.input, result: { error: message(error) } };
  }
  if (outcome instanceof Response) return outcome;
  const { input, result, logged, served } = outcome;
  console.log(JSON.stringify({ operator: action, by, input, result: logged ?? result }));
  if (served) return served;
  return Response.json(result, { status: failedWith(result) ? 500 : 200 });
}

/**
 * What one recorder action did: an answer to give as it is, or its input and result to log, with what
 * to log in place of a large result, and a file to serve in place of the result.
 */
type Outcome =
  | Response
  | { input: Record<string, unknown>; result: unknown; logged?: unknown; served?: Response };

/** The input of the recorder action under way, as far as it has been read. */
interface Seen {
  input: Record<string, unknown>;
}

const refuse = (error: string, status: number): Response => Response.json({ error }, { status });

async function snapshot(request: Request, deps: OperatorDeps, seen: Seen): Promise<Outcome> {
  const input = (await request.json().catch(() => ({}))) as { brand?: unknown };
  seen.input = input;
  const brand = typeof input.brand === 'string' && input.brand ? input.brand : deps.owner;
  if (!brand || !isSlug(brand)) return refuse('Name a brand, or set WAITLIST_CUSTOMER.', 400);
  const copy = await deps.brand(brand).snapshot();
  return {
    input,
    result: copy,
    logged: {
      brand,
      rows: Object.fromEntries(
        Object.entries(copy.tables).map(([table, rows]) => [table, rows.length]),
      ),
    },
  };
}

async function media(query: URLSearchParams, deps: OperatorDeps, seen: Seen): Promise<Outcome> {
  const brand = query.get('brand') || deps.owner;
  const path = query.get('path') ?? '';
  const input = { brand, path };
  seen.input = input;
  if (!deps.media) return refuse('The MEDIA bucket is needed to read clips.', 500);
  // Only a clip, upload or render of the brand named, by its piece and file.
  const found = brand && isSlug(brand) ? clipPath(`/media/${brand}/${path}`) : undefined;
  if (!found || found.brand !== brand)
    return refuse('Give the brand, and the piece and file of one of its clips.', 400);
  const object = await deps.media.get(found.key);
  if (!object) return { input, result: { error: `The brand has no ${path}.` } };
  return {
    input,
    result: { bytes: object.size },
    served: new Response(object.body, {
      headers: {
        'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
        'content-length': String(object.size),
      },
    }),
  };
}

/** Whether a body is an MP4, which names its type in its first box. */
function isMp4(body: ArrayBuffer): boolean {
  return body.byteLength >= 12 && new TextDecoder().decode(new Uint8Array(body, 4, 4)) === 'ftyp';
}

async function clip(
  request: Request,
  query: URLSearchParams,
  deps: OperatorDeps,
  seen: Seen,
  by: string | null,
): Promise<Outcome> {
  const brand = query.get('brand') || deps.owner;
  const piece = query.get('piece') ?? '';
  const beat = Number(query.get('beat'));
  const moment = query.get('moment') ?? '';
  const input = { brand, piece, beat, moment };
  seen.input = input;
  if (!deps.media || !deps.appUrl)
    return refuse('The MEDIA bucket and APP_URL are needed to keep clips.', 500);
  if (
    !brand ||
    !isSlug(brand) ||
    !/^[a-z0-9]{1,40}$/.test(piece) ||
    !Number.isInteger(beat) ||
    beat < 1 ||
    beat > 999 ||
    !isMoment(moment)
  )
    return refuse('Give the brand, piece, beat and moment.', 400);
  const body = await request.arrayBuffer();
  if (!isMp4(body)) return refuse('The body is not an MP4.', 400);
  // Each recording is a file of its own, so a piece that links an earlier one keeps playing it.
  const key = clipKey(brand, piece, clipFile(beat, moment, uploadName()));
  const origin = new URL(deps.appUrl).origin;
  const link = clipLink(origin, key);
  await deps.media.put(key, body, { httpMetadata: { contentType: 'video/mp4' } });
  let replaced: string | null;
  try {
    ({ replaced } = await deps
      .brand(brand)
      .pieceClip(`recorder, ${by ?? 'an unnamed run'}`, piece, beat, moment, link));
  } catch (error) {
    // A clip no option asked for is not kept.
    await deps.media.delete(key);
    throw error;
  }
  const gone = replacedRecording(replaced, origin, brand, key);
  if (gone) await deps.media.delete(gone);
  return { input, result: { link, bytes: body.byteLength } };
}

/**
 * The key of the recording a clip replaced, which goes once no piece links it, when it is a recording of
 * this brand's other than the one just kept; undefined for anything else, such as an upload.
 */
function replacedRecording(
  replaced: string | null,
  origin: string,
  brand: string,
  kept: string,
): string | undefined {
  const before = replaced?.startsWith(`${origin}/media/`)
    ? clipPath(replaced.slice(origin.length))
    : undefined;
  const file = before?.key.split('/')[2] ?? '';
  return before && before.key !== kept && before.brand === brand && clipOf(file)
    ? before.key
    : undefined;
}
