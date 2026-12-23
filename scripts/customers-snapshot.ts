// Proves that a change to the content server's Worker loses none of its Durable Object class `Customer`,
// which holds every brand's records. `save <file>` writes the class's namespace id and every object in
// it (its id and whether it holds data), read from Cloudflare's API. `check <file>` reads them again
// and exits non-zero if the namespace changed or any object is missing or lost its data. It prints
// counts only. Run in the deploy workflow with CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN set.
// `before <wrangler config>` runs first, before anything is deployed, and needs no credentials: it
// reads the configuration the deploy would ship, as Wrangler reads it, and exits non-zero if deploying
// it would delete, rename or move the class, or point the Worker or its binding elsewhere. The check
// after the deploy stays, for whatever a configuration can't show.

import { readFileSync, writeFileSync } from 'node:fs';
import { unstable_readConfig } from 'wrangler';

const CLASS = 'Customer';
const WORKER = 'cmokit';

export interface Snapshot {
  namespace: { id: string };
  objects: { id: string; hasStoredData: boolean }[];
}

/** What the later snapshot lost against the earlier one, or [] when nothing was. */
export function compare(before: Snapshot, after: Snapshot): string[] {
  const problems: string[] = [];
  if (after.namespace.id !== before.namespace.id)
    problems.push(`the namespace changed from ${before.namespace.id} to ${after.namespace.id}`);
  const now = new Map(after.objects.map((o) => [o.id, o]));
  const missing = before.objects.filter((o) => !now.has(o.id)).length;
  const emptied = before.objects.filter(
    (o) => o.hasStoredData && now.get(o.id)?.hasStoredData === false,
  ).length;
  if (missing) problems.push(`${missing} of ${before.objects.length} objects are missing`);
  if (emptied)
    problems.push(
      `${emptied} of ${before.objects.filter((o) => o.hasStoredData).length} objects holding data no longer do`,
    );
  return problems;
}

/** The parts of a Wrangler configuration that decide where the class's objects live. */
export interface DeployConfig {
  name?: string | undefined;
  exports?: Record<string, { type?: string; state?: string; storage?: string }> | undefined;
  durable_objects?: { bindings?: { class_name: string; script_name?: string | undefined }[] };
  migrations?: {
    deleted_classes?: string[];
    renamed_classes?: { from: string; to: string }[];
    transferred_classes?: { from: string; to: string }[];
  }[];
}

/** Why the class's declaration would lose its objects: it must stay declared as created, on SQLite. */
function declarationLosses(config: DeployConfig): string[] {
  const declared = config.exports?.[CLASS];
  if (declared === undefined) return [`${CLASS} is not declared in exports`];
  if ((declared.state ?? 'created') !== 'created')
    return [`${CLASS} is declared ${declared.state}`];
  if (declared.storage !== 'sqlite')
    return [`${CLASS}'s storage would be ${declared.storage ?? 'unset'}, not sqlite`];
  return [];
}

/** Each migration that deletes, renames or moves the class. */
const migrationLosses = (config: DeployConfig): string[] =>
  (config.migrations ?? []).flatMap((migration) => [
    ...(migration.deleted_classes?.includes(CLASS) ? [`a migration deletes ${CLASS}`] : []),
    ...(migration.renamed_classes?.some((r) => r.from === CLASS)
      ? [`a migration renames ${CLASS}`]
      : []),
    ...(migration.transferred_classes?.some((t) => t.from === CLASS)
      ? [`a migration moves ${CLASS} to another Worker`]
      : []),
  ]);

/** The Worker reaches the class through at least one binding, and none names another Worker's. */
function bindingLosses(config: DeployConfig): string[] {
  const bindings = (config.durable_objects?.bindings ?? []).filter((b) => b.class_name === CLASS);
  if (bindings.length === 0) return [`no binding reaches ${CLASS}`];
  return bindings
    .filter((b) => b.script_name !== undefined && b.script_name !== WORKER)
    .map((b) => `a binding reaches ${CLASS} on ${b.script_name}, not ${WORKER}`);
}

/**
 * Why deploying this configuration would lose the class's objects, or [] when it keeps them: the Worker
 * keeps its name, the class stays declared as created with SQLite storage, no migration deletes,
 * renames or moves it, and the Worker's bindings to it name no other Worker.
 */
export const configLosses = (config: DeployConfig): string[] => [
  ...(config.name === WORKER
    ? []
    : [`the Worker would be ${config.name ?? 'unnamed'}, not ${WORKER}`]),
  ...declarationLosses(config),
  ...migrationLosses(config),
  ...bindingLosses(config),
];

async function api<T>(path: string): Promise<{ result: T; result_info?: { cursor?: string } }> {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/workers/durable_objects/${path}`,
    {
      headers: { authorization: `Bearer ${token}` },
    },
  );
  const body = (await response.json()) as {
    success: boolean;
    errors: { message: string }[];
    result: T;
    result_info?: { cursor?: string };
  };
  if (!response.ok || !body.success)
    throw new Error(
      `Cloudflare answered ${response.status}: ${body.errors?.map((e) => e.message).join('; ')}`,
    );
  return body;
}

async function snapshot(): Promise<Snapshot> {
  const { result } = await api<{ id: string; class: string; script: string }[]>(
    'namespaces?per_page=1000',
  );
  const found = result.filter((n) => n.class === CLASS && n.script === WORKER);
  if (found.length !== 1)
    throw new Error(`expected one ${CLASS} namespace on ${WORKER}, found ${found.length}`);
  const [{ id } = { id: '' }] = found;
  const objects: Snapshot['objects'] = [];
  let cursor = '';
  do {
    const page = await api<Snapshot['objects']>(
      `namespaces/${id}/objects?limit=10000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    );
    objects.push(
      ...page.result.map((o) => ({ id: o.id, hasStoredData: o.hasStoredData === true })),
    );
    cursor = page.result_info?.cursor ?? '';
  } while (cursor);
  return { namespace: { id }, objects };
}

const describe = (s: Snapshot) =>
  `${CLASS} namespace ${s.namespace.id} on ${WORKER}: ${s.objects.length} objects, ${s.objects.filter((o) => o.hasStoredData).length} holding data`;

async function main([command, file]: string[]) {
  if (command === 'save' && file) {
    const now = await snapshot();
    writeFileSync(file, JSON.stringify(now));
    console.log(`Saved ${describe(now)}.`);
    return;
  }
  if (command === 'check' && file) {
    const before = JSON.parse(readFileSync(file, 'utf8')) as Snapshot;
    const after = await snapshot();
    const problems = compare(before, after);
    console.log(`Now ${describe(after)}.`);
    if (problems.length) {
      for (const problem of problems) console.log(`::error::${problem}`);
      process.exit(1);
    }
    return;
  }
  if (command === 'before' && file) {
    const problems = configLosses(unstable_readConfig({ config: file }));
    if (problems.length) {
      for (const problem of problems) console.log(`::error::${problem}`);
      console.log(`Deploying ${file} would lose brands' records, so nothing is deployed.`);
      process.exit(1);
    }
    console.log(`${file} keeps every ${CLASS} object on ${WORKER}.`);
    return;
  }
  console.error(
    'Usage: node scripts/customers-snapshot.ts before <wrangler config> | save <file> | check <file>',
  );
  process.exit(2);
}

if (process.argv[1] === import.meta.filename) await main(process.argv.slice(2));
