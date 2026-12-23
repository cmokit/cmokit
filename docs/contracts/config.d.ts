// The published types of @cmokit/config, written by scripts/contracts.ts. Do not edit.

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
