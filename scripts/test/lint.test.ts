import assert from 'node:assert/strict';
import { test } from 'node:test';
import { areaOf, count, judge, lowered, problems, sorted } from '../lint.ts';

test("a file's area is its package, the cards, or its top folder", () => {
  assert.equal(areaOf('packages/content/apps/ui/call.ts'), 'cards');
  assert.equal(areaOf('packages/content/src/customer.ts'), 'content');
  assert.equal(areaOf('packages/cli/test/cli.test.ts'), 'cli');
  assert.equal(areaOf('scripts/lint.ts'), 'scripts');
  assert.equal(areaOf('e2e/flow.ts'), 'e2e');
  assert.equal(areaOf('playwright.config.ts'), 'root');
});

test('findings are counted per area and rule, and one with no rule names what could not be read', () => {
  const counts = count([
    { code: 'eslint(no-shadow)', filename: 'scripts/a.ts', message: 'x' },
    { code: 'eslint(no-shadow)', filename: 'scripts/b.ts', message: 'x' },
    { code: 'eslint(no-shadow)', filename: 'packages/cli/src/a.ts', message: 'x' },
    { code: null, filename: 'scripts/c.ts', message: 'Invalid character' },
  ]);
  assert.deepEqual(counts, {
    scripts: { 'eslint(no-shadow)': 2, 'unreadable: Invalid character': 1 },
    cli: { 'eslint(no-shadow)': 1 },
  });
});

test('a finding over its budget fails, a budget above the findings asks to be lowered, and an exact one holds', () => {
  const budget = { cli: { a: 2, b: 3 } };
  assert.deepEqual(problems({ cli: { a: 2, b: 3 } }, budget), []);
  assert.deepEqual(problems({ cli: { a: 3, b: 3 }, edge: { c: 1 } }, budget), [
    'cli: a has 3 findings, over its budget of 2. Fix the new ones.',
    'edge: c has 1 findings, over its budget of 0. Fix the new ones.',
  ]);
  assert.deepEqual(problems({ cli: { a: 2 } }, budget), [
    'cli: b is down to 0 from 3: run `npm run lint:update` and commit scripts/lint-budget.json.',
  ]);
});

test('lowering never raises a budget, and drops a rule with nothing left', () => {
  assert.deepEqual(
    lowered({ cli: { a: 1, b: 9, c: 4 } }, { cli: { a: 2, b: 3 }, edge: { d: 1 } }),
    { cli: { a: 1, b: 3 } },
  );
});

test('a budget is written sorted by area and rule', () => {
  assert.equal(
    JSON.stringify(sorted({ z: { b: 1, a: 2 }, a: { c: 1 } })),
    '{"a":{"c":1},"z":{"a":2,"b":1}}',
  );
});

test('a run is judged against the budget, and an update lowers the budget before judging', () => {
  const output = JSON.stringify({
    diagnostics: [
      { code: 'a', filename: 'packages/cli/src/x.ts', message: '' },
      { code: 'a', filename: 'packages/cli/src/y.ts', message: '' },
    ],
  });
  assert.deepEqual(judge(output, { cli: { a: 2 } }, false), {
    budget: { cli: { a: 2 } },
    problems: [],
    total: 2,
  });
  assert.equal(judge(output, { cli: { a: 3 } }, false).problems.length, 1);
  assert.deepEqual(judge(output, { cli: { a: 3, b: 1 } }, true), {
    budget: { cli: { a: 2 } },
    problems: [],
    total: 2,
  });
});
