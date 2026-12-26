import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Refusal } from '../src/customer.ts';
import { clipFile, clipKey, clipLink, type FileBucket, type MediaStore } from '../src/media.ts';
import { operatorToken } from '../src/operator.ts';
import { operatorPath, type OperatorDeps } from '../src/operator-path.ts';
import { recordDeletion, type RestoreBucket } from '../src/restore.ts';
import { KEY } from './fixtures.ts';

const NOW = Date.parse('2026-12-23T09:00:00.000Z');

/** A bucket kept in memory, listed in key order as R2 lists it. */
function bucket(): RestoreBucket & { kept: Map<string, string>; types: Map<string, string> } {
  const kept = new Map<string, string>();
  const types = new Map<string, string>();
  return {
    kept,
    types,
    put: async (key, value, options) => {
      kept.set(key, value);
      if (options?.httpMetadata?.contentType) types.set(key, options.httpMetadata.contentType);
    },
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
        body: value instanceof ArrayBuffer ? value : await new Response(value).arrayBuffer(),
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
function world(
  more: Partial<OperatorDeps> = {},
  replacing: (piece: string) => string | null = () => null,
) {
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
        return { replaced: replacing(piece) };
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

/** The copy the stand-in brand's snapshot gives. */
const copyOf = (slug: string) => ({
  version: 1,
  tables: { brand: [{ id: slug }], pieces: [{ id: 'p1' }, { id: 'p2' }] },
  connected: [],
});

/** The body of an answer, as it came. */
const error = async (answer: Response): Promise<unknown> => (await answer.json()) as unknown;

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
    ['uploads', '{}'],
    ['uploads', '{"brand":"Not A Slug"}'],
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
  const kept: { link: string; bytes: number } = await answer.json();
  const { link } = kept;
  assert.equal(kept.bytes, mp4().byteLength);
  // Each recording is a file of its own: the beat and moment, then the recording's own name.
  const file = link.split('/').at(-1) ?? '';
  assert.match(file, /^3-brief\.[a-z0-9]{8}\.mp4$/);
  const key = clipKey('acme', 'p1', file);
  assert.equal(link, clipLink('https://app.example', key));
  assert.equal(clips.kept.get(key)?.type, 'video/mp4');
  assert.deepEqual(asked, [`acme p1 beat 3 brief: ${link} by recorder, run 7`]);
  const again: { link: string } = await (
    await call(deps, 'clip', { query: '?brand=acme&piece=p1&beat=3&moment=brief', body: mp4() })
  ).json();
  assert.notEqual(again.link, link, 'recording it again makes a new file');
  assert.equal(clips.kept.size, 2, 'and keeps the first, which no piece let go');
});

test('the recording a clip replaced goes once no piece links it, and only a recording of that brand', async () => {
  const earlier = clipKey('acme', 'p1', clipFile(3, 'brief', 'aaaaaaaa'));
  const cases: [string, string | null, boolean][] = [
    [
      'a recording of this brand that no piece links',
      clipLink('https://app.example', earlier),
      false,
    ],
    ['one another piece still links', null, true],
    [
      'another brand',
      clipLink('https://app.example', clipKey('other', 'p1', clipFile(3, 'brief', 'aaaaaaaa'))),
      true,
    ],
    ['an upload', 'https://app.example/media/acme/p1/up-3-aaaaaaaa.mp4', true],
    ['another site', `https://elsewhere.example/media/${earlier}`, true],
  ];
  for (const [what, replaced, stays] of cases) {
    const { deps, clips } = world({}, () => replaced);
    const other = clipKey('other', 'p1', clipFile(3, 'brief', 'aaaaaaaa'));
    const upload = 'acme/p1/up-3-aaaaaaaa.mp4';
    for (const key of [earlier, other, upload]) await clips.put(key, mp4().buffer);
    const answer = await call(deps, 'clip', {
      query: '?brand=acme&piece=p1&beat=3&moment=brief',
      body: mp4(),
    });
    assert.equal(answer.status, 200, what);
    assert.equal(
      clips.kept.has(earlier),
      replaced !== clipLink('https://app.example', earlier),
      what,
    );
    assert.ok(clips.kept.has(other) && clips.kept.has(upload), what);
    assert.equal(clips.kept.size, stays ? 4 : 3, what);
  }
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

test('each restore action does its own step, whatever else its input holds', async () => {
  const { deps, backups } = world();
  const at = '2026-12-20T07:00:00.000Z';
  const point = { brand: 'acme', at, reason: 'nightly', bookmark: 'bookmark-old' };
  backups.kept.set(`points/acme/${at}.json`, JSON.stringify(point));
  backups.kept.set('2026-12-04/manifest.json', JSON.stringify({ at: '2026-12-04T07:00:00.000Z' }));
  backups.kept.set('2026-12-04/brands/acme.json', JSON.stringify({ version: 1, tables: {} }));
  const everything = { brand: 'acme', at, bookmark: 'bookmark-before', day: '2026-12-04' };
  const answer = async (action: string): Promise<unknown> =>
    (await call(deps, action, { body: JSON.stringify(everything) })).json();
  // An answer leaves out every brand it names (publicResult), so the point comes back without its own.
  assert.deepEqual(await answer('restore'), {
    point: { at, reason: 'nightly', bookmark: 'bookmark-old' },
    undo: 'undo',
    deletionsRedone: 0,
  });
  assert.deepEqual(await answer('undo'), { undo: 'undo' });
  assert.deepEqual(await answer('rebuild'), {
    copiedAt: '2026-12-04T07:00:00.000Z',
    rows: {},
    deletionsRedone: 0,
    undo: 'bookmark-acme',
  });
  const points: unknown = await answer('points');
  assert.equal(Object(points).points.length, 2, 'the rebuild marked a point before it');
});

test('a day to rebuild from is a whole date, and nothing else', async () => {
  const { deps } = world();
  for (const day of ['2026-12-04x', 'x2026-12-04'])
    assert.equal(
      (await call(deps, 'rebuild', { body: JSON.stringify({ brand: 'acme', day }) })).status,
      400,
      day,
    );
});

test('a token is read only from a header that is Bearer and the token alone', async () => {
  const { deps } = world();
  const good = await operatorToken(KEY);
  for (const header of [`Token Bearer ${good}`, `Bearer ${good} extra`]) {
    const answer = await operatorPath(
      new Request('https://mcp.example/operator/points', {
        method: 'POST',
        body: '{"brand":"acme"}',
        headers: { authorization: header },
      }),
      'points',
      deps,
    );
    assert.equal(answer.status, 404, header);
  }
});

test('marking and forgetting again need the issuer; without it they are refused or skip it', async () => {
  const made = world({ owner: undefined });
  const { issuer: _issuer, ...deps } = made.deps;
  const { backups, asked } = made;
  assert.equal((await call(deps, 'mark', { body: '{"reason":"deploy"}' })).status, 400);
  await recordDeletion(backups, 'ada', ['acme'], ['ada@example.com'], null, NOW - 1000);
  const since = new Date(NOW - 60_000).toISOString();
  const answer = await call(deps, 'forget-again', { body: JSON.stringify({ since }) });
  assert.deepEqual(await answer.json(), { deletionsRedone: 1 });
  assert.deepEqual(asked, ['acme forgets ada 0'], 'with no owner, no waitlist forgets them');
  const { deps: noDelete, backups: kept } = world({ issuer: {} });
  await recordDeletion(kept, 'bo', [], [], null, NOW - 1000);
  const redone = await call(noDelete, 'forget-again', { body: JSON.stringify({ since }) });
  assert.deepEqual(await redone.json(), { deletionsRedone: 1 });
});

test("a mark's reason keeps letters, digits, spaces and . : - only, and its first 80 of them", async () => {
  const { deps, backups } = world({
    issuer: { backup: async () => ({ tables: { brand: [{ slug: 'acme' }] } }) },
    owner: undefined,
  });
  const reason = `deploy ${'a'.repeat(100)}`;
  await call(deps, 'mark', { body: JSON.stringify({ reason }) });
  const point: unknown = JSON.parse(
    backups.kept.get(`points/acme/${new Date(NOW).toISOString()}.json`)!,
  );
  assert.equal(Object(point).reason, reason.slice(0, 80));
});

test('the operator record is kept as JSON, and failing to keep it still answers the call', async () => {
  const { deps, backups } = world();
  await call(deps, 'points', { body: '{"brand":"acme"}' });
  assert.equal(
    backups.types.get(`operator/${new Date(NOW).toISOString()}-points.json`),
    'application/json',
  );
  const refusing = {
    ...backups,
    put: async () => {
      throw new Error('locked');
    },
  };
  const answer = await call({ ...deps, bucket: refusing }, 'points', { body: '{"brand":"acme"}' });
  assert.deepEqual(await answer.json(), { points: [] });
});

test('the drill runs against its own store and answers its checks', async () => {
  const { deps } = world();
  const answer = await call(deps, 'drill');
  assert.notEqual(answer.status, 400);
  const result: unknown = await answer.json();
  assert.ok(Array.isArray(Object(result).checks));
});

/** Every line the operator path logs, parsed, while a test runs. */
function logs(t: TestContext): unknown[] {
  const lines: unknown[] = [];
  t.mock.method(console, 'log', (line: string) => lines.push(JSON.parse(line)));
  return lines;
}

test("the recorder logs what each action was given and did, and only a snapshot's row counts", async (t) => {
  const lines = logs(t);
  const { deps, clips } = world();
  await call(deps, 'snapshot', { body: '{"brand":"acme"}' });
  const file = clipFile(2, 'brief');
  await clips.put(clipKey('acme', 'p1', file), new Uint8Array([1, 2, 3]).buffer);
  await (await call(deps, 'media', { query: `?brand=acme&path=p1/${file}` })).arrayBuffer();
  await call(deps, 'clip', { query: '?brand=acme&piece=gone&beat=3&moment=brief', body: mp4() });
  assert.deepEqual(lines, [
    {
      operator: 'snapshot',
      by: 'run 7',
      input: { brand: 'acme' },
      result: { brand: 'acme', rows: { brand: 1, pieces: 2 } },
    },
    {
      operator: 'media',
      by: 'run 7',
      input: { brand: 'acme', path: `p1/${file}` },
      result: { bytes: 3 },
    },
    {
      operator: 'clip',
      by: 'run 7',
      input: { brand: 'acme', piece: 'gone', beat: 3, moment: 'brief' },
      result: { error: 'No such piece.' },
    },
  ]);
});

test("a snapshot's brand is a name given as text; anything else falls back to CMOKit's own", async () => {
  const { deps } = world();
  const answer: unknown = await (await call(deps, 'snapshot', { body: '{"brand":5}' })).json();
  assert.deepEqual(Object(answer).tables.brand, [{ id: 'cmokit' }]);
});

test('the recorder says what it needs, for each refusal', async () => {
  const { deps } = world();
  assert.deepEqual(await error(await call(deps, 'snapshot', { body: '{"brand":"Bad"}' })), {
    error: 'Name a brand, or set WAITLIST_CUSTOMER.',
  });
  assert.deepEqual(await error(await call(world({ media: undefined }).deps, 'media')), {
    error: 'The MEDIA bucket is needed to read clips.',
  });
  assert.deepEqual(await error(await call(deps, 'media', { query: '?path=p1/notes.txt' })), {
    error: 'Give the brand, and the piece and file of one of its clips.',
  });
  const clipQuery = '?brand=acme&piece=p1&beat=3&moment=brief';
  assert.deepEqual(
    await error(
      await call(world({ appUrl: undefined }).deps, 'clip', { query: clipQuery, body: mp4() }),
    ),
    { error: 'The MEDIA bucket and APP_URL are needed to keep clips.' },
  );
  assert.deepEqual(
    await error(
      await call(world({ media: undefined }).deps, 'clip', { query: clipQuery, body: mp4() }),
    ),
    { error: 'The MEDIA bucket and APP_URL are needed to keep clips.' },
  );
  assert.deepEqual(
    await error(
      await call(deps, 'clip', {
        query: '?brand=acme&piece=p1_x&beat=3&moment=brief',
        body: mp4(),
      }),
    ),
    { error: 'Give the brand, piece, beat and moment.' },
  );
});

test('a clip is kept for the first and last beats, from an MP4 of 12 bytes, and names an unnamed run', async () => {
  const { deps, asked } = world();
  for (const beat of [1, 999]) {
    const answer = await operatorPath(
      new Request(
        `https://mcp.example/operator/clip?brand=acme&piece=p1&beat=${beat}&moment=brief`,
        {
          method: 'POST',
          body: new Uint8Array([0, 0, 0, 12, ...new TextEncoder().encode('ftypisom')]),
          headers: { authorization: `Bearer ${await operatorToken(KEY)}` },
        },
      ),
      'clip',
      deps,
    );
    assert.equal(answer.status, 200, `beat ${beat}`);
  }
  assert.ok(asked.every((line) => line.endsWith('by recorder, an unnamed run')));
  assert.equal(asked.length, 2);
});

test("putting back a brand's uploads copies each lost one of a piece it has, and needs both buckets", async () => {
  const copies = new Map<string, string>([
    ['uploads/acme/p1/up-1-k2f9x0aa.mov', 'clip one'],
    ['uploads/acme/p9/up-1-k2f9x0ab.mov', 'a deleted piece'],
  ]);
  const files: FileBucket = {
    list: async ({ prefix }) => ({
      objects: [...copies.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
      truncated: false,
    }),
    get: async (key) => (copies.has(key) ? { body: new Response(copies.get(key)).body! } : null),
    put: async () => undefined,
  };
  const { deps, clips } = world({ copies: files });
  const answer = await call(deps, 'uploads', { body: '{"brand":"acme"}' });
  assert.deepEqual(await answer.json(), { putBack: 1, left: 1 });
  assert.equal(
    new TextDecoder().decode(clips.kept.get('acme/p1/up-1-k2f9x0aa.mov')!.body),
    'clip one',
  );
  assert.equal(clips.kept.has('acme/p9/up-1-k2f9x0ab.mov'), false);

  const { deps: uncopied } = world();
  assert.equal((await call(uncopied, 'uploads', { body: '{"brand":"acme"}' })).status, 400);
});
