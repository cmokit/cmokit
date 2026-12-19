// The published types of @cmokit/astro, written by scripts/write-contracts.ts. Do not edit.

// dist/client.d.ts
import { type CaptureResult } from 'posthog-js';
export interface ClientOptions {
    key: string;
    apiHost: string;
    uiHost: string;
    flags: string[];
    convert: string;
}
export declare function start(options: ClientOptions): void;
export declare function withoutQueries(event: CaptureResult | null): CaptureResult | null;

// dist/index.d.ts
import type { AstroIntegration } from 'astro';
import { type Config } from '@cmokit/cli';
import type { ClientOptions } from './client.ts';
export type { ClientOptions };
export default function cmokit(config: Config): AstroIntegration;
