// Runs a Worker in Cloudflare's local runtime (workerd, through wrangler) from its real wrangler
// configuration and entry point, with the bindings that configuration declares, for the Worker tests
// (ADR-0075). Containers are off, remote bindings stay local, and nothing is kept on disk, so each run
// starts from empty stores. `vars` replaces a configured
// variable, such as the address of an outside service, with a stand-in. Workers started with the same
// `registry` reach each other over their service bindings, as deployed ones do; `services` points a
// binding at another Worker in it, such as a stand-in for an outside service, and `outbound` answers
// every request the Worker makes to the internet.

import { unstable_startWorker } from 'wrangler';

export type Running = Awaited<ReturnType<typeof unstable_startWorker>>;
/** What a running Worker answers a request with. */
export type Answer = Awaited<ReturnType<Running['fetch']>>;
type Outbound = NonNullable<
  NonNullable<Parameters<typeof unstable_startWorker>[0]['dev']>['outboundService']
>;

export interface Options {
  /** The directory Workers started together share, so their service bindings reach each other. */
  registry?: string;
  /** Bindings to replace with a service binding to another Worker in the registry, by its name. */
  services?: Record<string, string>;
  /** Answers each request the Worker makes to the internet, in place of the internet. */
  outbound?: Outbound;
  /** Runs the Worker's cron trigger at /__scheduled, as the deployed one runs it on its schedule. */
  scheduled?: boolean;
}

/** The Worker from the wrangler configuration at `config`, from the repository root, once it is ready. */
export async function started(
  config: string,
  vars: Record<string, string> = {},
  options: Options = {},
): Promise<Running> {
  process.env.WRANGLER_SEND_METRICS = 'false';
  const worker = await unstable_startWorker({
    config,
    bindings: {
      ...Object.fromEntries(
        Object.entries(vars).map(([name, value]) => [name, { type: 'plain_text', value }]),
      ),
      ...Object.fromEntries(
        Object.entries(options.services ?? {}).map(([name, service]) => [
          name,
          { type: 'service', service },
        ]),
      ),
    },
    dev: {
      server: { hostname: '127.0.0.1', port: 0 },
      // The Worker sees each request at the https address it was made to, as it would deployed.
      origin: { secure: true },
      inspector: false,
      enableContainers: false,
      remote: false,
      logLevel: 'error',
      // Each request keeps the address it was made to, not the first route's, so a Worker on two origins
      // answers each as deployed.
      inferOriginFromRoutes: false,
      persist: false,
      ...(options.registry ? { registry: options.registry } : {}),
      ...(options.outbound ? { outboundService: options.outbound } : {}),
      ...(options.scheduled ? { testScheduled: true } : {}),
    },
  });
  await worker.ready;
  return worker;
}
