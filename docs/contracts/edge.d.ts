// The published types of @cmokit/edge, written by scripts/write-contracts.ts. Do not edit.

// dist/agents.d.ts
export declare function isAgent(request: Request): boolean;

// dist/index.d.ts
import { type Resolved } from '@cmokit/cli';
import { isAgent } from './agents.ts';
export { isAgent };
export interface Experiments {
    variantFor(visitor: string, flag: string): Promise<string | undefined>;
}
export interface AnalyticsEvent {
    name: string;
    visitor: string | undefined;
    properties: Record<string, unknown>;
}
export interface Analytics {
    capture(event: AnalyticsEvent): Promise<void>;
    relay(request: Request, path: string): Promise<Response>;
}
export interface CapturedLead {
    key: string;
    email: string;
    visitor: string;
    event: string;
    origin: string;
    properties: Record<string, unknown>;
}
export interface Lifecycle {
    capture(lead: CapturedLead): Promise<void>;
    event(key: string, name: string): Promise<void>;
    forward(request: Request): Promise<Response>;
}
export interface Tools {
    experiments: Experiments;
    analytics: Analytics;
    lifecycle?: Lifecycle;
}
export interface EdgeOptions {
    config: Resolved;
    origin(request: Request): Promise<Response>;
    tools: Tools;
    background(work: Promise<unknown>): void;
    newVisitor?(): string;
}
export declare const CAMPAIGN_PARAMS: ReadonlySet<string>;
export declare function createEdge(options: EdgeOptions): (request: Request) => Promise<Response>;
export declare function parseCookies(header: string | null): Record<string, string>;

// dist/posthog.d.ts
import type { Tools } from './index.ts';
export interface PostHogOptions {
    key: string;
    host: string;
    fetch?: typeof fetch;
    timeoutMs?: number;
}
export declare function posthog(options: PostHogOptions): Tools;

// dist/worker.d.ts
import { type Config } from '@cmokit/cli';
export interface WorkerEnv {
    CMOKIT_ORIGIN?: string;
    LIFECYCLE?: {
        fetch(input: Request | string, init?: RequestInit): Promise<Response>;
    };
}
interface ExecutionContext {
    waitUntil(work: Promise<unknown>): void;
}
export declare function createWorker(config: Config): {
    fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response>;
};
export {};
