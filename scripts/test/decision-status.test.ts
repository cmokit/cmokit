import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statusOf, statusProblems, type Corpus } from '../decision-status.ts';

const record = (status: string, body = 'The decision.') =>
  `---\nstatus: "${status}"\nkind: "substrate"\n---\n\n# ADR-0001: A\n\n${body}\n`;
const index = (...rows: [string, string][]) =>
  `# Decision records\n\n| Record | Decision | Status |\n|---|---|---|\n${rows.map(([file, status]) => `| [${file.slice(0, 4)}](${file}) | A | ${status} |`).join('\n')}\n`;
const corpus = (records: [string, string][]): Corpus => ({
  records: new Map(records),
  index: index(
    ...records.map(
      ([file, text]) =>
        [file, (statusOf(text) ?? '').replace(/^./, (c) => c.toUpperCase())] as [string, string],
    ),
  ),
});

const A = '0001-a.md';
const B = '0002-b.md';

test("a record's status is read from its front matter", () => {
  assert.equal(statusOf(record('proposed')), 'proposed');
  assert.equal(statusOf(record('superseded by ADR-0002')), 'superseded by ADR-0002');
  assert.equal(statusOf('# no front matter'), undefined);
});

test('a new record starts proposed, and any other status is refused', () => {
  const base = corpus([[A, record('proposed')]]);
  assert.deepEqual(
    statusProblems(
      base,
      corpus([
        [A, record('proposed')],
        [B, record('proposed')],
      ]),
      ['docs/decisions/0002-b.md', 'docs/decisions/README.md'],
    ),
    [],
  );
  for (const status of ['accepted', 'draft']) {
    const [problem] = statusProblems(
      base,
      corpus([
        [A, record('proposed')],
        [B, record(status)],
      ]),
      ['docs/decisions/0002-b.md'],
    );
    assert.match(problem!, new RegExp(`^${B}: a new record starts "proposed", not "${status}"$`));
  }
});

test("a change that edits a record's words, not its status, passes", () => {
  const base = corpus([[A, record('proposed')]]);
  assert.deepEqual(
    statusProblems(base, corpus([[A, record('proposed', 'The decision, corrected.')]]), [
      'docs/decisions/0001-a.md',
      'packages/x.ts',
    ]),
    [],
  );
});

test('a status changes in a pull request that changes nothing else, and fails beside any other change', () => {
  const base = corpus([
    [A, record('proposed')],
    [B, record('proposed')],
  ]);
  const accepted = corpus([
    [A, record('accepted')],
    [B, record('proposed')],
  ]);
  const statusOnly = ['docs/decisions/0001-a.md', 'docs/decisions/README.md'];
  assert.deepEqual(statusProblems(base, accepted, statusOnly), []);

  // Beside code, beside another record's words, or beside a new record.
  const besides: [Corpus, string[], string][] = [
    [accepted, [...statusOnly, 'packages/x.ts'], 'packages/x.ts'],
    [
      corpus([
        [A, record('accepted')],
        [B, record('proposed', 'Reworded.')],
      ]),
      [...statusOnly, 'docs/decisions/0002-b.md'],
      'docs/decisions/0002-b.md',
    ],
    [
      corpus([
        [A, record('accepted')],
        [B, record('proposed')],
        ['0003-c.md', record('proposed')],
      ]),
      [...statusOnly, 'docs/decisions/0003-c.md'],
      'docs/decisions/0003-c.md',
    ],
  ];
  for (const [head, changed, named] of besides) {
    const problems = statusProblems(base, head, changed);
    assert.equal(problems.length, 1);
    assert.match(
      problems[0]!,
      new RegExp(
        `^${A}: "proposed" to "accepted": a record's status changes only in a pull request that changes nothing but statuses`,
      ),
    );
    assert.ok(problems[0]!.includes(named), `names ${named}`);
  }

  // Beside the record's own words changing.
  const both = statusProblems(
    base,
    corpus([
      [A, record('accepted', 'Reworded.')],
      [B, record('proposed')],
    ]),
    statusOnly,
  );
  assert.ok(both[0]!.includes('docs/decisions/0001-a.md'));
});

test('the index may change only in its status column beside a status change', () => {
  const base = corpus([[A, record('proposed')]]);
  const head = corpus([[A, record('accepted')]]);
  assert.deepEqual(
    statusProblems(base, head, ['docs/decisions/0001-a.md', 'docs/decisions/README.md']),
    [],
  );
  const reworded = {
    ...head,
    index: head.index.replace('# Decision records', '# Decision records, reworded'),
  };
  assert.match(
    statusProblems(base, reworded, ['docs/decisions/0001-a.md', 'docs/decisions/README.md'])[0]!,
    /README\.md beyond its status column/,
  );
});

test('every status change is named, whatever it moves to', () => {
  const base = corpus([
    [A, record('proposed')],
    [B, record('accepted')],
  ]);
  const head = corpus([
    [A, record('superseded by ADR-0002')],
    [B, record('proposed')],
  ]);
  const problems = statusProblems(base, head, [
    'docs/decisions/0001-a.md',
    'docs/decisions/0002-b.md',
    'docs/decisions/README.md',
    'CLAUDE.md',
  ]);
  assert.deepEqual(
    problems.map((p) => p.split(': a record')[0]),
    [`${A}: "proposed" to "superseded by ADR-0002"`, `${B}: "accepted" to "proposed"`],
  );
});
