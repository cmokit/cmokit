// Checks the package boundaries of ADR-0003, ADR-0010, ADR-0013, ADR-0015 and ADR-0032: the edge
// depends, directly or through another package, on neither the lifecycle nor a database client; no
// package depends on a database client; the edge's, the lifecycle's and the content server's handlers
// name no bought tool, only their adapters and the Workers that wire them do, and the issuer's likewise; only the
// issuer names a KV namespace, the one its old OAuth library kept grants in, and only the issuer's Worker reads it,
// to copy people across and to erase a person, and writes nothing to it (ADR-0035); and nothing
// depends on the command line, so the edge never holds the experiments tool's administrative key,
// while the configuration every part shares depends on nothing and its entry imports no module of its
// own, so a Worker bundles only what it imports (ADR-0088). Also ADR-0022's: the cmokit plugin
// declares no local MCP server, so everything in it works in chat, and pins no version, so every
// install follows the commits. And ADR-0066's: every workflow that
// runs in the production environment waits its turn in the one production-data queue, so no two change
// live data at once. And ADR-0030's: what the shipped migrations call, in the content server's
// frozen.ts, imports nothing. No package's modules, nor the cards', import each other in a cycle by the
// imports that run. Imports are read by parsing each source file, in every folder under a
// package's src and the cards' apps folder, a card's JSX compiled away first, so no quote style,
// subfolder, re-export or dynamic import() slips past. Run with
// `npm run check:boundaries`.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, posix } from 'node:path';
import { init, parse } from 'es-module-lexer';
import { transformSync } from 'esbuild';

await init();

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
const CLI = '@cmokit/cli';
const CONFIG = '@cmokit/config';
const WIRING = [
  'posthog.ts',
  'sendgrid.ts',
  'cloudflare-email.ts',
  'luma.ts',
  'stripe.ts',
  'worker.ts',
  'workers.d.ts',
];
const TOOLS = /posthog|growthbook|statsig|cloudflare|sendgrid|stripe|twilio|customer\.io|luma/i;

/** The repository as the check sees it: a file's text, or undefined where there is none, and a folder's entries (none for a file). */
export interface Tree {
  read(path: string): string | undefined;
  list(dir: string): string[];
}

interface Manifest {
  name?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const manifestOf = (tree: Tree, dir: string): Manifest | undefined => {
  const text = tree.read(`packages/${dir}/package.json`);
  if (text === undefined) return undefined;
  const manifest: Manifest = JSON.parse(text);
  return manifest;
};

const dependenciesOf = (manifest: Manifest | undefined) =>
  Object.keys({ ...manifest?.dependencies, ...manifest?.peerDependencies });

/** The edge reaches neither the lifecycle nor a database client, directly or through another package. */
function edgeProblems(tree: Tree): string[] {
  const byName = new Map(
    tree.list('packages').map((dir) => [manifestOf(tree, dir)?.name, manifestOf(tree, dir)]),
  );
  const problems: string[] = [];
  const seen = new Set<string>();
  const queue = ['@cmokit/edge'];
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    for (const dep of dependenciesOf(byName.get(name))) {
      if (FORBIDDEN_FOR_EDGE.includes(dep))
        problems.push(`@cmokit/edge depends on ${dep} through ${name}`);
      if (!seen.has(dep)) {
        seen.add(dep);
        queue.push(dep);
      }
    }
  }
  return problems;
}

/** The paths under a folder, relative to it, of every file in it and in its folders. */
function filesUnder(tree: Tree, dir: string): string[] {
  return tree.list(dir).flatMap((entry) => {
    const inner = filesUnder(tree, `${dir}/${entry}`);
    return inner.length > 0 ? inner.map((path) => `${entry}/${path}`) : [entry];
  });
}

/** The TypeScript files of a package's src folder and its subfolders, by their path in src, with their text. */
const sources = (tree: Tree, pkg: string): [string, string][] =>
  filesUnder(tree, `packages/${pkg}/src`)
    .filter((file) => file.endsWith('.ts'))
    .map((file) => [file, tree.read(`packages/${pkg}/src/${file}`) ?? '']);

/**
 * What a file imports: the specifier of each import, re-export and import() it makes, or null for an
 * import() whose specifier is worked out at run time, which no check can follow.
 */
function importsOf(text: string): (string | null)[] {
  return parse(text, 'source.ts')[0]
    .filter((entry) => entry.type !== 'import-meta')
    .map((entry) => entry.specifier ?? null);
}

/** A file's imports, or the problem that it can't be parsed. */
function readImports(path: string, text: string): (string | null)[] | string {
  try {
    return importsOf(text);
  } catch {
    return `${path} can't be parsed, so its imports can't be checked`;
  }
}

/** No package names a KV namespace: Durable Objects and the issuer's D1 database are the stores (ADR-0003, ADR-0035). */
function namespaceProblems(tree: Tree, dir: string): string[] {
  const problems: string[] = [];
  for (const [file, text] of sources(tree, dir)) {
    if (/KVNamespace|KvNamespace|OAUTH_KV/.test(text))
      problems.push(`packages/${dir}/src/${file} names a KV namespace`);
  }
  return problems;
}

/** The cmokit plugin declares no local MCP server, and pins no version (ADR-0022). */
function pluginProblems(tree: Tree): string[] {
  const problems: string[] = [];
  for (const file of ['.claude-plugin/plugin.json', '.mcp.json']) {
    const text = tree.read(`plugins/cmokit/${file}`);
    if (text === undefined) continue;
    const json: { mcpServers?: Record<string, { command?: string }> } = JSON.parse(text);
    for (const [name, server] of Object.entries(json.mcpServers ?? {})) {
      if (server.command)
        problems.push(`plugins/cmokit/${file} declares ${name}, a local MCP server`);
    }
  }
  const manifest: object = JSON.parse(
    tree.read('plugins/cmokit/.claude-plugin/plugin.json') ?? '{}',
  );
  if ('version' in manifest)
    problems.push(
      'plugins/cmokit/.claude-plugin/plugin.json pins a version, so a Claude Code install would stay on its first copy',
    );
  return problems;
}

/** The TypeScript modules of a folder and its subfolders, cards (.tsx) included, by their path in it, with their text. */
const modulesUnder = (tree: Tree, dir: string): [string, string][] =>
  filesUnder(tree, dir)
    .filter((file) => file.endsWith('.ts') || file.endsWith('.tsx'))
    .map((file) => [file, tree.read(`${dir}/${file}`) ?? '']);

/**
 * A module as it runs: a card's JSX and types compiled away as the cards' build does, keeping every
 * import as written but `import type` (verbatimModuleSyntax), since the import parser reads no JSX.
 */
function asRun(from: string, text: string): string {
  if (!from.endsWith('.tsx')) return text;
  return transformSync(text, {
    loader: 'tsx',
    jsx: 'automatic',
    sourcefile: from,
    tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } },
  }).code;
}

/** The modules of the same folder a file imports by an import that runs, by their path in it; undefined if it can't be read. */
function runtimeImports(
  from: string,
  text: string,
  files: Map<string, string>,
): string[] | undefined {
  let found: ReturnType<typeof parse>[0];
  try {
    found = parse(asRun(from, text), from)[0];
  } catch {
    return undefined;
  }
  const kept = found.filter(
    (entry) =>
      entry.type !== 'import-meta' &&
      entry.specifier?.startsWith('.') &&
      !('typeOnly' in entry && entry.typeOnly),
  );
  return kept
    .map((entry) => posix.normalize(posix.join(posix.dirname(from), entry.specifier ?? '')))
    .filter((path) => files.has(path));
}

/**
 * The cycles among a folder's modules, by the imports that run: a type-only import is erased when the
 * code runs, so it makes no cycle. Each cycle is reported once, from the module it is first met at, and
 * a module whose imports can't be read is reported, so none is skipped unseen.
 */
function cycleProblems(tree: Tree, dir: string): string[] {
  const files = new Map(modulesUnder(tree, dir));
  const problems: string[] = [];
  const read = new Map<string, string[]>();
  const runs = (from: string) => {
    const known = read.get(from);
    if (known) return known;
    const found = runtimeImports(from, files.get(from) ?? '', files);
    if (found === undefined)
      problems.push(`${dir}/${from} can't be parsed, so its imports can't be checked`);
    read.set(from, found ?? []);
    return found ?? [];
  };
  const done = new Set<string>();
  const visit = (file: string, path: string[]) => {
    if (done.has(file)) return;
    const at = path.indexOf(file);
    if (at >= 0) {
      const cycle = [...path.slice(at), file].join(' → ');
      problems.push(`${dir} has an import cycle: ${cycle}`);
      return;
    }
    for (const next of runs(file)) visit(next, [...path, file]);
    done.add(file);
  };
  for (const file of files.keys()) visit(file, []);
  return problems;
}

/**
 * The edge imports nothing of `@cmokit/cli` and `@cmokit/config` only by its main entry, which imports
 * nothing local (ADR-0088), and what the shipped migrations call imports nothing (ADR-0030).
 */
function importProblems(tree: Tree): string[] {
  const problems: string[] = [];
  for (const [file, text] of sources(tree, 'edge')) {
    const path = `packages/edge/src/${file}`;
    const imports = readImports(path, text);
    if (typeof imports === 'string') {
      problems.push(imports);
      continue;
    }
    for (const specifier of imports) {
      if (specifier === null)
        problems.push(`${path} imports a module named at run time, which the check can't follow`);
      else if (
        specifier === CLI ||
        specifier.startsWith(`${CLI}/`) ||
        specifier.startsWith(`${CONFIG}/`)
      )
        problems.push(`${path} imports ${specifier}`);
    }
  }
  // What the shipped migrations call is frozen, so it reaches nothing that can still change (ADR-0030).
  const frozen = 'packages/content/src/frozen.ts';
  const frozenImports = readImports(frozen, tree.read(frozen) ?? '');
  if (typeof frozenImports === 'string') problems.push(frozenImports);
  else if (frozenImports.length > 0)
    problems.push(`${frozen} imports a module, which shipped migrations would then change with`);
  const entry = 'packages/config/src/index.ts';
  const entryImports = readImports(entry, tree.read(entry) ?? '');
  if (typeof entryImports === 'string') problems.push(entryImports);
  else if (entryImports.some((specifier) => specifier === null || specifier.startsWith('.')))
    problems.push(`${entry} imports a module of its own, which the edge would bundle`);
  return problems;
}

/** Every broken boundary, in the words the check prints. */
/** The production-data queue every workflow in the production environment waits in (ADR-0066). */
const QUEUE = ['group: production-data', 'queue: max'];

function workflowProblems(tree: Tree): string[] {
  const problems: string[] = [];
  for (const file of tree.list('.github/workflows').filter((name) => name.endsWith('.yml'))) {
    const text = tree.read(`.github/workflows/${file}`) ?? '';
    if (!/^\s+environment: production\s*$/m.test(text)) continue;
    const block = /^concurrency:\n((?:[ \t]+\S.*\n)+)/m.exec(text)?.[1] ?? '';
    const lines = block.split('\n').map((line) => line.trim());
    if (!QUEUE.every((line) => lines.includes(line)))
      problems.push(
        `.github/workflows/${file} runs in production outside the production-data queue (group: production-data, queue: max)`,
      );
  }
  return problems;
}

/** Nothing depends on the command line, and the configuration every part shares depends on nothing (ADR-0088). */
function sharedProblems(tree: Tree, dir: string): string[] {
  const manifest = manifestOf(tree, dir);
  const dependencies = dependenciesOf(manifest);
  if (manifest?.name === CONFIG)
    return dependencies.map(
      (dep) => `packages/${dir} depends on ${dep}, and ${CONFIG} depends on nothing`,
    );
  return dependencies.includes(CLI)
    ? [`packages/${dir} depends on ${CLI}, the command line, which nothing depends on`]
    : [];
}

export function boundaryProblems(tree: Tree): string[] {
  const problems = edgeProblems(tree);
  const packages = tree.list('packages');
  for (const dir of packages) {
    for (const dep of dependenciesOf(manifestOf(tree, dir))) {
      if (DATABASE_CLIENTS.includes(dep))
        problems.push(`packages/${dir} depends on the database client ${dep}`);
    }
  }
  for (const pkg of ['edge', 'lifecycle', 'content', 'issuer']) {
    for (const [file, text] of sources(tree, pkg)) {
      if (!WIRING.includes(basename(file)) && TOOLS.test(text))
        problems.push(`packages/${pkg}/src/${file} names a bought tool`);
    }
  }
  for (const dir of packages) problems.push(...namespaceProblems(tree, dir));
  // No package's modules import each other in a cycle, so a change to one ripples only one way.
  for (const dir of packages) problems.push(...cycleProblems(tree, `packages/${dir}/src`));
  problems.push(...cycleProblems(tree, 'packages/content/apps'));
  problems.push(...importProblems(tree));
  for (const dir of packages) problems.push(...sharedProblems(tree, dir));
  // A file another rule also found unreadable is named once.
  return [...new Set([...problems, ...pluginProblems(tree), ...workflowProblems(tree)])];
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const problems = boundaryProblems({
    read: (path) =>
      existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : undefined,
    list: (dir) =>
      existsSync(join(root, dir)) && statSync(join(root, dir)).isDirectory()
        ? readdirSync(join(root, dir))
        : [],
  });
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('Package boundaries hold.');
}
