// Checks the mechanical rules of ADR-0001 over the vision, the requirements and the decision records.
// Run with `npm run check:decisions`. Exits non-zero, listing every violation, if any rule is broken.

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { statusProblems, type Corpus } from './decision-status.ts';

const DECISIONS = 'docs/decisions';
const REQUIREMENTS = 'docs/product/requirements.md';
const VISION = 'docs/product/vision.md';

const REQUIREMENT_ID = /\b[A-Z]{2,5}-\d{2}\b/g;
const RECORD_REF = /\bADR-\d{4}\b/g;
const RECORD_FILE = /^(\d{4})-[a-z0-9-]+\.md$/;
const KINDS = ['requirement-driven', 'substrate'];
const STATUSES = ['draft', 'proposed', 'accepted', 'rejected', 'deprecated'];
const MANDATORY_SECTIONS = ['Considered Options', 'Pros and Cons of the Options', 'Revisit when'];

const unique = (values: Iterable<string>) => [...new Set(values)];

const capitalized = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Record {
  file: string;
  number: string;
  title: string;
  status: string;
}

/** The documents ADR-0001's rules read: the requirements, the vision, each record by file name, and the index. */
export interface Documents {
  requirements: string;
  vision: string;
  records: Map<string, string>;
  index: string;
}

/** Every way the documents break ADR-0001's mechanical rules, and how many records and requirements they hold. */
export function decisionProblems(corpus: Documents): {
  problems: string[];
  records: number;
  requirements: number;
} {
  const errors: string[] = [];
  const fail = (where: string, message: string) => errors.push(`${where}: ${message}`);
  const { requirements, vision, index } = corpus;

  // Requirements: every id defined once; no decision record cited.
  const defined = [...requirements.matchAll(/^\| \*\*([A-Z]{2,5}-\d{2})\*\* \|/gm)].map(
    ([, id = '']) => id,
  );
  const liveIds = new Set(defined);
  for (const id of unique(defined.filter((id, i) => defined.indexOf(id) !== i))) {
    fail('requirements.md', `${id} is defined more than once`);
  }
  for (const ref of unique(requirements.match(RECORD_REF) ?? [])) {
    fail('requirements.md', `cites ${ref}; requirements cite no decision record`);
  }

  // Vision: cites nothing.
  for (const ref of unique([
    ...(vision.match(RECORD_REF) ?? []),
    ...(vision.match(REQUIREMENT_ID) ?? []),
  ])) {
    fail('vision.md', `cites ${ref}; the vision cites nothing`);
  }

  // Records.
  const files = [...corpus.records.keys()].filter((f) => RECORD_FILE.test(f)).sort();
  const numbers = new Set(files.map((f) => f.slice(0, 4)));
  const records: Record[] = [];

  files.forEach((file, position) => {
    const number = file.slice(0, 4);
    const text = corpus.records.get(file) ?? '';

    const expected = String(position + 1).padStart(4, '0');
    if (number !== expected)
      fail(file, `numbered ${number}; records are numbered sequentially, expected ${expected}`);

    const front = text.match(/^---\n([\s\S]*?)\n---\n/);
    if (!front) {
      fail(file, 'has no front matter');
      return;
    }
    const [, frontText = ''] = front;
    const field = (name: string) =>
      frontText.match(new RegExp(`^${name}:\\s*"?([^"\\n]*)"?\\s*$`, 'm'))?.[1];

    const status = field('status') ?? '';
    const superseded = status.match(/^superseded by ADR-(\d{4})$/);
    if (superseded) {
      const [, by = ''] = superseded;
      if (!numbers.has(by)) fail(file, `is superseded by ADR-${by}, which does not exist`);
    } else if (!STATUSES.includes(status)) {
      fail(
        file,
        `has status "${status}"; expected one of ${STATUSES.join(', ')}, or "superseded by ADR-NNNN"`,
      );
    }

    const kind = field('kind') ?? '';
    if (!KINDS.includes(kind)) fail(file, `has kind "${kind}"; expected ${KINDS.join(' or ')}`);

    const heading = text.match(/^# ADR-(\d{4}): (.+)$/m);
    if (!heading) {
      fail(file, 'has no "# ADR-NNNN: title" heading');
      return;
    }
    if (heading[1] !== number) fail(file, `is headed ADR-${heading[1]} but numbered ${number}`);

    for (const section of MANDATORY_SECTIONS) {
      if (!new RegExp(`^## ${section}\\s*$`, 'm').test(text))
        fail(file, `has no "## ${section}" section`);
    }

    const body = text.slice(front[0].length);
    const cited = unique(body.match(REQUIREMENT_ID) ?? []);
    if (kind === 'requirement-driven') {
      if (cited.length === 0) fail(file, 'is requirement-driven but cites no requirement id');
      for (const id of cited)
        if (!liveIds.has(id)) fail(file, `cites ${id}, which is not a live requirement`);
    }
    if (kind === 'substrate') {
      for (const id of cited)
        fail(file, `is substrate but cites ${id}; a substrate record cites no requirement`);
    }

    for (const ref of unique(body.match(RECORD_REF) ?? [])) {
      if (!numbers.has(ref.slice(4))) fail(file, `refers to ${ref}, which does not exist`);
    }

    const [, , title = ''] = heading;
    records.push({ file, number, title: title.trim(), status });
  });

  // Index: one row per record, linking its file, with its title and status.
  const rows = [...index.matchAll(/^\| \[(\d{4})\]\(([^)]+)\) \| (.+?) \| (.+?) \|$/gm)].map(
    ([, number, link, title = '', status = '']) => ({
      number,
      link,
      title: title.trim(),
      status: status.trim(),
    }),
  );

  for (const record of records) {
    const row = rows.find((r) => r.number === record.number);
    if (!row) {
      fail('README.md', `has no row for ${record.file}`);
      continue;
    }
    if (row.link !== record.file)
      fail('README.md', `row ${row.number} links ${row.link}, not ${record.file}`);
    if (row.title !== record.title)
      fail(
        'README.md',
        `row ${row.number} reads "${row.title}"; the record is titled "${record.title}"`,
      );
    if (row.status !== capitalized(record.status)) {
      fail(
        'README.md',
        `row ${row.number} has status "${row.status}"; the record has "${record.status}"`,
      );
    }
  }
  for (const row of rows) {
    if (!records.some((r) => r.number === row.number))
      fail('README.md', `row ${row.number} has no record file`);
  }

  return { problems: errors, records: records.length, requirements: liveIds.size };
}

/** What the check reads: files by their path from the root, and git, at the base a change goes into. */
export interface Repository {
  read(path: string): string;
  list(dir: string): string[];
  /** The base a pull request goes into, as git names it, and git run in the repository; none off a pull request. */
  base?: { name: string; git: (...args: string[]) => string };
}

/** Every problem in the decision records, the status rules against the base included when there is one. */
export function checkDecisions(repository: Repository): {
  problems: string[];
  records: number;
  requirements: number;
} {
  const read = (path: string) => repository.read(path);
  const files = repository.list(DECISIONS).filter((f) => RECORD_FILE.test(f));
  const index = read(`${DECISIONS}/README.md`);
  const records = new Map(files.map((f) => [f, read(`${DECISIONS}/${f}`)]));
  const found = decisionProblems({
    requirements: read(REQUIREMENTS),
    vision: read(VISION),
    records,
    index,
  });
  // Statuses (ADR-0001): compared with the branch a change goes into, named by PR_BASE (CI sets it
  // on a pull request). A new record starts proposed; an existing record's status changes only in a pull
  // request that changes nothing but statuses.
  const base = repository.base;
  if (!base) return found;
  const { name, git } = base;
  const baseFiles = git('ls-tree', '--name-only', `${name}:${DECISIONS}`)
    .split('\n')
    .filter((f) => RECORD_FILE.test(f));
  const before: Corpus = {
    records: new Map(baseFiles.map((f) => [f, git('show', `${name}:${DECISIONS}/${f}`)])),
    index: git('show', `${name}:${DECISIONS}/README.md`),
  };
  const changed = git('diff', '--name-only', name).split('\n').filter(Boolean);
  return {
    ...found,
    problems: [...found.problems, ...statusProblems(before, { records, index }, changed)],
  };
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const name = process.env.PR_BASE;
  const { problems, records, requirements } = checkDecisions({
    read: (path) => readFileSync(join(root, path), 'utf8'),
    list: (dir) => readdirSync(join(root, dir)),
    ...(name
      ? {
          base: {
            name,
            git: (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }),
          },
        }
      : {}),
  });
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    console.error(
      `\n${problems.length} problem${problems.length === 1 ? '' : 's'} in the decision records.`,
    );
    process.exit(1);
  }
  console.log(`${records} decision records and ${requirements} requirements check out.`);
}
