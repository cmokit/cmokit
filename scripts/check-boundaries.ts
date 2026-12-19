// Checks the package boundaries of ADR-0003, ADR-0010, ADR-0013, ADR-0015 and ADR-0032: the edge
// depends, directly or through another package, on neither the lifecycle nor a database client; no
// package depends on a database client; the edge's, the lifecycle's and the content server's handlers
// name no bought tool, only their adapters and the Workers that wire them do, and the issuer's likewise; only the
// issuer names a KV namespace, the one its old OAuth library kept grants in, and only the issuer's Worker reads it,
// to copy people across and to erase a person, and writes nothing to it (ADR-0035); and the edge
// reaches nothing of
// the command line's but its configuration, so it never holds the experiments tool's administrative
// key. Also ADR-0022's: the cmokit plugin declares no local MCP server, so everything in it works in
// chat, and pins no version, so every install follows the commits. Run with `npm run check:boundaries`.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const packages = join(root, 'packages');

const FORBIDDEN_FOR_EDGE = [
  '@cmokit/lifecycle',
  'pg',
  'postgres',
  '@electric-sql/pglite',
  'kysely',
  'drizzle-orm',
  '@prisma/client',
];
const DATABASE_CLIENTS = FORBIDDEN_FOR_EDGE.slice(1);
const WIRING = ['posthog.ts', 'sendgrid.ts', 'luma.ts', 'stripe.ts', 'worker.ts', 'workers.d.ts'];
const TOOLS = /posthog|growthbook|statsig|cloudflare|sendgrid|stripe|twilio|customer\.io|luma/i;

const errors: string[] = [];

function dependencies(name: string): string[] {
  const dir = readdirSync(packages)
    .map((d) => join(packages, d))
    .find((d) => {
      const manifest = join(d, 'package.json');
      return existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name === name;
    });
  if (!dir) return [];
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies });
}

const seen = new Set<string>();
const queue = ['@cmokit/edge'];
while (queue.length > 0) {
  const name = queue.shift()!;
  for (const dep of dependencies(name)) {
    if (FORBIDDEN_FOR_EDGE.includes(dep))
      errors.push(`@cmokit/edge depends on ${dep} through ${name}`);
    if (!seen.has(dep)) {
      seen.add(dep);
      queue.push(dep);
    }
  }
}

for (const dir of readdirSync(packages)) {
  for (const dep of dependencies(
    JSON.parse(readFileSync(join(packages, dir, 'package.json'), 'utf8')).name,
  )) {
    if (DATABASE_CLIENTS.includes(dep))
      errors.push(`packages/${dir} depends on the database client ${dep}`);
  }
}

const edgeSource = join(packages, 'edge', 'src');
for (const pkg of ['edge', 'lifecycle', 'content', 'issuer']) {
  const source = join(packages, pkg, 'src');
  for (const file of readdirSync(source)) {
    if (!file.endsWith('.ts') || WIRING.includes(file)) continue;
    if (TOOLS.test(readFileSync(join(source, file), 'utf8')))
      errors.push(`packages/${pkg}/src/${file} names a bought tool`);
  }
}

// Only the issuer names a KV namespace, the old OAuth library's. Only its Worker lists that namespace's grants, for the
// one-time copy of people, and deletes them, when a person is erased; nothing puts anything in it (ADR-0035).
for (const dir of readdirSync(packages)) {
  const source = join(packages, dir, 'src');
  if (!existsSync(source)) continue;
  for (const file of readdirSync(source).filter((f) => f.endsWith('.ts'))) {
    const text = readFileSync(join(source, file), 'utf8');
    if (dir !== 'issuer' && /OAUTH_KV|KVNamespace/.test(text))
      errors.push(`packages/${dir}/src/${file} names a KV namespace`);
    const reads =
      dir === 'issuer' && file === 'worker.ts'
        ? /OAUTH_KV\s*\.\s*(get|put|getWithMetadata)\b/
        : /OAUTH_KV\s*\.\s*(get|put|list|delete|getWithMetadata)\b/;
    if (reads.test(text))
      errors.push(`packages/${dir}/src/${file} reads or writes the old OAuth library's namespace`);
  }
}

// The edge imports `@cmokit/cli` only by its main entry, and that entry imports nothing local.
for (const file of readdirSync(edgeSource).filter((f) => f.endsWith('.ts'))) {
  for (const [, specifier] of readFileSync(join(edgeSource, file), 'utf8').matchAll(
    /from '(@cmokit\/cli[^']*)'/g,
  )) {
    if (specifier !== '@cmokit/cli') errors.push(`packages/edge/src/${file} imports ${specifier}`);
  }
}
const cliEntry = readFileSync(join(packages, 'cli', 'src', 'index.ts'), 'utf8');
if (/from '\.\//.test(cliEntry))
  errors.push('packages/cli/src/index.ts imports a module of its own, which the edge would bundle');

// The cmokit plugin declares no local MCP server, in its manifest or in a .mcp.json of its own.
const plugin = join(root, 'plugins', 'cmokit');
for (const file of [join('.claude-plugin', 'plugin.json'), '.mcp.json']) {
  const path = join(plugin, file);
  if (!existsSync(path)) continue;
  const json = JSON.parse(readFileSync(path, 'utf8'));
  for (const [name, server] of Object.entries<{ command?: string }>(json.mcpServers ?? {})) {
    if (server.command) errors.push(`plugins/cmokit/${file} declares ${name}, a local MCP server`);
  }
}
// It carries no version, so every install, Claude Code's included, follows the commits (ADR-0022).
const manifest = JSON.parse(readFileSync(join(plugin, '.claude-plugin', 'plugin.json'), 'utf8'));
if ('version' in manifest)
  errors.push(
    'plugins/cmokit/.claude-plugin/plugin.json pins a version, so a Claude Code install would stay on its first copy',
  );

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('Package boundaries hold.');
