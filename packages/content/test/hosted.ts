// The content Worker as it runs hosted, for tests that call it over HTTP: one brand, acme, whose user
// is ada (token ta), another, other, whose user is bob (token tb), and an in-memory media bucket.

import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import type { ContentEnv } from '../src/worker.ts';
import { KEY, mediaStore, objectState, portal } from './fixtures.ts';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') {
      return {
        url: 'data:text/javascript,export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
        shortCircuit: true,
      };
    }
    return next(specifier, context);
  },
});
const { createContentWorker } = await import('../src/worker.ts');

/** The Worker with one brand, acme, whose user is ada, and a media bucket; with renders, a renderer that makes nothing. */
export async function hosted(renders = false) {
  const { worker, Customer } = createContentWorker({
    tokens: () => ({
      check: async (token) =>
        token === 'ta'
          ? { person: 'ada', audience: 'aud' }
          : token === 'tb'
            ? { person: 'bob', audience: 'aud' }
            : undefined,
    }),
    portal,
  });
  const objects = new Map<string, InstanceType<typeof Customer>>();
  const media = mediaStore();
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    APP_URL: 'https://app.example',
    WAITLIST_CUSTOMER: 'acme',
    MEDIA: media.store,
    ...(renders
      ? {
          RENDERER: {
            idFromName: (name: string) => name,
            get: () => ({ fetch: async () => Response.json({ lengths: {}, silence: '' }) }),
          },
        }
      : {}),
    ISSUER: {
      fetch: async () => new Response(null, { status: 404 }),
      validateToken: async () => null,
      customers: async (person: string) => (person === 'ada' ? ['acme'] : ['other']),
      brands: async (person: string) => [{ slug: person === 'ada' ? 'acme' : 'other', name: null }],
      addCustomer: async () => {},
      nameCustomer: async () => true,
      email: async () => null,
      emails: async () => [],
      deletePerson: async () => {},
    },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit): Promise<Response> => {
          let object = objects.get(id as string);
          if (!object) {
            object = new Customer(
              objectState(new DatabaseSync(':memory:')),
              env as unknown as ContentEnv,
            );
            objects.set(id as string, object);
          }
          return object.fetch(new Request(input, init));
        },
      }),
    },
  } as unknown as ContentEnv;
  const call = async (slug: string, method: string, ...args: unknown[]) =>
    (
      (await (
        await env.CUSTOMERS.get(env.CUSTOMERS.idFromName(slug)).fetch(
          `https://customer/${method}`,
          { method: 'POST', body: JSON.stringify(args) },
        )
      ).json()) as { result: unknown }
    ).result;
  await call('acme', 'addUser', 'ada');
  await call('other', 'addUser', 'bob');
  return { worker, env, media, call };
}
