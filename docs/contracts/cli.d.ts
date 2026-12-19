// The published types of @cmokit/cli, written by scripts/write-contracts.ts. Do not edit.

// dist/bin.d.ts
#!/usr/bin/env node
export {};

// dist/command.d.ts
import { type Io } from './session.ts';
export { KEY_VARIABLE } from './session.ts';
export interface CommandIo extends Io {
    out(line: string): void;
}
export declare function run(args: string[], io: CommandIo): Promise<number>;

// dist/experiments.d.ts
import type { Resolved } from './index.ts';
export type ToolState = 'draft' | 'running' | 'ended';
export interface ToolExperiment {
    id: string;
    flag: string;
    managed: boolean;
    state: ToolState;
    split: Record<string, number>;
    goal: string | undefined;
    started?: string;
    ended?: string;
}
export interface Declared {
    flag: string;
    path: string;
    goal: string;
    split: Record<string, number>;
}
export interface Estimate {
    windowDays: number;
    reached: number;
    converted: number;
    effect: number;
    sampleSize?: number;
    days?: number;
}
export interface VariantResult {
    key: string;
    exposed: number;
    converted: number;
    interval?: [number, number];
    chanceToWin?: number;
    pValue?: number;
    significant?: boolean;
}
export type Results = {
    method: 'bayesian' | 'frequentist';
    variants: VariantResult[];
} | {
    waiting: string;
};
export interface ExperimentsAdmin {
    list(): Promise<ToolExperiment[]>;
    create(experiment: Declared): Promise<string>;
    update(id: string, experiment: Declared): Promise<void>;
    launch(id: string): Promise<void>;
    end(id: string): Promise<void>;
    archive(id: string): Promise<void>;
    remove(id: string): Promise<void>;
    estimate(experiment: Declared, effect?: number): Promise<Estimate>;
    results(id: string, experiment: Declared): Promise<Results>;
}
export type Action = 'create' | 'update' | 'launch' | 'end' | 'archive' | 'remove';
export interface Step {
    action: Action;
    flag: string;
}
export interface Plan {
    steps: Step[];
    problems: string[];
}
export declare function plan(config: Resolved, held: ToolExperiment[]): Plan;
export declare function apply(config: Resolved, held: ToolExperiment[], { steps, problems }: Plan, admin: ExperimentsAdmin): Promise<void>;
export declare function sync(config: Resolved, admin: ExperimentsAdmin, { dryRun }?: {
    dryRun?: boolean | undefined;
}): Promise<Plan>;
export declare function declaration(e: Resolved['experiments'][number]): Declared;
export interface PlanOptions {
    only?: string;
    effect?: number;
}
export interface Planned {
    flag: string;
    path: string;
    goal: string;
    variants: number;
    estimate: Estimate;
}
export declare function estimate(config: Resolved, admin: ExperimentsAdmin, { only, effect }?: PlanOptions): Promise<Planned[]>;
export interface Report {
    flag: string;
    path: string;
    state: ToolState;
    started?: string;
    ended?: string;
    results?: Results;
}
export declare function results(config: Resolved, admin: ExperimentsAdmin, { only }?: Pick<PlanOptions, 'only'>): Promise<Report[]>;

// dist/index.d.ts
export type Status = 'draft' | 'running' | 'ended';
export declare const STATUSES: readonly Status[];
export interface Experiment {
    flag: string;
    path: string;
    variants: Record<string, string>;
    goal: string;
    split?: Record<string, number>;
    status: Status;
}
export interface Message {
    template: string;
    after: string;
}
export interface Sequence {
    name: string;
    start: string;
    stop?: string[];
    messages: Message[];
}
export interface Config {
    analytics: {
        posthog: {
            key: string;
            host?: string;
            project?: number;
        };
        params?: string[];
    };
    experiments?: Experiment[];
    messaging?: {
        from: string;
        fromName?: string;
        address: string;
        sendgrid: {
            unsubscribeGroup: number;
        };
    };
    sequences?: Sequence[];
    waitlist?: {
        event: string;
        referral?: string;
        template: string;
        link: string;
    };
    subscription?: {
        trialDays: number;
        stripe: {
            price: string;
        };
    };
}
export interface Resolved {
    analytics: {
        posthog: {
            key: string;
            host: string;
            app: string;
            project?: number;
        };
        params: string[];
    };
    experiments: (Experiment & {
        split: Record<string, number>;
    })[];
    messaging?: {
        from: string;
        fromName: string;
        address: string;
        unsubscribeGroup: number;
    };
    sequences: (Required<Omit<Sequence, 'messages'>> & {
        messages: (Message & {
            afterMs: number;
        })[];
    })[];
    subscription?: {
        trialDays: number;
        price: string;
    };
    waitlist?: {
        event: string;
        referral: string;
        template: string;
        link: string;
    };
}
export declare const CONVERT_PATH = "/_cmokit/convert";
export declare const RELAY_PATH = "/_cmokit/a";
export declare const CONTROL = "control";
export declare const VISITOR_COOKIE = "cmokit_id";
export declare const PREVIEW_PARAM = "cmokit_variant";
export declare const variantCookie: (flag: string) => string;
export declare const LEADS_PATH = "/_cmokit/leads";
export declare const LIFECYCLE_LEAD = "/internal/lead";
export declare const LIFECYCLE_EVENT = "/internal/event";
export declare const SUBSCRIPTIONS_PATH = "/_cmokit/subscriptions";
export declare const LIFECYCLE_CHECKOUT = "/internal/checkout";
export declare const LIFECYCLE_PORTAL = "/internal/portal";
export declare const LEAD_COOKIE = "cmokit_lead";
export declare const FIRST_COOKIE = "cmokit_from";
export declare const WAITLIST_PATH = "/_cmokit/waitlist";
export declare const LIFECYCLE_ACTIVATED = "/internal/activated";
export declare const LIFECYCLE_WAITLIST = "/internal/waitlist";
export declare const LIFECYCLE_ACTIVATE = "/internal/activate";
export declare const CAMPAIGN_PARAMS: readonly string[];
export declare const PARAM: RegExp;
export declare function bareUrl(url: string): string;
export declare function referralCode(key: string): Promise<string>;
export declare const EMAIL: RegExp;
export declare function leadKey(email: string): Promise<string>;
export declare function delayMs(delay: string): number | undefined;
export declare const EVENT_NAME: RegExp;
export declare function normalizePath(path: string): string;
export declare function problems(config: Config): string[];
export declare const TEMPLATE: RegExp;
export declare function parseTemplate(template: string): {
    subject: string;
    body: string;
} | {
    problem: string;
};
export declare function defineConfig(config: Config): Config;
export declare function resolve(config: Config): Resolved;

// dist/mcp.d.ts
import { type Io } from './session.ts';
export declare function createServer(file: string, io: Io): (raw: string) => Promise<object | undefined>;
export declare function serve(file: string, io: Io): Promise<void>;

// dist/posthog.d.ts
import type { ExperimentsAdmin } from './experiments.ts';
export interface PostHogAdminOptions {
    app: string;
    project: number;
    key: string;
    fetch?: typeof fetch;
}
export declare const MANAGED = "Managed by CMOKit: change it in cmokit.config.ts, not here.";
export declare function posthogAdmin(options: PostHogAdminOptions): ExperimentsAdmin;

// dist/session.d.ts
import { type Config, type Resolved } from './index.ts';
import type { ExperimentsAdmin, Plan, Planned, Report } from './experiments.ts';
export declare const KEY_VARIABLE = "POSTHOG_PERSONAL_API_KEY";
export declare const CONFIG_FILE = "cmokit.config.ts";
export interface Io {
    env: Record<string, string | undefined>;
    load?(file: string): Promise<Config>;
    fetch?: typeof fetch;
}
export declare function connect(file: string, io: Io): Promise<{
    config: Resolved;
    admin: ExperimentsAdmin;
}>;
export declare function describeSync({ steps, problems }: Plan, dryRun: boolean): string[];
export declare function describePlans(found: Planned[]): string[];
export declare function describeReports(found: Report[]): string[];

// dist/waitlist.d.ts
export declare const WAITLIST_KEY_VARIABLE = "CMOKIT_WAITLIST_KEY";
export interface Waitlisted {
    email: string;
    joined: string;
    code: string;
    referredBy: string | null;
    referrals: number;
    activated: string | null;
}
export interface WaitlistIo {
    env: Record<string, string | undefined>;
    fetch?: typeof fetch;
}
export declare function readWaitlist(site: string, io: WaitlistIo): Promise<Waitlisted[]>;
export declare function activate(site: string, email: string, io: WaitlistIo): Promise<{
    email: string;
    sent: boolean;
}>;
export declare function describeWaitlist(list: Waitlisted[]): string[];
export declare function describeActivation({ email, sent }: {
    email: string;
    sent: boolean;
}): string;
