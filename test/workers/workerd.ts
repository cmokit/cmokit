// Runs a Worker in Cloudflare's local runtime (workerd, through wrangler) from its real wrangler
// configuration and entry point, with the bindings that configuration declares, for the Worker tests
// (ADR-0075). Containers are off, and remote bindings stay local. `vars` replaces a configured
// variable, such as the address of an outside service, with a stand-in.

import { unstable_startWorker } from 'wrangler';

export type Running = Awaited<ReturnType<typeof unstable_startWorker>>;

/** The Worker from the wrangler configuration at `config`, from the repository root, once it is ready. */
export async function started(config: string, vars: Record<string, string> = {}): Promise<Running> {
  process.env.WRANGLER_SEND_METRICS = 'false';
  const worker = await unstable_startWorker({
    config,
    bindings: Object.fromEntries(
      Object.entries(vars).map(([name, value]) => [name, { type: 'plain_text', value }]),
    ),
    dev: {
      server: { hostname: '127.0.0.1', port: 0 },
      // The Worker sees each request at the https address it was made to, as it would deployed.
      origin: { secure: true },
      inspector: false,
      enableContainers: false,
      remote: false,
      logLevel: 'error',
    },
  });
  await worker.ready;
  return worker;
}
