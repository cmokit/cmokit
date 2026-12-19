// The shapes of CMOKit's published interfaces (ADR-0071): the MCP tools the content server
// lists, as their names, input shapes and hints, and each published package's declaration files. A
// change to either shows as a diff in docs/contracts/, which a code owner reviews, and a package whose
// declarations lose a line needs a minor or major changeset (scripts/releases.ts).
// `npm run contracts` writes them after `npm run build`; `npm run check:contracts` fails when the
// committed copies are not current.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Keys whose text is prose for a model or a person, not part of an interface. */
const PROSE = ['description', 'title', 'lead'];

/**
 * A tool's or schema's shape, with its prose left out: every `description`, `title` and `lead` that is
 * text goes, except inside a `properties` map, where the keys are a tool's own argument names.
 */
export function shape(value: unknown, inProperties = false): unknown {
  if (Array.isArray(value)) return value.map((item) => shape(item));
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (!inProperties && PROSE.includes(key) && typeof item === 'string') continue;
    out[key] = shape(item, !inProperties && key === 'properties');
  }
  return out;
}

/** The tools' contract: each tool's shape, sorted by name, as JSON. */
export function toolsContract(tools: { name: string }[]): string {
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name));
  return `${JSON.stringify(
    sorted.map((tool) => shape(tool)),
    null,
    2,
  )}\n`;
}

/**
 * Declarations with their comments, blank lines and trailing commas left out, so a reworded comment or
 * a reformatted list is no change.
 */
export function declarations(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/,(\s*[}\])])/g, '$1')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line) && line.trim() !== '')
    .join('\n');
}

/** A package's contract: each declaration file, by its path in the package, with its comments left out. */
export function typesContract(name: string, files: { path: string; text: string }[]): string {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const sections = sorted.map((file) => `// ${file.path}\n${declarations(file.text)}`);
  return `// The published types of ${name}, written by scripts/contracts.ts. Do not edit.\n\n${sections.join('\n\n')}\n`;
}

export interface TypedPackage {
  dir: string;
  name: string;
  /** Its built declaration files, by path in the package. */
  files: { path: string; text: string }[];
}

/** Every contract, by its file name in `docs/contracts/`. */
export function contracts(
  tools: { name: string }[],
  packages: TypedPackage[],
): Map<string, string> {
  const out = new Map([['mcp-tools.json', toolsContract(tools)]]);
  for (const p of packages) {
    if (p.files.length === 0)
      throw new Error(`packages/${p.dir} has no declarations; run npm run build first`);
    out.set(`${p.dir}.d.ts`, typesContract(p.name, p.files));
  }
  return out;
}

/** What is wrong with the committed contracts: each one not current, and each file that is none. */
export function staleContracts(
  wanted: Map<string, string>,
  committed: Map<string, string>,
): string[] {
  return [
    ...[...wanted]
      .filter(([file, text]) => committed.get(file) !== text)
      .map(([file]) => `docs/contracts/${file} is not current`),
    ...[...committed.keys()]
      .filter((file) => !wanted.has(file) && file !== 'README.md')
      .map((file) => `docs/contracts/${file} is no contract`),
  ];
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const target = join(root, 'docs', 'contracts');
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
    );
  // The published packages that export types: not private, with an `exports` map.
  const packages = readdirSync(join(root, 'packages')).flatMap((dir): TypedPackage[] => {
    const pkg = join(root, 'packages', dir);
    const manifest = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
    if (manifest.private || !manifest.exports) return [];
    const declared = walk(join(pkg, 'dist')).filter((path) => path.endsWith('.d.ts'));
    return [
      {
        dir,
        name: manifest.name,
        files: declared.map((path) => ({
          path: relative(pkg, path),
          text: readFileSync(path, 'utf8'),
        })),
      },
    ];
  });
  const { listTools } = await import('../packages/content/src/index.ts');
  // Every card built, as hosted CMOKit runs, so card-only tools and the upload probe are listed.
  const apps = {
    waitlist: '',
    setup: '',
    boost: '',
    make: '',
    status: '',
    brief: '',
    brand: '',
    plan: '',
    messages: '',
    probe: '',
  };
  const wanted = contracts(listTools(apps) as { name: string }[], packages);
  if (process.argv.includes('--check')) {
    const committed = new Map(
      readdirSync(target).map((file) => [file, readFileSync(join(target, file), 'utf8')]),
    );
    const problems = staleContracts(wanted, committed);
    if (problems.length) {
      console.error(
        `${problems.join('\n')}\n\nRun \`npm run build && npm run contracts\`, and commit the result for a code owner to review.`,
      );
      process.exit(1);
    }
    console.log(`${wanted.size} contracts are current.`);
  } else {
    mkdirSync(target, { recursive: true });
    for (const [file, text] of wanted) writeFileSync(join(target, file), text);
    console.log(`Wrote ${wanted.size} contracts to docs/contracts/.`);
  }
}
