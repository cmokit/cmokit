// The renderer's base image is CMOKit's own copy in GitHub's container registry, pinned by digest
// (ADR-0063). This script reads that pin and checks it. `node scripts/base-image.ts check` fails unless
// every Dockerfile in the repository starts from a copy under ghcr.io/cmokit, pinned by digest, and is
// run by `npm run check`. `node scripts/base-image.ts refs` prints the pinned copy, its tag and digest,
// and the official image it is copied from, as KEY=value lines for the base-image workflow.
// `node scripts/base-image.ts platform <index.json>` prints the digest of the linux/amd64 image in an
// image index, the one Cloudflare's containers and CI run.

import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(import.meta.dirname, '..');

/** Where CMOKit keeps its copies of the official images it builds on. */
export const REGISTRY = 'ghcr.io/cmokit';

/** The renderer's Dockerfile, whose base image the workflow keeps copied. */
export const RENDERER_DOCKERFILE = join(root, 'packages/content/renderer/Dockerfile');

export type Base = {
  /** Our copy's repository, such as ghcr.io/cmokit/node. */
  copy: string;
  /** The official image it is copied from, such as docker.io/library/node. */
  upstream: string;
  tag: string;
  /** The pinned image's digest, sha256: and 64 hex digits. */
  digest: string;
};

const PINNED =
  /^([a-z0-9]+(?:[._-][a-z0-9]+)*):([A-Za-z0-9_][A-Za-z0-9_.-]{0,127})@(sha256:[a-f0-9]{64})$/;

/** The image a Dockerfile's FROM line names, with any --platform flag and stage name left out. */
export function fromImage(line: string): string | null {
  const words = line.trim().split(/\s+/);
  if (words[0]?.toUpperCase() !== 'FROM') return null;
  return words.slice(1).find((w) => !w.startsWith('--')) ?? null;
}

/**
 * The base image every FROM line of a Dockerfile names, read as our copy of an official image: the
 * problem with each line that is not one, such as a pull from Docker Hub or a tag with no digest.
 */
export function readBase(dockerfile: string): { base: Base | null; problems: string[] } {
  const images = dockerfile
    .split('\n')
    .map(fromImage)
    .filter((image): image is string => image !== null);
  if (images.length === 0) return { base: null, problems: ['names no base image'] };
  const problems: string[] = [];
  let base: Base | null = null;
  for (const image of images) {
    if (!image.startsWith(`${REGISTRY}/`)) {
      problems.push(`starts from ${image}, not from a copy under ${REGISTRY}`);
      continue;
    }
    const match = PINNED.exec(image.slice(REGISTRY.length + 1));
    if (!match) {
      problems.push(`starts from ${image}, which is not pinned as name:tag@sha256:digest`);
      continue;
    }
    const [, name, tag = '', digest = ''] = match;
    base ??= { copy: `${REGISTRY}/${name}`, upstream: `docker.io/library/${name}`, tag, digest };
  }
  return { base: problems.length === 0 ? base : null, problems };
}

/** The digest of the linux/amd64 image in an OCI image index or Docker manifest list. */
export function amd64Digest(index: unknown): string {
  const manifests = (index as { manifests?: unknown })?.manifests;
  if (!Array.isArray(manifests)) throw new Error('not an image index: it lists no manifests');
  const found = manifests.filter(
    (m) => m?.platform?.os === 'linux' && m?.platform?.architecture === 'amd64',
  );
  if (found.length !== 1)
    throw new Error(`the index lists ${found.length} linux/amd64 images, not one`);
  const digest = found[0].digest;
  if (typeof digest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(digest))
    throw new Error('the linux/amd64 image has no sha256 digest');
  return digest;
}

function dockerfiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return dockerfiles(path);
    return entry.name === 'Dockerfile' || entry.name.endsWith('.Dockerfile') ? [path] : [];
  });
}

function main(args: string[]): void {
  const [command, file] = args;
  if (command === 'check') {
    const errors = dockerfiles(root).flatMap((path) =>
      readBase(readFileSync(path, 'utf8')).problems.map(
        (problem) => `${relative(root, path)}: ${problem}`,
      ),
    );
    for (const error of errors) console.error(error);
    if (errors.length > 0) process.exit(1);
  } else if (command === 'refs') {
    const { base, problems } = readBase(readFileSync(RENDERER_DOCKERFILE, 'utf8'));
    if (!base) throw new Error(`the renderer's Dockerfile ${problems.join('; ')}`);
    console.log(
      `COPY=${base.copy}\nUPSTREAM=${base.upstream}\nTAG=${base.tag}\nPINNED=${base.digest}`,
    );
  } else if (command === 'platform' && file) {
    console.log(amd64Digest(JSON.parse(readFileSync(file, 'utf8'))));
  } else {
    console.error('usage: node scripts/base-image.ts check | refs | platform <index.json>');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
