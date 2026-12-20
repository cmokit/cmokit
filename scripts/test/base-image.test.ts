// The renderer's base image is our copy, pinned by digest (ADR-0063). Each case builds its Dockerfile
// or image index from its parts, so the expectation follows what the lines say, never one file.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { amd64Digest, fromImage, readBase, REGISTRY, RENDERER_DOCKERFILE } from '../base-image.ts';

const digest = (fill: string) => `sha256:${fill.repeat(64).slice(0, 64)}`;
const dockerfile = (...from: string[]) =>
  [`# A renderer`, ...from.map((f) => `FROM ${f}`), 'RUN true', 'CMD ["node"]'].join('\n');

test('a FROM line names its image, past any platform flag and without its stage name', () => {
  for (const image of ['node:24', `${REGISTRY}/node:24@${digest('a')}`]) {
    for (const line of [
      `FROM ${image}`,
      `from ${image} AS build`,
      `  FROM --platform=linux/amd64 ${image}`,
    ]) {
      assert.equal(fromImage(line), image, line);
    }
  }
  for (const line of ['RUN apt-get update', '# FROM node:24', ''])
    assert.equal(fromImage(line), null, line);
});

test('a copy under our registry pinned by tag and digest is read as that copy of the official image', () => {
  for (const [name, tag] of [
    ['node', '24-bookworm-slim'],
    ['debian', 'bookworm'],
    ['node', '24.1.0'],
  ]) {
    const pin = digest('0123456789abcdef');
    const { base, problems } = readBase(dockerfile(`${REGISTRY}/${name}:${tag}@${pin}`));
    assert.deepEqual(problems, []);
    assert.deepEqual(base, {
      copy: `${REGISTRY}/${name}`,
      upstream: `docker.io/library/${name}`,
      tag,
      digest: pin,
    });
  }
});

test('every FROM line that is not a pinned copy under our registry is a problem, and there is then no base', () => {
  const pinned = `${REGISTRY}/node:24@${digest('b')}`;
  const unpinned = [
    'node:24-bookworm-slim',
    `docker.io/library/node:24@${digest('c')}`,
    `${REGISTRY}/node:24`,
    `${REGISTRY}/node@${digest('d')}`,
    `${REGISTRY}/node:24@sha256:abc`,
    `ghcr.io/someone-else/node:24@${digest('e')}`,
  ];
  for (const image of unpinned) {
    for (const lines of [[image], [pinned, image], [image, pinned]]) {
      const { base, problems } = readBase(dockerfile(...lines));
      assert.equal(base, null, lines.join(' then '));
      assert.equal(problems.length, 1, lines.join(' then '));
      assert.match(problems[0]!, new RegExp(image.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
  }
  assert.deepEqual(readBase('RUN true').problems, ['names no base image']);
});

test('the linux/amd64 image is found wherever it sits in the index, among other platforms and attestations', () => {
  const others = [
    { digest: digest('1'), platform: { os: 'linux', architecture: 'arm64', variant: 'v8' } },
    { digest: digest('2'), platform: { os: 'unknown', architecture: 'unknown' } },
    { digest: digest('3'), platform: { os: 'linux', architecture: 'ppc64le' } },
    { digest: digest('4'), platform: { os: 'windows', architecture: 'amd64' } },
  ];
  const want = digest('f');
  for (let at = 0; at <= others.length; at++) {
    const manifests = [
      ...others.slice(0, at),
      { digest: want, platform: { os: 'linux', architecture: 'amd64' } },
      ...others.slice(at),
    ];
    assert.equal(amd64Digest({ manifests }), want, `at ${at}`);
  }
});

test('an index with no linux/amd64 image, two of them, or none with a sha256 digest is refused', () => {
  const amd64 = (d: string) => ({ digest: d, platform: { os: 'linux', architecture: 'amd64' } });
  assert.throws(() => amd64Digest({ manifests: [] }), /0 linux\/amd64/);
  assert.throws(
    () => amd64Digest({ manifests: [amd64(digest('a')), amd64(digest('b'))] }),
    /2 linux\/amd64/,
  );
  assert.throws(() => amd64Digest({ manifests: [amd64('sha512:abc')] }), /no sha256 digest/);
  assert.throws(() => amd64Digest({ schemaVersion: 2, layers: [] }), /not an image index/);
});

test("the renderer's Dockerfile starts from our pinned copy", () => {
  const { base, problems } = readBase(readFileSync(RENDERER_DOCKERFILE, 'utf8'));
  assert.deepEqual(problems, []);
  assert.equal(base?.copy, `${REGISTRY}/node`);
});
