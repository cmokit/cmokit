import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Refusal } from '../src/customer.ts';
import { clipFile, clipKey, clipLink, type MediaStore } from '../src/media.ts';
import { operatorToken } from '../src/operator.ts';
import { operatorPath, type OperatorDeps } from '../src/operator-path.ts';
import { recordDeletion, type RestoreBucket } from '../src/restore.ts';
import { KEY } from './fixtures.ts';

const NOW = Date.parse('2026-12-23T09:00:00.000Z');

/** A bucket kept in memory, listed in key order as R2 lists it. */
function bucket(): RestoreBucket & { kept: Map<string, string> } {
  const kept = new Map<string, string>();
  return {
    kept,
    put: async (key, value) => void kept.set(key, value),
    get: async (key) => (kept.has(key) ? { text: async () => kept.get(key)! } : null),
    list: async ({ prefix }) => ({
      objects: [...kept.keys()]
        .filter((k) => k.startsWith(prefix))
        .toSorted()
        .map((key) => ({ key })),
      truncated: false,
    }),
  };
}

/** A media bucket kept in memory, holding only what a test puts in it. */
function media(): MediaStore & { kept: Map<string, { body: ArrayBuffer; type?: string }> } {
  const kept = new Map<string, { body: ArrayBuffer; type?: string }>();
  return {
    kept,
    put: async (key, value, options) =>
      void kept.set(key, {
        body: value,
        ...(options?.httpMetadata?.contentType ? { type: options.httpMetadata.contentType } : {}),
      }),
    get: async (key) => {
      const found = kept.get(key);
      if (!found) return null;
      return {
        body: new Blob([found.body]).stream(),
        size: found.body.byteLength,
        ...(found.type ? { httpMetadata: { contentType: found.type } } : {}),
      };
    },
    list: async () => ({ objects: [], truncated: false }),
    delete: async (keys) => {
      for (const key of [keys].flat()) kept.delete(key);
    },
    createMultipartUpload: async () => {
      throw new Error('not used');
    },
    resumeMultipartUpload: () => {
      throw new Error('not used');
    },
  };
}

/** The operator path's world: the buckets, the brands' stores as stand-ins, and what each was asked. */
function world(more: Partial<OperatorDeps> = {}) {
  const backups = bucket();
  const clips = media();
  const asked: string[] = [];
  const deps: OperatorDeps = {
    credentialKey: KEY,
    bucket: backups,
    media: clips,
    appUrl: 'https://app.example/account',
    owner: 'cmokit',
    store: (slug) => ({
      bookmark: async () => {
        if (slug === 'broken') throw new Error('no bookmark');
        return `bookmark-${slug}`;
      },
      pointInTime: async () => 'undo',
      restart: async () => undefined,
      restore: async () => ({ rows: {} }),
      backup: async () => ({ version: 1, tables: {} }),
      forgetAgain: async () => undefined,
    }),
    brand: (slug) => ({
      users: async () => [],
      addUser: async () => undefined,
      erase: async () => undefined,
      forgetAgain: async (people, forgotten) =>
        void asked.push(`${slug} forgets ${people.join(',')} ${forgotten.length}`),
      snapshot: async () => ({
        version: 1,
        tables: { brand: [{ id: slug }], pieces: [{ id: 'p1' }, { id: 'p2' }] },
        connected: [],
      }),
      pieceClip: async (by, piece, beat, moment, link) => {
        if (piece === 'gone') throw new Refusal('No such piece.');
        asked.push(`${slug} ${piece} beat ${beat} ${moment}: ${link} by ${by}`);
        return undefined;
      },
    }),
    issuer: {
      backup: async () => ({ tables: { brand: [{ slug: 'acme' }, { slug: 'broken' }] } }),
      deletePerson: async (person) => void asked.push(`delete ${person}`),
    },
    now: () => NOW,
    ...more,
  };
  return { deps, backups, clips, asked };
}

const call = async (
  deps: OperatorDeps,
  action: string,
  options: { body?: BodyInit; query?: string; token?: string | null; method?: string } = {},
) => {
  const token = options.token === undefined ? await operatorToken(KEY) : options.token;
  const method = options.method ?? 'POST';
  return operatorPath(
    new Request(`https://mcp.example/operator/${action}${options.query ?? ''}`, {
      method,
      ...(method === 'POST' ? { body: options.body ?? '{}' } : {}),
      headers: {
        ...(token !== null ? { authorization: `Bearer ${token}` } : {}),
        'x-operator': 'run 7',
      },
    }),
    action,
    deps,
  );
};

test('the operator path answers nobody without the operator token, by POST, on a server with a key', async () => {
  const { deps, backups } = world();
  assert.equal((await call(deps, 'points', { token: null })).status, 404);
  assert.equal((await call(deps, 'points', { token: 'not it' })).status, 404);
  assert.equal((await call(deps, 'points', { method: 'GET' })).status, 404);
  const keyless = { ...deps, credentialKey: undefined };
  assert.equal((await call(keyless, 'points', { token: 'undefined' })).status, 404);
  assert.equal(backups.kept.size, 0, 'nothing is recorded for a call not let in');
});

test('an unknown action, or one short of its input, is refused unrecorded', async () => {
  const { deps, backups } = world();
  for (const [action, body] of [
    ['sideways', '{}'],
    ['points', '{}'],
    ['points', '{"brand":"Not A Slug"}'],
    ['restore', '{"brand":"acme","at":"not a time"}'],
    ['undo', '{"brand":"acme"}'],
    ['rebuild', '{"brand":"acme","day":"12/04/2026"}'],
    ['forget-again', '{"since":"soon"}'],
    ['mark', '{}'],
    ['points', 'not json'],
  ] as const) {
    const answer = await call(deps, action, { body });
    assert.equal(answer.status, 400, `${action} ${body}`);
    assert.deepEqual(await answer.json(), { error: 'Unknown action or missing input.' });
  }
  assert.equal(backups.kept.size, 0);
});

test('a restore action with no backups bucket bound is an error', async () => {
  const { deps } = world({ bucket: undefined });
  const answer = await call(deps, 'points', { body: '{"brand":"acme"}' });
  assert.equal(answer.status, 500);
  assert.deepEqual(await answer.json(), { error: 'The BACKUPS bucket is not bound.' });
});

test('marking puts a restore point on every brand the issuer lists and the owner, counts those that fail, and keeps the record privately', async () => {
  const { deps, backups } = world();
  const answer = await call(deps, 'mark', { body: '{"reason":"deploy <abc123>; rm -rf"}' });
  assert.equal(answer.status, 500);
  assert.deepEqual(await answer.json(), {
    error: 'Marked 2 brands and failed 1.',
    failed: 1,
  });
  const at = new Date(NOW).toISOString();
  const points = [...backups.kept.keys()].filter((key) => key.startsWith('points/'));
  assert.deepEqual(points.toSorted(), [`points/acme/${at}.json`, `points/cmokit/${at}.json`]);
  const point: unknown = JSON.parse(backups.kept.get(`points/acme/${at}.json`)!);
  assert.deepEqual(point, {
    brand: 'acme',
    at,
    reason: 'deploy abc123 rm -rf',
    bookmark: 'bookmark-acme',
  });
  const record: unknown = JSON.parse(backups.kept.get(`operator/${at}-mark.json`)!);
  assert.deepEqual(record, {
    operator: 'mark',
    by: 'run 7',
    input: { reason: 'deploy <abc123>; rm -rf' },
    result: {
      error: 'Marked 2 brands and failed 1.',
      failed: [{ slug: 'broken', error: 'no bookmark' }],
    },
  });
});

test('marking with every brand marked answers how many and when', async () => {
  const { deps } = world({
    issuer: { backup: async () => ({ tables: { brand: [{ slug: 'acme' }] } }) },
    owner: undefined,
  });
  const answer = await call(deps, 'mark', { body: '{"reason":"nightly"}' });
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { marked: 1, at: new Date(NOW).toISOString() });
});

test('forgetting again deletes each account deleted since, in each of its brands and on the waitlist', async () => {
  const { deps, backups, asked } = world();
  await recordDeletion(backups, 'ada', ['acme'], ['ada@example.com'], '42', NOW - 1000);
  await recordDeletion(backups, 'bo', ['globex'], [], null, NOW - 9_000_000);
  const since = new Date(NOW - 60_000).toISOString();
  const answer = await call(deps, 'forget-again', { body: JSON.stringify({ since }) });
  assert.deepEqual(await answer.json(), { deletionsRedone: 1 });
  assert.deepEqual(asked, ['delete ada', 'acme forgets ada 0', 'cmokit forgets  2']);
});

test('an action that fails answers its error, and is recorded', async () => {
  const { deps, backups } = world();
  const answer = await call(deps, 'rebuild', { body: '{"brand":"acme","day":"2026-12-04"}' });
  assert.equal(answer.status, 500);
  const failed: unknown = await answer.json();
  assert.ok(failed && typeof failed === 'object' && 'error' in failed);
  assert.ok(backups.kept.has(`operator/${new Date(NOW).toISOString()}-rebuild.json`));
});

test("the recorder's snapshot is of CMOKit's own brand unless another is named", async () => {
  const { deps } = world();
  const copyOf = (slug: string) => ({
    version: 1,
    tables: { brand: [{ id: slug }], pieces: [{ id: 'p1' }, { id: 'p2' }] },
    connected: [],
  });
  const own: unknown = await (await call(deps, 'snapshot')).json();
  assert.deepEqual(own, copyOf('cmokit'));
  const named: unknown = await (await call(deps, 'snapshot', { body: '{"brand":"acme"}' })).json();
  assert.deepEqual(named, copyOf('acme'));
  assert.equal((await call(deps, 'snapshot', { body: '{"brand":"Bad Slug"}' })).status, 400);
  const { deps: ownerless } = world({ owner: undefined });
  assert.equal((await call(ownerless, 'snapshot')).status, 400);
  // The recorder needs no backups bucket.
  const { deps: bucketless } = world({ bucket: undefined });
  assert.equal((await call(bucketless, 'snapshot')).status, 200);
});

test("the recorder serves one of a brand's clips, with its type and size, and only a brand's clip", async () => {
  const { deps, clips } = world();
  const file = clipFile(3, 'brief');
  const bytes = new TextEncoder().encode('a clip').buffer;
  await clips.put(clipKey('acme', 'p1', file), bytes, {
    httpMetadata: { contentType: 'video/mp4' },
  });
  const served = await call(deps, 'media', { query: `?brand=acme&path=p1/${file}` });
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'video/mp4');
  assert.equal(served.headers.get('content-length'), String(bytes.byteLength));
  assert.equal(await served.text(), 'a clip');
  const missing = await call(deps, 'media', { query: `?brand=acme&path=p2/${file}` });
  assert.equal(missing.status, 500);
  assert.deepEqual(await missing.json(), { error: `The brand has no p2/${file}.` });
  for (const query of ['?brand=acme&path=p1/notes.txt', '?brand=Bad&path=p1/x.mp4', '?path=../p1'])
    assert.equal((await call(deps, 'media', { query })).status, 400, query);
  const { deps: noMedia } = world({ media: undefined });
  assert.equal(
    (await call(noMedia, 'media', { query: `?brand=acme&path=p1/${file}` })).status,
    500,
  );
});

test('a clip without a type is served as plain bytes', async () => {
  const { deps, clips } = world();
  const file = clipFile(1, 'brief');
  await clips.put(clipKey('cmokit', 'p1', file), new Uint8Array([1, 2]).buffer);
  const served = await call(deps, 'media', { query: `?path=p1/${file}` });
  assert.equal(served.headers.get('content-type'), 'application/octet-stream');
});

/** An MP4's first bytes: a box size, then its type, `ftyp`. */
const mp4 = () =>
  new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode('ftypisom'), 0, 0, 0, 0]);

test("the recorder keeps a clip it recorded and puts its link on the beat's option, as the run that made it", async () => {
  const { deps, clips, asked } = world();
  const answer = await call(deps, 'clip', {
    query: '?brand=acme&piece=p1&beat=3&moment=brief',
    body: mp4(),
  });
  assert.equal(answer.status, 200);
  const key = clipKey('acme', 'p1', clipFile(3, 'brief'));
  const link = clipLink('https://app.example', key);
  assert.deepEqual(await answer.json(), { link, bytes: mp4().byteLength });
  assert.equal(clips.kept.get(key)?.type, 'video/mp4');
  assert.deepEqual(asked, [`acme p1 beat 3 brief: ${link} by recorder, run 7`]);
});

test('a recorded clip no option asked for is not kept', async () => {
  const { deps, clips } = world();
  const answer = await call(deps, 'clip', {
    query: '?brand=acme&piece=gone&beat=3&moment=brief',
    body: mp4(),
  });
  assert.equal(answer.status, 500);
  assert.deepEqual(await answer.json(), { error: 'No such piece.' });
  assert.equal(clips.kept.size, 0);
});

test('a clip is refused unless it names a brand, piece, beat and moment, and is an MP4', async () => {
  const { deps, clips } = world();
  for (const query of [
    '?brand=Bad&piece=p1&beat=3&moment=brief',
    '?brand=acme&piece=P_1&beat=3&moment=brief',
    '?brand=acme&piece=p1&beat=0&moment=brief',
    '?brand=acme&piece=p1&beat=1000&moment=brief',
    '?brand=acme&piece=p1&beat=2.5&moment=brief',
    '?brand=acme&piece=p1&beat=3&moment=Brief!',
  ])
    assert.equal((await call(deps, 'clip', { query, body: mp4() })).status, 400, query);
  const notMp4 = await call(deps, 'clip', {
    query: '?brand=acme&piece=p1&beat=3&moment=brief',
    body: new TextEncoder().encode('not a video at all'),
  });
  assert.deepEqual(await notMp4.json(), { error: 'The body is not an MP4.' });
  const short = await call(deps, 'clip', {
    query: '?brand=acme&piece=p1&beat=3&moment=brief',
    body: new Uint8Array([0, 0, 0, 8, 102, 116, 121, 112]),
  });
  assert.equal(short.status, 400, 'a body under 12 bytes is no MP4');
  assert.equal(clips.kept.size, 0);
  for (const missing of [{ media: undefined }, { appUrl: undefined }]) {
    const { deps: bare } = world(missing);
    const answer = await call(bare, 'clip', {
      query: '?brand=acme&piece=p1&beat=3&moment=brief',
      body: mp4(),
    });
    assert.equal(answer.status, 500);
  }
});
