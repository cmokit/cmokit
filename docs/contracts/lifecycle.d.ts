// The published types of @cmokit/lifecycle, written by scripts/contracts.ts. Do not edit.

// dist/index.d.ts
import { type Resolved } from '@cmokit/cli';
import type { Capture } from './lead.ts';
import type { createSubscriptions } from './subscriptions.ts';
import type { Activated, Joining, Waitlisted } from './waitlist.ts';
export { Lead, type Capture, type LeadDeps } from './lead.ts';
export { Waitlist, type Activated, type Joining, type Waitlisted } from './waitlist.ts';
export { parse, render, type Rendered } from './render.ts';
export type { Row, Sql } from './sql.ts';
export { accessFor, createSubscriptions, type Access, type Payments, type Product, type Subscription } from './subscriptions.ts';
export interface Outgoing {
    to: string;
    from: string;
    fromName: string;
    subject: string;
    text: string;
    html: string;
    unsubscribeUrl: string;
    group: number;
    tags: Record<string, string>;
}
export interface Report {
    id: string;
    kind: 'delivered' | 'opened' | 'clicked' | 'bounced' | 'dropped' | 'spam_reported' | 'unsubscribed' | 'other';
    at: number;
    tags: Record<string, string>;
    url?: string;
}
export interface Messaging {
    send(message: Outgoing): Promise<void>;
    suppress(email: string, group: number): Promise<void>;
    reports(request: Request): Promise<Report[] | undefined>;
}
export interface AnalyticsEvent {
    name: string;
    visitor: string;
    properties: Record<string, unknown>;
    id?: string;
    at?: number;
}
export interface Analytics {
    capture(event: AnalyticsEvent): Promise<void>;
}
export interface Leads {
    start(capture: Capture): Promise<void>;
    stop(sequence: string, key: string, reason: string, eventId?: string): Promise<void>;
    unsubscribe(sequence: string, key: string, token: string): Promise<string | null | undefined>;
}
export interface WaitlistCalls {
    join(joining: Joining): Promise<void>;
    list(): Promise<Waitlisted[]>;
    activate(email: string): Promise<{
        found: boolean;
        activated?: Activated;
    }>;
    isActivated(email: string): Promise<boolean>;
    unsubscribe(key: string, token: string): Promise<string | undefined>;
    leave(key: string): Promise<string | undefined>;
}
export declare const WAITLIST = "waitlist";
export interface LifecycleOptions {
    config: Resolved;
    keyFor(email: string): Promise<string>;
    leads: Leads;
    messaging: Messaging;
    analytics: Analytics;
    templates?: Record<string, string>;
    sending?: boolean;
    waitlist?: WaitlistCalls;
    waitlistKey?: string;
    subscriptions?: ReturnType<typeof createSubscriptions>;
}
export declare function createLifecycle(options: LifecycleOptions): (request: Request) => Promise<Response>;

// dist/keys.d.ts
import type { Sql } from './sql.ts';
export declare const KEYS = "keys";
export declare function keySecret(sql: Sql, random?: () => Uint8Array): string;
export declare function leadKey(secret: string, email: string): Promise<string>;

// dist/lead.d.ts
import { type Resolved } from '@cmokit/cli';
import type { Sql } from './sql.ts';
import type { Analytics, Messaging } from './index.ts';
export interface Capture {
    key: string;
    email: string;
    visitor: string;
    sequence: string;
    origin: string;
    properties?: Record<string, unknown>;
}
export interface LeadDeps {
    config: Resolved;
    templates: Record<string, string>;
    messaging: Messaging;
    analytics: Analytics;
    newToken?(): string;
}
type State = 'active' | 'sending' | 'done' | 'stopped';
interface Held {
    key: string;
    email: string | null;
    visitor: string;
    sequence: string;
    origin: string;
    token: string;
    step: number;
    next_at: number | null;
    attempts: number;
    state: State;
    reason: string | null;
    properties: string;
}
export declare class Lead {
    #private;
    constructor(sql: Sql, deps: LeadDeps);
    held(): Held | undefined;
    start(capture: Capture, now: number): Promise<number | null>;
    wake(now: number): Promise<number | null>;
    stop(reason: string, eventId: string | undefined): Promise<void>;
    unsubscribe(token: string): Promise<string | null | undefined>;
}
export {};

// dist/posthog.d.ts
import type { Analytics } from './index.ts';
export interface PostHogOptions {
    key: string;
    host: string;
    fetch?: typeof fetch;
}
export declare function posthog(options: PostHogOptions): Analytics;

// dist/render.d.ts
import { parseTemplate as parse } from '@cmokit/cli';
export { parse };
export interface Rendered {
    subject: string;
    text: string;
    html: string;
}
export interface Footer {
    site: string;
    unsubscribeUrl: string;
    address: string;
}
export declare function render(template: string, footer: Footer): Rendered;

// dist/sendgrid.d.ts
import type { Messaging } from './index.ts';
export interface SendGridOptions {
    key: string;
    webhookKey?: string;
    fetch?: typeof fetch;
}
export declare function sendgrid(options: SendGridOptions): Messaging;
export declare function verify(publicKey: string, signature: string, signed: string): Promise<boolean>;

// dist/sql.d.ts
export type Row = Record<string, string | number | null>;
export interface Sql {
    all(query: string, ...params: (string | number | null)[]): Row[];
}

// dist/stripe.d.ts
import type { Payments } from './subscriptions.ts';
export interface StripeOptions {
    key: string;
    webhookSecret?: string;
    fetch?: typeof fetch;
    now?(): number;
}
export declare function stripe(options: StripeOptions): Payments;
export declare function verify(secret: string, header: string, body: string, nowMs: number): Promise<boolean>;

// dist/subscriptions.d.ts
import type { Resolved } from '@cmokit/cli';
export interface Subscription {
    customer: string;
    person: string;
    billing: string;
    status: 'trialing' | 'active' | 'past_due' | 'unpaid' | 'canceled' | 'incomplete' | 'incomplete_expired' | 'paused';
}
export interface Payments {
    checkout(options: {
        customer: string;
        person: string;
        price: string;
        trialDays: number;
        successUrl: string;
        cancelUrl: string;
    }): Promise<string>;
    portal(options: {
        billing: string;
        returnUrl: string;
    }): Promise<string>;
    subscriptions(request: Request): Promise<Subscription[] | undefined>;
}
export type Access = 'trial' | 'active' | 'lapsed';
export interface Product {
    provision(customer: string, person: string, billing: string): Promise<void>;
    access(customer: string, access: Access): Promise<void>;
}
export declare function accessFor(status: Subscription['status']): Access;
export declare function createSubscriptions(options: {
    config: Resolved;
    payments: Payments;
    product: Product;
    newCustomer?(): string;
}): {
    checkout(request: Request): Promise<Response>;
    portal(request: Request): Promise<Response>;
    events(request: Request): Promise<Response>;
};

// dist/waitlist.d.ts
import type { Sql } from './sql.ts';
export interface Joining {
    key: string;
    email: string;
    visitor: string;
    origin: string;
    referredBy?: string;
}
export interface Waitlisted {
    email: string;
    joined: string;
    code: string;
    referredBy: string | null;
    referrals: number;
    activated: string | null;
}
export interface Activated {
    key: string;
    email: string;
    visitor: string;
    origin: string;
    token: string;
}
export declare class Waitlist {
    #private;
    constructor(sql: Sql, newToken?: () => string);
    join(joining: Joining, now: number): Promise<void>;
    list(): Waitlisted[];
    activate(email: string, now: number): Activated | undefined;
    has(email: string): boolean;
    isActivated(email: string): boolean;
    unsubscribe(key: string, token: string): string | undefined;
    leave(key: string): string | undefined;
}

// dist/worker.d.ts
import { type Config, type Resolved } from '@cmokit/cli';
import { type Product } from './subscriptions.ts';
export interface LifecycleEnv {
    LEADS: DurableObjectNamespace;
    SENDGRID_API_KEY?: string;
    SENDGRID_WEBHOOK_KEY?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    PRODUCT?: Product;
    WAITLIST_KEY?: string;
}
export interface DurableObjectNamespace {
    idFromName(name: string): unknown;
    get(id: unknown): {
        fetch(input: string, init?: RequestInit): Promise<Response>;
    };
}
export interface DurableObjectState {
    storage: {
        sql: {
            exec(query: string, ...params: unknown[]): {
                toArray(): Record<string, string | number | null>[];
            };
        };
        setAlarm(at: number): Promise<void>;
        deleteAlarm(): Promise<void>;
    };
}
export interface LeadClass {
    new (ctx: DurableObjectState, env: LifecycleEnv): {
        fetch(request: Request): Promise<Response>;
        alarm(): Promise<void>;
    };
}
export interface LifecycleWorker {
    worker: {
        fetch(request: Request, env: LifecycleEnv): Promise<Response>;
    };
    Lead: LeadClass;
}
export declare function templateProblems(config: Resolved, templates: Record<string, string>): string[];
export declare function createLifecycleWorker(config: Config, templates: Record<string, string>): LifecycleWorker;
