// The mechanical rules of ADR-0001 (scripts/check-decisions.ts), run over a corpus built here: a
// sound one passes, and each way of breaking a rule is reported once, in the words the rule uses.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkDecisions, decisionProblems, type Documents } from '../check-decisions.ts';

type Spec = {
  number: number;
  status?: string;
  kind?: string;
  cites?: string[];
  title?: string;
  sections?: string[];
};

const SECTIONS = ['Considered Options', 'Pros and Cons of the Options', 'Revisit when'];
const pad = (n: number) => String(n).padStart(4, '0');
const fileOf = (n: number) => `${pad(n)}-record-${n}.md`;
const capitalized = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A record's text from its spec: front matter, heading, sections, and the ids it cites. */
const recordText = (spec: Spec) =>
  [
    '---',
    `status: "${spec.status ?? 'proposed'}"`,
    `kind: "${spec.kind ?? 'requirement-driven'}"`,
    '---',
    '',
    `# ADR-${pad(spec.number)}: ${spec.title ?? `Record ${spec.number}`}`,
    '',
    `It serves ${(spec.cites ?? ['SRV-01']).join(' and ')}.`,
    ...(spec.sections ?? SECTIONS).map((section) => `\n## ${section}\n\nText.`),
    '',
  ].join('\n');

/** A sound corpus of `count` records, with an index row for each, and three live requirements. */
function corpus(count: number): Documents & { specs: Spec[] } {
  const specs = Array.from({ length: count }, (_, i) => ({ number: i + 1 }));
  return {
    specs,
    requirements: ['SRV-01', 'SRV-02', 'SRV-03']
      .map((id) => `| **${id}** | A requirement. | Must | Proposed |`)
      .join('\n'),
    vision: '# Vision\n\nWhat CMOKit is for.\n',
    records: new Map(specs.map((spec) => [fileOf(spec.number), recordText(spec)])),
    index: indexOf(specs),
  };
}

const indexOf = (specs: Spec[]) =>
  specs
    .map(
      (spec) =>
        `| [${pad(spec.number)}](${fileOf(spec.number)}) | ${spec.title ?? `Record ${spec.number}`} | ${capitalized(spec.status ?? 'proposed')} |`,
    )
    .join('\n');

/** The corpus with one record replaced by `spec`, its index row kept in step unless told not to. */
function withRecord(count: number, spec: Spec, keepIndex = true): Documents {
  const base = corpus(count);
  const specs = base.specs.map((s) => (s.number === spec.number ? spec : s));
  base.records.set(fileOf(spec.number), recordText(spec));
  return { ...base, index: keepIndex ? indexOf(specs) : base.index };
}

test('a sound corpus passes, and counts its records and live requirements', () => {
  for (const count of [1, 3, 12]) {
    assert.deepEqual(decisionProblems(corpus(count)), {
      problems: [],
      records: count,
      requirements: 3,
    });
  }
});

test('a requirement defined twice, or citing a record, is reported', () => {
  const docs = corpus(2);
  const found = decisionProblems({
    ...docs,
    requirements: `${docs.requirements}\n| **SRV-02** | Again, see ADR-0001. | Must | Proposed |`,
  }).problems;
  assert.deepEqual(found, [
    'requirements.md: SRV-02 is defined more than once',
    'requirements.md: cites ADR-0001; requirements cite no decision record',
  ]);
});

test('the vision cites nothing, neither a record nor a requirement', () => {
  const found = decisionProblems({
    ...corpus(1),
    vision: 'As ADR-0001 says, for SRV-01.',
  }).problems;
  assert.deepEqual(found, [
    'vision.md: cites ADR-0001; the vision cites nothing',
    'vision.md: cites SRV-01; the vision cites nothing',
  ]);
});

test('each broken rule of a record is reported against its file', () => {
  const count = 4;
  const n = 3;
  const file = fileOf(n);
  const cases: [Spec, string][] = [
    [{ number: n, status: 'done' }, `has status "done"`],
    [
      { number: n, status: 'superseded by ADR-0099' },
      'is superseded by ADR-0099, which does not exist',
    ],
    [{ number: n, kind: 'other' }, 'has kind "other"; expected requirement-driven or substrate'],
    [{ number: n, sections: SECTIONS.slice(1) }, 'has no "## Considered Options" section'],
    [{ number: n, cites: ['ABC-01'] }, 'cites ABC-01, which is not a live requirement'],
    [{ number: n, kind: 'substrate', cites: ['SRV-01'] }, 'is substrate but cites SRV-01'],
    [{ number: n, cites: ['SRV-01', 'ADR-0099'] }, 'refers to ADR-0099, which does not exist'],
  ];
  for (const [spec, expected] of cases) {
    const found = decisionProblems(withRecord(count, spec)).problems;
    assert.equal(found.length, 1, `${expected}: ${found.join(' | ')}`);
    assert.ok(found[0]?.startsWith(`${file}: ${expected}`), found[0]);
  }
  const noIds = decisionProblems(withRecord(count, { number: n, cites: [] })).problems.filter((p) =>
    p.includes('cites no requirement id'),
  );
  assert.deepEqual(noIds, [`${file}: is requirement-driven but cites no requirement id`]);
});

test('records are numbered in order, headed with their number, and have front matter', () => {
  const docs = corpus(3);
  docs.records.delete(fileOf(2));
  const gap = decisionProblems({ ...docs, index: indexOf([{ number: 1 }, { number: 3 }]) });
  assert.ok(
    gap.problems.includes(
      `${fileOf(3)}: numbered 0003; records are numbered sequentially, expected 0002`,
    ),
  );
  const headed = corpus(2);
  headed.records.set(
    fileOf(2),
    (headed.records.get(fileOf(2)) ?? '').replace('# ADR-0002', '# ADR-0001'),
  );
  assert.deepEqual(decisionProblems(headed).problems, [
    `${fileOf(2)}: is headed ADR-0001 but numbered 0002`,
  ]);
  const bare = corpus(2);
  bare.records.set(fileOf(2), '# ADR-0002: Record 2\n');
  assert.ok(decisionProblems(bare).problems.includes(`${fileOf(2)}: has no front matter`));
  const untitled = corpus(2);
  untitled.records.set(
    fileOf(2),
    (untitled.records.get(fileOf(2)) ?? '').replace(/^# .*$/m, 'No heading'),
  );
  assert.ok(
    decisionProblems(untitled).problems.includes(
      `${fileOf(2)}: has no "# ADR-NNNN: title" heading`,
    ),
  );
});

test("the index has one row per record, with the record's file, title and status", () => {
  const count = 3;
  const docs = corpus(count);
  const rows = docs.index.split('\n');
  const check = (index: string) => decisionProblems({ ...docs, index }).problems;
  assert.deepEqual(check(rows.slice(1).join('\n')), [`README.md: has no row for ${fileOf(1)}`]);
  assert.deepEqual(check([...rows, `| [0009](${fileOf(9)}) | Gone | Proposed |`].join('\n')), [
    'README.md: row 0009 has no record file',
  ]);
  assert.deepEqual(check(docs.index.replace(`(${fileOf(2)})`, '(elsewhere.md)')), [
    `README.md: row 0002 links elsewhere.md, not ${fileOf(2)}`,
  ]);
  assert.deepEqual(check(docs.index.replace('| Record 2 |', '| Another |')), [
    'README.md: row 0002 reads "Another"; the record is titled "Record 2"',
  ]);
  assert.deepEqual(
    decisionProblems(withRecord(count, { number: 2, status: 'accepted' }, false)).problems,
    ['README.md: row 0002 has status "Proposed"; the record has "accepted"'],
  );
});

test('the check reads the repository, and holds a change to the status rules against its base', () => {
  const docs = corpus(2);
  const files = new Map<string, string>([
    ['docs/product/requirements.md', docs.requirements],
    ['docs/product/vision.md', docs.vision],
    ['docs/decisions/README.md', docs.index],
    ...[...docs.records].map(([file, text]): [string, string] => [`docs/decisions/${file}`, text]),
  ]);
  const read = (path: string) => files.get(path) ?? '';
  const list = () => [...docs.records.keys(), 'README.md', 'adr-template.md'];
  assert.deepEqual(checkDecisions({ read, list }), { problems: [], records: 2, requirements: 3 });

  // On the base, record 0002 was proposed; this change accepts it beside other work.
  const accepted = recordText({ number: 2, status: 'accepted' });
  files.set(`docs/decisions/${fileOf(2)}`, accepted);
  files.set(
    'docs/decisions/README.md',
    indexOf([{ number: 1 }, { number: 2, status: 'accepted' }]),
  );
  const git = (...args: string[]) => {
    if (args[0] === 'ls-tree') return [...docs.records.keys()].join('\n');
    if (args[0] === 'diff')
      return `docs/decisions/${fileOf(2)}\ndocs/decisions/README.md\nscripts/x.ts\n`;
    const [, path = ''] = args[1]?.split(':') ?? [];
    return path.endsWith('README.md')
      ? docs.index
      : (docs.records.get(path.split('/').at(-1) ?? '') ?? '');
  };
  const { problems } = checkDecisions({ read, list, base: { name: 'main', git } });
  assert.ok(problems.length > 0, 'a status change beside other work is refused');
  assert.ok(
    problems.every((p) => p.includes(fileOf(2)) || p.includes('status')),
    problems.join(' | '),
  );
});

test("this repository's records check out, run as the program CI runs", () => {
  const root = join(import.meta.dirname, '..', '..');
  const records = readdirSync(join(root, 'docs', 'decisions')).filter((f) =>
    /^\d{4}-.*\.md$/.test(f),
  );
  const env = { ...process.env, PR_BASE: '' };
  const run = spawnSync(process.execPath, ['scripts/check-decisions.ts'], {
    cwd: root,
    encoding: 'utf8',
    env,
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(
    run.stdout,
    new RegExp(`^${records.length} decision records and \\d+ requirements check out\\.`),
  );
});
