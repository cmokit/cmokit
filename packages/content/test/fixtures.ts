// Shared test fixtures: a customer's records on Node's SQLite, with a stand-in for the event platform.

import { DatabaseSync } from 'node:sqlite';
import { Customer, aesGcmVault, tally, type EventSummary, type CustomerDeps, type Events, type GuestFacts, type Portal, type Sql } from '../src/index.ts';
import { renderPortal } from '../apps/portal/render.tsx';
import type { DurableObjectState } from '../src/worker.ts';

export const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i)));
export const CALENDAR_KEY = 'secret-calendar-key-123';
export const T0 = Date.parse('2026-11-09T12:00:00Z');

export function sqlite(): Sql {
  const db = new DatabaseSync(':memory:');
  return { all: (query, ...params) => db.prepare(query).all(...params) as ReturnType<Sql['all']>, transaction: inTransaction(db) };
}

/** A Durable Object's state over Node's SQLite, as the worker's `Customer` class receives it. */
export function objectState(db: DatabaseSync): DurableObjectState {
  return { storage: { sql: { exec: (q, ...p) => ({ toArray: () => db.prepare(q).all(...(p as never[])) as never }) }, transactionSync: inTransaction(db) } };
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

export const EVENTS: EventSummary[] = [
  { id: 'evt-1', name: 'Table', url: 'https://luma.com/table-nov', start: '2026-11-18T14:00:00.000Z', end: null, timezone: 'America/New_York', venue: 'Foley Hoag', capacity: 40, remaining: 12 },
  { id: 'evt-2', name: 'Table', url: 'https://luma.com/table-dec', start: '2026-12-09T14:00:00.000Z', end: null, timezone: 'America/New_York', venue: 'Foley Hoag', capacity: null, remaining: null },
];

/** A stand-in for the events interface: one calendar, with guests per event, recording its calls. */
export function eventsStandIn(guests: Record<string, GuestFacts[]> = {}) {
  const calls: { call: string; key: string; detail?: unknown }[] = [];
  const events: Events = {
    vendor: 'stand-in', label: 'Stand-in Events', keyHelp: 'Make a key in the stand-in.',
    async verify(key) {
      calls.push({ call: 'verify', key });
      return key === CALENDAR_KEY ? { id: 'cal-1', name: 'Table calendar' } : undefined;
    },
    async list(key, range) {
      calls.push({ call: 'list', key, detail: range });
      return EVENTS.filter((e) => (!range.after || e.start >= range.after) && (!range.before || e.start < range.before));
    },
    async tally(key, eventId) {
      calls.push({ call: 'tally', key, detail: eventId });
      return tally(guests[eventId] ?? []);
    },
  };
  return { events, calls };
}

export function newCustomer(guests: Record<string, GuestFacts[]> = {}, more: Partial<CustomerDeps> = {}) {
  let now = T0;
  let n = 0;
  const { events, calls } = eventsStandIn(guests);
  const sql = sqlite();
  const customer = new Customer(sql, { vault: aesGcmVault(KEY), events, now: () => now, newId: () => `p${++n}`, ...more });
  return { customer, calls, sql, later: (ms: number) => { now += ms; } };
}

/** A customer with a user, a connected calendar and a first brand context with one offer. */
export async function readyCustomer(guests: Record<string, GuestFacts[]> = {}, more: Partial<CustomerDeps> = {}) {
  const made = newCustomer(guests, more);
  const { customer } = made;
  await customer.addUser('ada');
  const { missing } = await customer.status('ada', 'https://content.example/customers/acme');
  const token = new URL(missing[0].link).searchParams.get('t')!;
  await customer.connect(token, CALENDAR_KEY);
  await brandSave(customer, 'ada', {
    base_version: 0, reason: 'First version, from the brand sprint',
    sections: { positioning: 'A breakfast for founders.', voice: 'Warm, plain, short.\n\n- **No** hype' },
    offers: [{ id: 'table', name: 'Table', pattern: 'series', aliases: ['Table (formerly Startup Lean Coffee)'] }],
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

export const guest = (content: string | null, revenue = 0, checkedIn = false): GuestFacts =>
  ({ registered: true, checkedIn, content, revenue, currency: revenue ? 'usd' : null });

/** The account page as the build makes it (ADR-0051), with its React renderer from source and a stand-in script. */
export const portal: Portal = { render: renderPortal, script: 'export {};', style: '' };
