// Checks the sources behind the skills' platform references for changes (ADR-0037): the content
// skill's AI content rules, and the paid skill's Meta and LinkedIn setup notes and browser guides.
// For each references folder, fetches each URL in its policy-sources.json, hashes the page's main
// text, and compares the hash with the stored one. It sets each rules file's `as_of` to today, and
// the `verified_on` of each current entry whose sources were all read and unchanged. Run with `node scripts/policy-refresh.ts`;
// `--dry-run` changes nothing, and `--report <file>` writes what the model step must re-read. In
// GitHub Actions it also sets the output `needs_model`, true only when a source's main text changed,
// has no stored hash yet, or could not be fetched where it could last time. Entries still marked
// needs_verification or unfetchable, and entries resting on a page this run could not read, are listed
// in the report for a person: re-reading an unchanged page would give the model the same answer.
// The content skill's research references are not monitored page by page: each names the date by
// which it is next reviewed, and the report lists those whose date has passed.

import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const skills = join(import.meta.dirname, '../plugins/cmokit/skills');

/**
 * Each references folder the refresh keeps current: its sources file, the rules files resting on them,
 * and the research files a person reviews by the date each names.
 */
export const referenceSets: { references: string; rules: string[]; research?: string[] }[] = [
  {
    references: join(skills, 'content/references'),
    rules: ['ai-content-policies.md'],
    research: [
      'channels-and-analytics.md',
      'experiments-and-timing.md',
      'content-marketer-craft.md',
      'emotional-connection.md',
      'facilitation.md',
    ],
  },
  { references: join(skills, 'paid/references'), rules: ['meta.md', 'linkedin.md'] },
];

/** Below this many characters of main text, a page is taken to be metadata or a bot wall. */
const MIN_TEXT = 500;
const STRIPPED = [
  'script',
  'style',
  'noscript',
  'svg',
  'template',
  'nav',
  'header',
  'footer',
  'aside',
  'form',
];
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export interface Source {
  id: string;
  platform: string;
  url: string;
  source_type: string;
  content_hash: string | null;
  last_checked: string | null;
  fetch_status: 'ok' | 'unfetchable' | 'not_checked';
}

export interface Outcome {
  id: string;
  url: string;
  result: 'unchanged' | 'changed' | 'unfetchable';
  hash: string | null;
}

/** The page's main text: no scripts, navigation, headers or footers, and inside <main> or <article> when there is one. */
export function mainText(html: string): string {
  let page = html.replace(/<!--[\s\S]*?-->/g, ' ');
  for (const tag of STRIPPED)
    page = page.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, 'gi'), ' ');
  const main = page.match(/<main\b[\s\S]*<\/main>/i) ?? page.match(/<article\b[\s\S]*<\/article>/i);
  return (main ? main[0] : page)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, name: string) => {
      if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity;
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export const hashText = (text: string) => createHash('sha256').update(text).digest('hex');

/** Compares a fetched page's main text with the source's stored hash. A page too thin to read is unfetchable. */
export function compare(source: Source, text: string | null): Outcome {
  const base = { id: source.id, url: source.url };
  if (text === null || text.length < MIN_TEXT)
    return { ...base, result: 'unfetchable', hash: null };
  const hash = hashText(text);
  return { ...base, result: hash === source.content_hash ? 'unchanged' : 'changed', hash };
}

/** An entry's id: the text of its first line. */
const idOf = (entry: string): string => {
  const [line = ''] = entry.split('\n', 1);
  return line.trim();
};

/** The ids of entries in the policies file whose status says they still need a person or the model. */
export function pendingEntries(policies: string): string[] {
  return policies
    .split(/^### /m)
    .slice(1)
    .filter((entry) => /^- status: (needs_verification|unfetchable)\s*$/m.test(entry))
    .map(idOf);
}

export type EntryResult = 'unchanged' | 'changed' | 'unread';

/** Each entry's id, and the URLs on its source_url line. */
export function entrySources(policies: string): Map<string, string[]> {
  const entries = new Map<string, string[]>();
  for (const entry of policies.split(/^### /m).slice(1)) {
    const line = entry.match(/^- source_url: (.*)$/m)?.[1] ?? '';
    entries.set(idOf(entry), line.match(/https?:\/\/[^\s;]+/g) ?? []);
  }
  return entries;
}

/**
 * What this run found behind each entry: every source unchanged, some source changed, or some source
 * unread, because it could not be fetched, is not monitored, or the entry names no URL at all.
 */
export function entryResults(
  policies: string,
  sources: Source[],
  outcomes: Outcome[],
): Map<string, EntryResult> {
  const byUrl = new Map(outcomes.map((outcome, i) => [sources[i]?.url, outcome.result]));
  const results = new Map<string, EntryResult>();
  for (const [id, urls] of entrySources(policies)) {
    const found = urls.map((url) => byUrl.get(url) ?? 'unfetchable');
    if (found.length === 0 || found.includes('unfetchable')) results.set(id, 'unread');
    else results.set(id, found.includes('changed') ? 'changed' : 'unchanged');
  }
  return results;
}

/**
 * The rules file after a run: `as_of` is today, and each current entry whose sources were all read and
 * unchanged is verified today, since its source still says what it said when it was last read.
 */
export function stamp(policies: string, results: Map<string, EntryResult>, today: string): string {
  const [head = '', ...entries] = policies.split(/^(?=### )/m);
  const stamped = entries.map((entry) => {
    const id = idOf(entry.slice(4));
    const current = /^- status: current\s*$/m.test(entry);
    return current && results.get(id) === 'unchanged'
      ? entry.replace(/^- verified_on: .*$/m, `- verified_on: ${today}`)
      : entry;
  });
  return [head.replace(/^as_of: .*$/m, `as_of: ${today}`), ...stamped].join('');
}

/** Whether a source moved since the last run: its text changed, or it became unfetchable. */
export const needsModel = (sources: Source[], outcomes: Outcome[]) =>
  outcomes.some(
    (o, i) =>
      o.result === 'changed' ||
      (o.result === 'unfetchable' && sources[i]?.fetch_status !== 'unfetchable'),
  );

/** The record of each source after this run. An unfetchable page keeps its last good hash. */
export function updated(source: Source, outcome: Outcome, today: string): Source {
  return {
    ...source,
    content_hash: outcome.hash ?? source.content_hash,
    last_checked: today,
    fetch_status: outcome.result === 'unfetchable' ? 'unfetchable' : 'ok',
  };
}

/** A research file's review date, from its front matter, or null when it names none. */
export const refreshAfter = (text: string) =>
  text.match(/^refresh_after: (\d{4}-\d{2}-\d{2})\s*$/m)?.[1] ?? null;

/** The research files due for review: those whose review date has passed or that name none. */
export function dueForReview(files: { name: string; text: string }[], today: string): string[] {
  return files.flatMap(({ name, text }) => {
    const after = refreshAfter(text);
    if (after === null) return [`${name}: names no refresh_after`];
    return after < today ? [`${name}: review was due ${after}`] : [];
  });
}

export function report(
  outcomes: Outcome[],
  pending: string[],
  files = 'ai-content-policies.md',
  due?: string[],
): string {
  const list = (result: Outcome['result']) =>
    outcomes.filter((o) => o.result === result).map((o) => `* ${o.id}: ${o.url}`);
  const lines = [
    `# Policy refresh: what to re-read for ${files}`,
    '',
    '## Sources whose main text changed, or that have no stored hash yet',
    ...(list('changed').length ? list('changed') : ['* none']),
    '',
    '## Sources that could not be fetched (do not guess their content)',
    ...(list('unfetchable').length ? list('unfetchable') : ['* none']),
    '',
    '## Entries for a person to read in a browser',
    'Entries marked needs_verification or unfetchable, and entries resting on a page this run could',
    "not read. Read each source, and update the entry's evidence and verified_on, before merging.",
    ...(pending.length ? pending.map((id) => `* ${id}`) : ['* none']),
    ...(due === undefined
      ? []
      : [
          '',
          '## Research references due for review',
          'These are not monitored page by page. Redo each one from its own sources, by pull request.',
          ...(due.length ? due.map((line) => `* ${line}`) : ['* none']),
        ]),
  ];
  return `${lines.join('\n')}\n`;
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'cmokit-policy-refresh (+https://github.com/cmokit/cmokit)' },
      signal: AbortSignal.timeout(30_000),
    });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !/html|text/.test(type)) return null;
    return mainText(await response.text());
  } catch {
    return null;
  }
}

async function main(args: string[]): Promise<void> {
  const dryRun = args.includes('--dry-run');
  const reportAt = args.includes('--report') ? args[args.indexOf('--report') + 1] : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const texts: string[] = [];
  let model = false;
  for (const set of referenceSets) {
    const sourcesPath = join(set.references, 'policy-sources.json');
    const sources = JSON.parse(readFileSync(sourcesPath, 'utf8')) as Source[];
    const outcomes: Outcome[] = [];
    const records: Source[] = [];
    for (const source of sources) {
      const outcome = compare(source, await fetchText(source.url));
      outcomes.push(outcome);
      records.push(updated(source, outcome, today));
    }
    const rules = set.rules.map((file) => ({
      path: join(set.references, file),
      text: readFileSync(join(set.references, file), 'utf8'),
    }));
    const pending = rules.flatMap(({ text }) => {
      const unread = [...entryResults(text, sources, outcomes)]
        .filter(([, r]) => r === 'unread')
        .map(([id]) => id);
      return [...pendingEntries(text), ...unread];
    });
    const due = set.research?.map((name) => ({
      name,
      text: readFileSync(join(set.references, name), 'utf8'),
    }));
    texts.push(
      report(
        outcomes,
        [...new Set(pending)],
        set.rules.join(', '),
        due && dueForReview(due, today),
      ),
    );
    model ||= needsModel(sources, outcomes);
    if (dryRun) continue;
    writeFileSync(sourcesPath, `${JSON.stringify(records, null, 2)}\n`);
    for (const { path, text } of rules)
      writeFileSync(path, stamp(text, entryResults(text, sources, outcomes), today));
  }
  const text = texts.join('\n');
  console.log(text);
  console.log(model ? 'The model step is needed.' : 'Nothing changed: no model step.');
  if (dryRun) return;
  if (reportAt) writeFileSync(reportAt, text);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `needs_model=${model}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
