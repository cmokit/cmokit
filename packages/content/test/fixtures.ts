// Shared test fixtures: a customer's records on Node's SQLite, with a stand-in for the event platform.

import { DatabaseSync } from 'node:sqlite';
import {
  Customer,
  aesGcmVault,
  tally,
  type EventSummary,
  type CustomerDeps,
  type Events,
  type GuestFacts,
  type Portal,
  type Sql,
} from '../src/index.ts';
import { renderPortal } from '../apps/portal/render.tsx';
import type { MediaStore, MultipartUpload } from '../src/media.ts';
import type { DurableObjectState } from '../src/worker.ts';
import { decodeCall, encodeCall, encodeResult } from '../src/wire.ts';

export const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i)));
export const CALENDAR_KEY = 'secret-calendar-key-123';
export const T0 = Date.parse('2026-11-09T12:00:00Z');

export function sqlite(): Sql {
  const db = new DatabaseSync(':memory:');
  return {
    all: (query, ...params) => db.prepare(query).all(...params) as ReturnType<Sql['all']>,
    transaction: inTransaction(db),
  };
}

/** A Durable Object's state over Node's SQLite, as the worker's `Customer` class receives it. */
export function objectState(db: DatabaseSync): DurableObjectState {
  return {
    storage: {
      sql: {
        exec: (q, ...p) => ({ toArray: () => db.prepare(q).all(...(p as never[])) as never }),
      },
      transactionSync: inTransaction(db),
    },
  };
}

/** Runs a function as one transaction on Node's SQLite, as `transactionSync` does on a Durable Object. */
function inTransaction(db: DatabaseSync) {
  return <T>(fn: () => T): T => {
    db.exec('BEGIN');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
}

const EVENTS: EventSummary[] = [
  {
    id: 'evt-1',
    name: 'Supper',
    url: 'https://luma.com/supper-nov',
    start: '2026-11-18T14:00:00.000Z',
    end: null,
    timezone: 'America/New_York',
    venue: 'Example Hall',
    capacity: 40,
    remaining: 12,
  },
  {
    id: 'evt-2',
    name: 'Supper',
    url: 'https://luma.com/supper-dec',
    start: '2026-12-09T14:00:00.000Z',
    end: null,
    timezone: 'America/New_York',
    venue: 'Example Hall',
    capacity: null,
    remaining: null,
  },
];

/** A stand-in for the events interface: one calendar, with guests per event, recording its calls. */
export function eventsStandIn(guests: Record<string, GuestFacts[]> = {}) {
  const calls: { call: string; key: string; detail?: unknown }[] = [];
  const events: Events = {
    vendor: 'stand-in',
    label: 'Stand-in Events',
    keyHelp: 'Make a key in the stand-in.',
    async verify(key) {
      calls.push({ call: 'verify', key });
      return key === CALENDAR_KEY ? { id: 'cal-1', name: 'Supper calendar' } : undefined;
    },
    async list(key, range) {
      calls.push({ call: 'list', key, detail: range });
      return EVENTS.filter(
        (e) =>
          (!range.after || e.start >= range.after) && (!range.before || e.start < range.before),
      );
    },
    async tally(key, eventId) {
      calls.push({ call: 'tally', key, detail: eventId });
      return tally(guests[eventId] ?? []);
    },
  };
  return { events, calls };
}

export function newCustomer(
  guests: Record<string, GuestFacts[]> = {},
  more: Partial<CustomerDeps> = {},
) {
  let now = T0;
  let n = 0;
  const { events, calls } = eventsStandIn(guests);
  const sql = sqlite();
  const direct = new Customer(sql, {
    vault: aesGcmVault(KEY),
    events,
    now: () => now,
    newId: () => `p${++n}`,
    ...more,
  });
  return {
    customer: overTheWire(direct),
    direct,
    calls,
    sql,
    later: (ms: number) => {
      now += ms;
    },
  };
}

/**
 * A customer whose calls cross JSON as the worker's calls to a brand's object do,
 * so a test sees the arguments and answers production sees.
 */
function overTheWire(direct: Customer): Customer {
  return new Proxy(direct, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== 'function' || typeof key !== 'string' || key === 'constructor')
        return value;
      return async (...args: unknown[]) => {
        const result = await value.apply(target, decodeCall(JSON.parse(encodeCall(args))));
        return (JSON.parse(JSON.stringify(encodeResult(result))) as { result?: unknown }).result;
      };
    },
  });
}

/** A customer with a user, a connected calendar and a first brand context with one offer. */
export async function readyCustomer(
  guests: Record<string, GuestFacts[]> = {},
  more: Partial<CustomerDeps> = {},
) {
  const made = newCustomer(guests, more);
  const { customer } = made;
  await customer.addUser('ada');
  const { missing } = await customer.status('ada', 'https://content.example/customers/acme');
  const token = new URL(missing[0]!.link).searchParams.get('t')!;
  await customer.connect(token, CALENDAR_KEY);
  await brandSave(customer, 'ada', {
    base_version: 0,
    reason: 'First version, from the brand sprint',
    sections: {
      positioning: 'A weekly supper for makers.',
      voice: 'Warm, plain, short.\n\n- **No** hype',
    },
    offers: [
      {
        id: 'supper',
        name: 'Supper',
        pattern: 'series',
        aliases: ['Supper (formerly Sunday Supper)'],
      },
    ],
  });
  return made;
}

type BrandChange = Parameters<Customer['brandChange']>[1];

/** Proposes a brand context change and approves it, as the person's tap on the brand card does. */
export async function brandSave(customer: Customer, person: string, change: BrandChange) {
  const { proposal } = await customer.brandChange(person, change);
  const saved = await customer.brandApprove(person, proposal.id);
  return { version: saved.proposal.saved! };
}

/** Approves a piece's brief as shown, as the person's tap on the brief card does. */
export async function approvePiece(customer: Customer, person: string, id: string) {
  const shown = await customer.pieceShow(id);
  return customer.pieceApprove(person, id, shown.piece.updated_at);
}

/** Starts an experiment as the person's tap on Start on the plan card does. */
export async function startExperiment(customer: Customer, person: string, id: string) {
  const shown = await customer.experimentShow(id);
  return customer.experimentsStart(person, { ids: [id], seen: shown.seen });
}

/** Drafts, approves and posts a planned piece on a day. */
export async function postPiece(customer: Customer, id: string, posted_at: string) {
  await customer.pieceSave('ada', { id, signal: 'drafted', brief: { title: `Piece ${id}` } });
  await approvePiece(customer, 'ada', id);
  return customer.pieceSave('ada', { id, signal: 'posted', posted_at });
}

/** A brief with only a title, for tests that don't care about its fields. */
export const brief = (title: string) => ({ title });

export const guest = (content: string | null, revenue = 0, checkedIn = false): GuestFacts => ({
  registered: true,
  checkedIn,
  content,
  revenue,
  currency: revenue ? 'usd' : null,
});

/** The account page as the build makes it (ADR-0051), with its React renderer from source and a stand-in script. */
export const portal: Portal = { render: renderPortal, script: 'export {};', style: '' };

/**
 * An in-memory media bucket, as R2: each object keeps its type, and an upload in parts keeps its parts
 * until it is completed or aborted. `uploads` holds the uploads still open.
 */
export function mediaStore() {
  const kept = new Map<string, Uint8Array>();
  const types = new Map<string, string>();
  const uploads = new Map<
    string,
    { key: string; type?: string | undefined; parts: Map<number, Uint8Array> }
  >();
  let made = 0;
  const resume = (key: string, uploadId: string): MultipartUpload => ({
    key,
    uploadId,
    uploadPart: async (partNumber, value) => {
      const open = uploads.get(uploadId);
      if (!open || open.key !== key) throw new Error('NoSuchUpload');
      open.parts.set(partNumber, new Uint8Array(value));
      return { partNumber, etag: `etag-${partNumber}-${value.byteLength}` };
    },
    complete: async (parts) => {
      const open = uploads.get(uploadId);
      if (!open || open.key !== key) throw new Error('NoSuchUpload');
      const chunks = parts.map((p) => {
        const bytes = open.parts.get(p.partNumber);
        if (!bytes || p.etag !== `etag-${p.partNumber}-${bytes.byteLength}`)
          throw new Error('InvalidPart');
        return bytes;
      });
      const whole = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
      let at = 0;
      for (const c of chunks) {
        whole.set(c, at);
        at += c.byteLength;
      }
      kept.set(key, whole);
      if (open.type) types.set(key, open.type);
      else types.delete(key);
      uploads.delete(uploadId);
      return { key, size: whole.byteLength };
    },
    abort: async () => void uploads.delete(uploadId),
  });
  const store: MediaStore = {
    put: async (key, value, options) => {
      kept.set(
        key,
        new Uint8Array(
          value instanceof ArrayBuffer ? value : await new Response(value).arrayBuffer(),
        ),
      );
      if (options?.httpMetadata?.contentType) types.set(key, options.httpMetadata.contentType);
      else types.delete(key);
    },
    get: async (key, options) => {
      const bytes = kept.get(key);
      const contentType = types.get(key);
      if (!bytes) return null;
      // As R2, a range past the object's end is refused.
      const range = options?.range;
      if (range && !('suffix' in range) && range.offset >= bytes.byteLength)
        throw new Error('InvalidRange');
      const part = !range
        ? bytes
        : 'suffix' in range
          ? bytes.slice(-range.suffix)
          : bytes.slice(
              range.offset,
              range.length === undefined ? undefined : range.offset + range.length,
            );
      return {
        body: new Response(part.slice()).body!,
        size: bytes.byteLength,
        ...(contentType ? { httpMetadata: { contentType } } : {}),
      };
    },
    list: async ({ prefix }) => ({
      objects: [...kept.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .map((key) => ({ key })),
      truncated: false,
    }),
    delete: async (keys) => {
      for (const key of [keys].flat()) {
        kept.delete(key);
        types.delete(key);
      }
    },
    createMultipartUpload: async (key, options) => {
      const uploadId = `u${++made}`;
      uploads.set(uploadId, { key, type: options?.httpMetadata?.contentType, parts: new Map() });
      return resume(key, uploadId);
    },
    resumeMultipartUpload: resume,
  };
  return { kept, types, uploads, store };
}

/** An Instagram app's posting, for a stand-in that never posts a Reel. */
export const NO_POSTING = {
  reelStart: async (): Promise<string> => {
    throw new Error('No posting here');
  },
  reelStatus: async () => ({ status: 'working' as const }),
  reelPublish: async (): Promise<never> => {
    throw new Error('No posting here');
  },
  scopes: async (): Promise<string[]> => [],
  numbers: async () => ({}),
  remove: async (): Promise<never> => {
    throw new Error('No posting here');
  },
};
