// The cloud session's setup, run against a machine kept in memory: what it downloads, checks,
// unpacks and installs, and what it tells Claude, for a fresh machine, a ready one and each failure.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PIN, local, setUp, type Machine, type Pin } from '../cloud-session.ts';

const digest = (...parts: string[]) =>
  parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex');

// A stand-in tarball, and a pin whose checksum is that tarball's.
const TARBALL_TEXT = 'a Node tarball';
const pin: Pin = { node: 'v24.0.0', sha256: digest(TARBALL_TEXT) };
const HOME = `/opt/node-${pin.node}`;
const TARBALL = `/tmp/node-${pin.node}-linux-x64.tar.xz`;
const STAMP = '/repo/node_modules/.cloud-session.sha256';
const INPUTS = digest('lock', 'script');

interface Options {
  files?: Record<string, string>;
  download?: string;
  fails?: string[];
  envFile?: string;
}

/** A machine in memory, which records every command, and lets the named commands fail. */
function machine({ files = {}, download = TARBALL_TEXT, fails = [], envFile }: Options = {}) {
  const disk = new Map(
    Object.entries({ '/repo/package-lock.json': 'lock', '/repo/s.ts': 'script', ...files }),
  );
  const ran: string[] = [];
  const fake: Machine = {
    root: '/repo',
    script: '/repo/s.ts',
    envFile,
    exists: (path) => disk.has(path),
    read: (path) => Buffer.from(disk.get(path) ?? ''),
    write: (path, text) => void disk.set(path, text),
    append: (path, text) => void disk.set(path, (disk.get(path) ?? '') + text),
    mkdir: (path) => void disk.set(`${path}/`, ''),
    remove: (path) => void disk.delete(path),
    run: (command, args, path) => {
      ran.push([command, ...args, ...(path ? [`(PATH ${path})`] : [])].join(' '));
      if (fails.includes(command.split('/').at(-1) ?? '')) throw new Error(`${command} failed`);
      if (command === 'curl') disk.set(TARBALL, download);
      if (command === 'tar') disk.set(`${HOME}/bin/node`, 'node');
    },
  };
  return { fake, disk, ran };
}

const READY = `Cloud session ready: Node ${pin.node} is first on the path and the dependencies are installed.`;
const failed = (problem: string) =>
  `Cloud session setup failed: ${problem}. Tell the person; \`npm test\` and \`npm run check\` need Node 24 and the dependencies.`;

test('the pinned Node is a Node 24, with a full checksum', () => {
  assert.match(PIN.node, /^v24\.\d+\.\d+$/);
  assert.match(PIN.sha256, /^[0-9a-f]{64}$/);
});

test('a machine already set up, with the same lockfile, is left as it is', () => {
  const { fake, ran } = machine({ files: { [`${HOME}/bin/node`]: 'node', [STAMP]: INPUTS } });
  assert.equal(setUp(fake, pin), READY);
  assert.deepEqual(ran, []);
});

test('a fresh machine gets Node, its path and the dependencies, and remembers the lockfile', () => {
  const { fake, disk, ran } = machine({ envFile: '/env' });
  assert.equal(setUp(fake, pin), READY);
  assert.deepEqual(ran, [
    `curl -fsSL -o ${TARBALL} https://nodejs.org/dist/${pin.node}/node-${pin.node}-linux-x64.tar.xz`,
    `tar -xJf ${TARBALL} -C ${HOME} --strip-components=1`,
    `${HOME}/bin/npm ci --no-audit --no-fund (PATH ${HOME}/bin)`,
  ]);
  assert.equal(disk.has(TARBALL), false, 'the tarball is removed once unpacked');
  assert.equal(disk.get('/env'), `export PATH="${HOME}/bin:$PATH"\n`);
  assert.equal(disk.get(STAMP), INPUTS);
});

test('a changed lockfile installs the dependencies again', () => {
  const { fake, disk, ran } = machine({
    files: { [`${HOME}/bin/node`]: 'node', [STAMP]: digest('an older lock', 'script') },
  });
  assert.equal(setUp(fake, pin), READY);
  assert.deepEqual(ran, [`${HOME}/bin/npm ci --no-audit --no-fund (PATH ${HOME}/bin)`]);
  assert.equal(disk.get(STAMP), INPUTS);
});

test('a download with another checksum is never unpacked', () => {
  const { fake, ran } = machine({ download: 'something else' });
  assert.equal(
    setUp(fake, pin),
    failed(
      `the Node ${pin.node} download's checksum is ${digest('something else')}, not ${pin.sha256}`,
    ),
  );
  assert.equal(ran.length, 1);
});

test('each failure says what went wrong, and a failed install leaves no record of success', () => {
  assert.equal(
    setUp(machine({ fails: ['curl'] }).fake, pin),
    failed("nodejs.org could not be reached; the cloud environment's network access must allow it"),
  );
  const npm = machine({ fails: ['npm'], files: { [`${HOME}/bin/node`]: 'node', [STAMP]: 'old' } });
  assert.equal(setUp(npm.fake, pin), failed("`npm ci` failed; its output is in the hook's stderr"));
  assert.equal(npm.disk.has(STAMP), false);
});

test("this machine's files and commands work in a folder of their own", () => {
  const root = mkdtempSync(join(tmpdir(), 'cloud-session-'));
  try {
    const here = local(root, join(root, 's.ts'), join(root, 'env'));
    const file = join(root, 'deep', 'file');
    here.mkdir(join(root, 'deep'));
    here.write(file, 'one');
    here.append(file, ' two');
    assert.equal(here.read(file).toString(), 'one two');
    here.remove(file);
    here.remove(file);
    assert.equal(here.exists(file), false);
    here.run('node', ['-e', 'process.exit(0)']);
    here.run('node', ['-e', 'process.exit(0)'], root);
    assert.throws(() => here.run('node', ['-e', 'process.exit(3)']));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an unexpected error is not swallowed', () => {
  const { fake } = machine({ files: { [`${HOME}/bin/node`]: 'node' } });
  fake.read = () => {
    throw new Error('disk gone');
  };
  assert.throws(() => setUp(fake, pin), /disk gone/);
});
