// The shapes of CMOKit's published interfaces (ADR-0071): the MCP tools the content server
// lists, as their names, input shapes and hints, and each published package's declaration files. A
// change to either shows as a diff in docs/contracts/, which a code owner reviews, and a package whose
// declarations lose a line needs a minor or major changeset (scripts/releases.ts).
// scripts/write-contracts.ts writes them with these functions.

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
  return `${JSON.stringify(sorted.map((tool) => shape(tool)), null, 2)}\n`;
}

/** Declarations with their comments and blank lines left out, so a reworded comment is no change. */
export function declarations(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line) && line.trim() !== '')
    .join('\n');
}

/** A package's contract: each declaration file, by its path in the package, with its comments left out. */
export function typesContract(name: string, files: { path: string; text: string }[]): string {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const sections = sorted.map((file) => `// ${file.path}\n${declarations(file.text)}`);
  return `// The published types of ${name}, written by scripts/write-contracts.ts. Do not edit.\n\n${sections.join('\n\n')}\n`;
}
