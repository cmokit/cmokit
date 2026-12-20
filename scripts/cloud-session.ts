// Readies a Claude Code cloud session, run by the SessionStart hook in `.claude/settings.json`; it
// does nothing anywhere else. A cloud session's VM has Node 22, and this repository needs Node 24
// (ADR-0007), so the script installs the pinned version below from nodejs.org, after checking its
// checksum, puts it first on the path of every command Claude runs, and installs the dependencies
// unless the lockfile is unchanged since the last install. It reaches only nodejs.org and the npm
// registry, and needs no secret. What it prints, Claude reads.
//
// To move to a newer Node 24, change PIN to its version and the checksum on the `linux-x64.tar.xz` line of
// https://nodejs.org/dist/<version>/SHASUMS256.txt.
//
// It runs on Node 22, so it imports no module of this repository's and tells it is the program run
// by its path, not by `import.meta.main`, which Node 22 lacks.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

/** The Node 24 this repository runs on, and the checksum its linux-x64 tarball must have. */
export const PIN = {
  node: 'v24.22.2',
  sha256: '48cc0e21e048790e54c0cf5749c2725005313d652651c40b7a21feb9697aaf75',
};
export type Pin = typeof PIN;

/** What the setup does to the machine, so a test can stand in for it. */
export interface Machine {
  root: string;
  /** The script's own path, whose text joins the lockfile in deciding whether to install again. */
  script: string;
  /** The file whose `export` lines every later command runs with, when Claude Code gives one. */
  envFile: string | undefined;
  exists(path: string): boolean;
  read(path: string): Buffer;
  write(path: string, text: string): void;
  append(path: string, text: string): void;
  mkdir(path: string): void;
  remove(path: string): void;
  /** Runs a command; throws when it fails. */
  run(command: string, args: string[], path?: string): void;
}

class Stop extends Error {}

const sha256 = (...parts: Buffer[]) =>
  parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex');

function installNode(machine: Machine, { node, sha256: expected }: Pin, home: string) {
  const tarball = `/tmp/node-${node}-linux-x64.tar.xz`;
  try {
    // curl, not fetch, because curl follows the session's proxy settings.
    machine.run('curl', [
      '-fsSL',
      '-o',
      tarball,
      `https://nodejs.org/dist/${node}/node-${node}-linux-x64.tar.xz`,
    ]);
  } catch {
    throw new Stop(
      "nodejs.org could not be reached; the cloud environment's network access must allow it",
    );
  }
  const digest = sha256(machine.read(tarball));
  if (digest !== expected)
    throw new Stop(`the Node ${node} download's checksum is ${digest}, not ${expected}`);
  machine.mkdir(home);
  machine.run('tar', ['-xJf', tarball, '-C', home, '--strip-components=1']);
  machine.remove(tarball);
}

/** Readies the session, and says how it went in the line Claude reads. */
export function setUp(machine: Machine, pin: Pin = PIN): string {
  const home = `/opt/node-${pin.node}`;
  const bin = join(home, 'bin');
  const stamp = join(machine.root, 'node_modules', '.cloud-session.sha256');
  try {
    if (!machine.exists(join(bin, 'node'))) installNode(machine, pin, home);
    if (machine.envFile) machine.append(machine.envFile, `export PATH="${bin}:$PATH"\n`);
    const inputs = sha256(
      machine.read(join(machine.root, 'package-lock.json')),
      machine.read(machine.script),
    );
    if (!machine.exists(stamp) || machine.read(stamp).toString() !== inputs) {
      machine.remove(stamp);
      try {
        machine.run(join(bin, 'npm'), ['ci', '--no-audit', '--no-fund'], bin);
      } catch {
        throw new Stop("`npm ci` failed; its output is in the hook's stderr");
      }
      machine.write(stamp, inputs);
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return `Cloud session setup failed: ${error.message}. Tell the person; \`npm test\` and \`npm run check\` need Node 24 and the dependencies.`;
  }
  return `Cloud session ready: Node ${pin.node} is first on the path and the dependencies are installed.`;
}

/** This machine, with the repository at `root`; npm's output goes to stderr, so that only the outcome reaches Claude. */
export function local(root: string, script: string, envFile: string | undefined): Machine {
  const quiet = { cwd: root, stdio: ['ignore', 2, 2] as ['ignore', number, number] };
  return {
    root,
    script,
    envFile,
    exists: existsSync,
    read: (path) => readFileSync(path),
    write: (path, text) => writeFileSync(path, text),
    append: (path, text) => appendFileSync(path, text),
    mkdir: (path) => mkdirSync(path, { recursive: true }),
    remove: (path) => rmSync(path, { force: true }),
    run: (command, args, path) => {
      execFileSync(command, args, {
        ...quiet,
        env: path ? { ...process.env, PATH: `${path}:${process.env.PATH}` } : process.env,
      });
    },
  };
}

if (process.argv[1] === import.meta.filename && process.env.CLAUDE_CODE_REMOTE === 'true') {
  const root = join(import.meta.dirname, '..');
  console.log(setUp(local(root, import.meta.filename, process.env.CLAUDE_ENV_FILE)));
}
