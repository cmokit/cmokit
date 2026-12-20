// How `npm test` holds each area to its coverage floor (ADR-0064, scripts/coverage.ts). The cases are
// generated across areas, file counts and floors, and each expectation is worked out from those
// inputs: an area's percent is its hits over what it found, a file no test loaded is untested, a floor
// fails a run below it and asks to be raised three points above it, and raising never lowers one.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  areas,
  floorOf,
  hasCode,
  measure,
  parseLcov,
  problems,
  raised,
  type FileCoverage,
  type Measure,
} from '../coverage.ts';

const ROOT = '/repo';
const AREAS = ['alpha', 'beta', 'gamma'];

/** A small, repeatable spread of numbers, so every run checks the same cases. */
function* numbers(seed: number): Generator<number> {
  let n = seed;
  for (;;) {
    n = (n * 1103515245 + 12345) % 2147483648;
    yield n;
  }
}

/** Generated files: some in each area, with hits never above what was found, some with nothing to find. */
function generated(seed: number): { files: FileCoverage[]; source: Map<string, string> } {
  const next = numbers(seed);
  const pick = (max: number) => next.next().value % (max + 1);
  const files: FileCoverage[] = [];
  const source = new Map<string, string>();
  for (const area of AREAS) {
    const count = 1 + pick(5);
    for (let i = 0; i < count; i++) {
      const path = `src/${area}/file-${i}.ts`;
      source.set(path, area);
      const lines = pick(200);
      const branches = pick(40);
      files.push({
        path,
        lines: { found: lines, hit: pick(lines) },
        branches: { found: branches, hit: pick(branches) },
      });
    }
  }
  return { files, source };
}

const lcovOf = (files: FileCoverage[], absolute: boolean) =>
  files
    .map((file) =>
      [
        'TN:',
        `SF:${absolute ? `${ROOT}/${file.path}` : file.path}`,
        'FNF:0',
        'FNH:0',
        'DA:1,1',
        `LF:${file.lines.found}`,
        `LH:${file.lines.hit}`,
        `BRF:${file.branches.found}`,
        `BRH:${file.branches.hit}`,
        'end_of_record',
      ].join('\n'),
    )
    .join('\n');

const SEEDS = [1, 7, 42, 99, 1234, 65537];

test('an lcov report reads back as the files written into it, with paths from the root', () => {
  for (const seed of SEEDS) {
    const { files } = generated(seed);
    for (const absolute of [true, false]) {
      assert.deepEqual(
        parseLcov(lcovOf(files, absolute), ROOT),
        files,
        `seed ${seed}, absolute ${absolute}`,
      );
    }
  }
});

test("an area's percent is its hits over what it found, and a source file no test loaded is untested", () => {
  for (const seed of SEEDS) {
    const { files, source } = generated(seed);
    const loaded = files.filter((_, i) => i % 3 !== 1);
    const elsewhere: FileCoverage = {
      path: 'not/a/source.ts',
      lines: { found: 10, hit: 0 },
      branches: { found: 4, hit: 0 },
    };
    const result = measure([...loaded, elsewhere], source);
    for (const area of AREAS) {
      const mine = loaded.filter((file) => source.get(file.path) === area);
      const sum = (kind: 'lines' | 'branches', key: 'found' | 'hit') =>
        mine.reduce((total, file) => total + file[kind][key], 0);
      for (const kind of ['lines', 'branches'] as const) {
        const expected =
          sum(kind, 'found') === 0 ? 100 : (100 * sum(kind, 'hit')) / sum(kind, 'found');
        assert.equal(result.areas[area]![kind], expected, `seed ${seed}, ${area} ${kind}`);
      }
    }
    const missing = [...source.keys()]
      .filter((path) => !loaded.some((file) => file.path === path))
      .sort();
    assert.deepEqual(result.untested, missing, `seed ${seed}`);
    assert.deepEqual(
      Object.keys(result.areas),
      [...AREAS].sort(),
      `seed ${seed}: one entry per area, and none for files outside them`,
    );
  }
});

const LEVELS = [0, 12.5, 50, 74.9, 75, 75.99, 76, 99.5, 100];

test('a run fails below a floor, passes up to three points above it, and asks to raise it from there', () => {
  for (const least of [0, 50, 75, 100]) {
    for (const now of LEVELS) {
      const measured: Measure = { areas: { alpha: { lines: now, branches: least } }, untested: [] };
      const floor: Measure = { areas: { alpha: { lines: least, branches: least } }, untested: [] };
      const found = problems(measured, floor);
      const at = `lines at ${now} against a floor of ${least}`;
      if (now < least) {
        assert.equal(found.length, 1, at);
        assert.match(
          found[0]!,
          new RegExp(`^alpha: lines are at ${now.toFixed(1)}%, below the floor of ${least}%`),
          at,
        );
      } else if (Math.floor(now) >= least + 3) {
        assert.equal(found.length, 1, at);
        assert.match(
          found[0]!,
          new RegExp(`^alpha: lines are at ${now.toFixed(1)}%, past the floor of ${least}%`),
          at,
        );
        assert.match(found[0]!, /npm run test:update/, at);
      } else {
        assert.deepEqual(found, [], at);
      }
    }
  }
});

test('an untested file fails a run unless the floor lists it, and a listed file that is now tested asks to come off', () => {
  const files = ['a.ts', 'b.ts', 'c.ts', 'd.ts'];
  for (let mask = 0; mask < 16; mask++) {
    for (let listedMask = 0; listedMask < 16; listedMask++) {
      const untested = files.filter((_, i) => mask & (1 << i));
      const listed = files.filter((_, i) => listedMask & (1 << i));
      const found = problems({ areas: {}, untested }, { areas: {}, untested: listed });
      const expected = [
        ...untested
          .filter((path) => !listed.includes(path))
          .map((path) => `${path} is loaded by no test`),
        ...listed
          .filter((path) => !untested.includes(path))
          .map((path) => `${path} is now tested or gone`),
      ];
      assert.deepEqual(
        found.map((line) => line.replace(/\. .*|: .*/, '')),
        expected,
        `untested ${untested.join(',')} listed ${listed.join(',')}`,
      );
    }
  }
});

test('an area with no floor, or a floor with no area, asks for the floor to be updated', () => {
  const found = problems(
    { areas: { alpha: { lines: 80, branches: 80 } }, untested: [] },
    { areas: { beta: { lines: 80, branches: 80 } }, untested: [] },
  );
  assert.deepEqual(found, [
    'alpha has no floor yet: run `npm run test:update` and commit scripts/coverage-floor.json.',
    'beta has a floor but no code: run `npm run test:update` and commit scripts/coverage-floor.json.',
  ]);
});

test('raising a floor takes each whole percent reached less a point, never lowers one, and only shrinks the untested list', () => {
  for (const least of [0, 50, 75, 100]) {
    for (const now of LEVELS) {
      const files = ['a.ts', 'b.ts', 'c.ts'];
      for (let mask = 0; mask < 8; mask++) {
        const untested = files.filter((_, i) => mask & (1 << i));
        const listed = ['a.ts', 'c.ts'];
        const measured: Measure = { areas: { alpha: { lines: now, branches: now } }, untested };
        const floor: Measure = {
          areas: { alpha: { lines: least, branches: least } },
          untested: listed,
        };
        const next = raised(measured, floor);
        const at = `${now} against ${least}, untested ${untested.join(',')}`;
        assert.deepEqual(
          next.areas.alpha,
          {
            lines: Math.max(least, Math.floor(now) - 1, 0),
            branches: Math.max(least, Math.floor(now) - 1, 0),
          },
          at,
        );
        assert.deepEqual(
          next.untested,
          listed.filter((path) => untested.includes(path)),
          at,
        );
        assert.ok(
          next.untested.every((path) => listed.includes(path)),
          `${at}: no file is added`,
        );
        if (now >= least)
          assert.deepEqual(
            problems(measured, next).filter((line) => line.startsWith('alpha')),
            [],
            `${at}: the raised floor passes`,
          );
      }
    }
  }
});

test('a run that swings by under a point around where its floor was set never fails', () => {
  for (const now of LEVELS) {
    const floor: Measure = {
      areas: { alpha: { lines: floorOf(now), branches: floorOf(now) } },
      untested: [],
    };
    for (const swing of [-0.99, -0.5, -0.01, 0, 0.01, 0.5, 0.99]) {
      const again = Math.min(100, Math.max(0, now + swing));
      assert.deepEqual(
        problems({ areas: { alpha: { lines: again, branches: again } }, untested: [] }, floor),
        [],
        `set at ${now}, run at ${again}`,
      );
    }
  }
});

test('with no floor yet, the first floor is what was measured, rounded down, less a point', () => {
  for (const seed of SEEDS) {
    const { files, source } = generated(seed);
    const measured = measure(files.slice(1), source);
    const first = raised(measured);
    for (const [area, now] of Object.entries(measured.areas)) {
      assert.deepEqual(
        first.areas[area],
        {
          lines: Math.max(0, Math.floor(now.lines) - 1),
          branches: Math.max(0, Math.floor(now.branches) - 1),
        },
        `seed ${seed}, ${area}`,
      );
    }
    assert.deepEqual(first.untested, measured.untested, `seed ${seed}`);
    assert.deepEqual(problems(measured, first), [], `seed ${seed}: the first floor passes`);
  }
});

test('a file of types alone runs nothing, and a file with any statement does', () => {
  const types = [
    'export type Row = Record<string, string>;',
    'export interface Sql {\n  all(query: string): Row[];\n}',
    "import type { Row } from './row.ts';",
  ];
  const code = [
    'export const limit = 3;',
    'export function twice(n: number): number {\n  return n * 2;\n}',
    "console.log('a // not a comment');",
  ];
  for (let i = 0; i < types.length; i++) {
    const comment = `// header ${i}\n/** about it */\n`;
    assert.equal(hasCode(comment + types.slice(0, i + 1).join('\n')), false, `types ${i}`);
    assert.equal(
      hasCode(comment + [...types.slice(0, i + 1), code[i]].join('\n')),
      true,
      `types ${i} with code`,
    );
  }
});

test('every package is an area of its own, with the cards, scripts, hosted Workers and flow helpers beside them', () => {
  const packages = ['one', 'two', 'three'];
  const names = areas(packages).map((area) => area.name);
  assert.deepEqual(names, [...packages, 'cards', 'scripts', 'hosted', 'e2e']);
  assert.equal(new Set(names).size, names.length, 'no two areas share a name');
});
