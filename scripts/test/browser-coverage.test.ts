// The card components' coverage in the browser flows (ADR-0057): a bundle's coverage, as Chromium
// reports it, maps back through its inline source map to the component's .tsx, and the run is held to a
// floor that only rises. The bundle here is made by hand: its source map maps each line to the same line
// of a component, so which lines ran follows from which functions the coverage says ran.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BROWSER_LCOV,
  flowEntry,
  flowSource,
  NODE_DIR,
  takeCoverage,
  writeCoverage,
} from '../../e2e/coverage.ts';
import { test as flow } from '../../e2e/fixtures.ts';
import { browserVerdict, FLOOR_FILE } from '../browser-coverage.ts';
import { parseLcov } from '../coverage.ts';

test("a bundle's or a Node script's source counts when it is a card's or one of the flows' own", () => {
  assert.equal(flowSource('../../apps/ui/button.tsx'), 'packages/content/apps/ui/button.tsx');
  assert.equal(
    flowSource('..\\..\\apps\\portal\\client.tsx'),
    'packages/content/apps/portal/client.tsx',
  );
  assert.equal(flowSource('../../apps/ui/brand.ts'), 'packages/content/apps/ui/brand.ts');
  assert.equal(flowSource('e2e/host/host.ts'), 'e2e/host/host.ts');
  assert.equal(flowSource('/home/runner/work/cmokit/cmokit/e2e/stack.ts'), 'e2e/stack.ts');
  assert.equal(flowSource('../../../../node_modules/react/cjs/react.production.js'), undefined);
  assert.equal(flowSource('../../src/tools.ts'), undefined);
  assert.equal(flowSource('../../apps/waitlist/waitlist.css'), undefined);
  // A page's script counts only with a source map; a Node script only when it is the repository's.
  assert.equal(flowEntry({ url: 'http://localhost:4310/host', source: 'x()' }), false);
  assert.equal(flowEntry({ url: 'http://localhost:4310/host' }), false);
  assert.equal(flowEntry({ url: 'file:///repo/e2e/stack.ts' }), true);
  assert.equal(flowEntry({ url: 'file:///repo/node_modules/react/index.js' }), false);
  assert.equal(flowEntry({ url: 'node:internal/fs' }), false);
});

// One of the flows' own scripts, as Node runs it, with a function it never calls.
const HELPER = [
  'export const used = (n: number): number => n + 1;',
  'export function unused(n: number): number {',
  '  return n - 1;',
  '}',
  'used(1);',
];

// A component of three lines, the second a function the page never called.
const COMPONENT = [
  'export function Shown() { return 1; }',
  'export function Hidden() { return 2; }',
  'Shown();',
];
const SOURCE = 'apps/ui/probe.tsx';

/** The component's bundle, as the card's build would serve it, with its inline source map. */
function bundle(): string {
  const code = COMPONENT.map((line) => line.replace('export ', '')).join('\n');
  const map = {
    version: 3,
    sources: [`../../${SOURCE}`],
    sourcesContent: [COMPONENT.join('\n')],
    names: [],
    mappings: ['AAAA', ...COMPONENT.slice(1).map(() => 'AACA')].join(';'),
  };
  return `${code}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
}

/** Chromium's coverage of the bundle: the script ran, and the function on line 2 never did; and of the
 * host page's own script, which has no source map and is no card's. */
function coverage(source: string) {
  const hidden = source.indexOf('function Hidden');
  const host = 'document.title = "host";';
  return [
    {
      url: 'http://localhost:4310/host.js',
      scriptId: '2',
      source: host,
      functions: [
        {
          functionName: '',
          isBlockCoverage: true,
          ranges: [{ startOffset: 0, endOffset: host.length, count: 1 }],
        },
      ],
    },
    {
      url: 'http://localhost:4310/card.js',
      scriptId: '1',
      source,
      functions: [
        {
          functionName: '',
          isBlockCoverage: true,
          ranges: [{ startOffset: 0, endOffset: source.length, count: 1 }],
        },
        {
          functionName: 'Hidden',
          isBlockCoverage: true,
          ranges: [{ startOffset: hidden, endOffset: source.indexOf('\n', hidden), count: 0 }],
        },
      ],
    },
  ];
}

test("a covering run's page coverage is written as the component's lines, and checked against the floor", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'browser-coverage-'));
  const was = process.cwd();
  const env = process.env.CMOKIT_COVERAGE;
  try {
    process.chdir(dir);
    process.env.CMOKIT_COVERAGE = '1';
    // The fixture takes the page's coverage around the test, and adds it to the run's.
    const source = bundle();
    const calls: string[] = [];
    const page = {
      coverage: {
        startJSCoverage: async () => void calls.push('start'),
        stopJSCoverage: async () => (calls.push('stop'), coverage(source)),
      },
    };
    await takeCoverage({ page }, async () => void calls.push('test'));
    assert.deepEqual(calls, ['start', 'test', 'stop']);
    // One of the flows' own Node scripts runs, as the stack does, and writes its coverage as it exits.
    mkdirSync(join(dir, 'e2e'));
    writeFileSync(join(dir, 'e2e/helper.ts'), HELPER.join('\n'));
    const node = spawnSync(process.execPath, ['e2e/helper.ts'], {
      cwd: dir,
      env: { ...process.env, NODE_V8_COVERAGE: NODE_DIR },
    });
    assert.equal(node.status, 0, String(node.stderr));
    assert.equal(await writeCoverage(), true);
    assert.equal(existsSync(join(dir, NODE_DIR)), false, 'what the processes wrote is cleared');

    const files = parseLcov(readFileSync(BROWSER_LCOV, 'utf8'), dir);
    const card = `packages/content/${SOURCE}`;
    assert.deepEqual(files.map((f) => f.path).toSorted(), ['e2e/helper.ts', card]);
    const helper = files.find((f) => f.path === 'e2e/helper.ts')!.hits;
    const unused = HELPER.findIndex((line) => line.includes('n - 1')) + 1;
    assert.equal(helper.get(unused), 0);
    assert.ok((helper.get(1) ?? 0) > 0);
    const hits = files.find((f) => f.path === card)!.hits;
    const hiddenLine = COMPONENT.findIndex((line) => line.includes('Hidden')) + 1;
    assert.equal(hits.get(hiddenLine), 0);
    for (const [line, count] of hits) if (line !== hiddenLine) assert.ok(count > 0, `line ${line}`);

    const run = (floor?: ReturnType<typeof browserVerdict>['floor'], updating = false) =>
      browserVerdict({
        lcov: readFileSync(BROWSER_LCOV, 'utf8'),
        root: dir,
        source: new Map([
          [card, 'card components'],
          ['packages/content/apps/ui/unshown.tsx', 'card components'],
        ]),
        floor,
        updating,
      });
    const first = run();
    assert.deepEqual(first.found, [
      `${FLOOR_FILE} is missing: run \`npm run flows:coverage -- --update\` and commit ${FLOOR_FILE}.`,
    ]);
    const set = run(undefined, true).floor!;
    assert.deepEqual(set.untested, ['packages/content/apps/ui/unshown.tsx']);
    assert.deepEqual(run(set).found, []);
    assert.deepEqual(run({ ...set, untested: [] }).found, [
      'packages/content/apps/ui/unshown.tsx is loaded by no test. Show it in a recorded flow.',
    ]);
    assert.match(first.report, /The floor this run sets:/);
    // The report names the line the flows never ran, and only in a measured file.
    assert.ok(
      first.report.includes(`Lines no flow ran:\n  ${card}: ${hiddenLine}\n`),
      first.report,
    );

    // Run as the program, from a root holding the component: no floor fails, --update sets one, and
    // the run then holds it.
    mkdirSync(join(dir, 'packages/content/apps/ui'), { recursive: true });
    mkdirSync(join(dir, 'scripts'));
    writeFileSync(join(dir, card), COMPONENT.join('\n'));
    const script = join(import.meta.dirname, '..', 'browser-coverage.ts');
    const program = (...args: string[]) =>
      spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
    assert.match(program().stderr, new RegExp(`${FLOOR_FILE} is missing`));
    const updated = program('--update');
    assert.equal(updated.status, 0, updated.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, FLOOR_FILE), 'utf8')).untested, []);
    const held = program();
    assert.equal(held.status, 0, held.stderr);
    assert.match(
      held.stdout,
      /^coverage by area \(0 source files loaded by no test\):\ncard components/,
    );
    rmSync(join(dir, BROWSER_LCOV));
    assert.match(program().stderr, /^No coverage at coverage\/browser\/lcov\.info/);
  } finally {
    process.chdir(was);
    if (env === undefined) delete process.env.CMOKIT_COVERAGE;
    else process.env.CMOKIT_COVERAGE = env;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the flows' test is Playwright's, with the coverage fixture added", () => {
  assert.equal(typeof flow.extend, 'function');
  assert.equal(typeof flow.step, 'function');
});

test('a run that is not covering takes and writes nothing', async () => {
  const env = process.env.CMOKIT_COVERAGE;
  delete process.env.CMOKIT_COVERAGE;
  try {
    let ran = false;
    const page = {
      coverage: {
        startJSCoverage: () => Promise.reject(new Error('no coverage is taken')),
        stopJSCoverage: () => Promise.reject(new Error('no coverage is taken')),
      },
    };
    await takeCoverage({ page }, async () => void (ran = true));
    assert.ok(ran);
    assert.equal(await writeCoverage(join(tmpdir(), 'no-such-coverage')), false);
  } finally {
    if (env !== undefined) process.env.CMOKIT_COVERAGE = env;
  }
});
