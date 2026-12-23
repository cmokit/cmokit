// The nightly copy of brands' uploads, and putting them back (ADR-0087).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UPLOAD_COPIES, copyUploads, putBackUploads, type FileBucket } from '../src/media.ts';
import { backUp } from '../src/index.ts';

/** A bucket of files kept in memory, listed in key order a page of `per` keys at a time, as R2 lists. */
function files(per = 2): FileBucket & { kept: Map<string, { text: string; type?: string }> } {
  const kept = new Map<string, { text: string; type?: string }>();
  return {
    kept,
    list: async ({ prefix, cursor }) => {
      const keys = [...kept.keys()].filter((k) => k.startsWith(prefix)).toSorted();
      const from = cursor ? Number(cursor) : 0;
      const page = keys.slice(from, from + per);
      const more = from + per < keys.length;
      return {
        objects: page.map((key) => ({ key })),
        truncated: more,
        ...(more ? { cursor: String(from + per) } : {}),
      };
    },
    get: async (key) => {
      const found = kept.get(key);
      if (!found) return null;
      return {
        body: new Response(found.text).body!,
        ...(found.type ? { httpMetadata: { contentType: found.type } } : {}),
      };
    },
    put: async (key, value, options) =>
      void kept.set(key, {
        text: await new Response(value).text(),
        ...(options?.httpMetadata?.contentType ? { type: options.httpMetadata.contentType } : {}),
      }),
  };
}

const UPLOADS = {
  'acme/p1/up-1-k2f9x0aa.mov': { text: 'clip one', type: 'video/quicktime' },
  'acme/p1/voice-k2f9x0ab.m4a': { text: 'voice', type: 'audio/mp4' },
  'acme/p2/up-3-k2f9x0ac.mp4': { text: 'clip three' },
};
const MADE_AGAIN = {
  'acme/p1/3-brief_pd7w0pgrci.mp4': { text: 'recorded' },
  'acme/p1/render-1-k2f9x0ad.mp4': { text: 'rendered' },
};

function brandMedia() {
  const media = files();
  for (const [key, value] of Object.entries({ ...UPLOADS, ...MADE_AGAIN }))
    media.kept.set(key, value);
  media.kept.set('acme-other/p1/up-1-k2f9x0ae.mov', { text: "another brand's" });
  return media;
}

test("each of a brand's uploads is copied once, with its type, and what CMOKit records or renders is not", async () => {
  const media = brandMedia();
  const backups = files();
  assert.deepEqual(await copyUploads(media, backups, 'acme'), {
    uploads: Object.keys(UPLOADS).length,
    copied: Object.keys(UPLOADS).length,
  });
  assert.deepEqual(
    [...backups.kept.keys()].toSorted(),
    Object.keys(UPLOADS)
      .map((key) => UPLOAD_COPIES + key)
      .toSorted(),
  );
  for (const [key, value] of Object.entries(UPLOADS))
    assert.deepEqual(backups.kept.get(UPLOAD_COPIES + key), value, key);

  media.kept.set('acme/p2/up-4-k2f9x0af.mp4', { text: 'clip four' });
  assert.deepEqual(await copyUploads(media, backups, 'acme'), {
    uploads: Object.keys(UPLOADS).length + 1,
    copied: 1,
  });
});

test('an upload deleted between the list and the copy is passed over, and a name that is not a brand is refused', async () => {
  const kept = brandMedia();
  const media: FileBucket = {
    list: (options) => kept.list(options),
    get: async (key) => (key.includes('voice') ? null : kept.get(key)),
    put: (key, value, options) => kept.put(key, value, options),
  };
  const backups = files();
  assert.deepEqual(await copyUploads(media, backups, 'acme'), {
    uploads: Object.keys(UPLOADS).length,
    copied: Object.keys(UPLOADS).length - 1,
  });
  await assert.rejects(copyUploads(media, backups, '../acme'), /not a brand/);
  await assert.rejects(putBackUploads(backups, media, 'Acme', new Set()), /not a brand/);
});

test('a lost upload comes back for a piece the brand has, and one of a piece it no longer has stays out', async () => {
  const backups = files();
  await copyUploads(brandMedia(), backups, 'acme');
  backups.kept.set(`${UPLOAD_COPIES}acme-other/p1/up-1-k2f9x0ae.mov`, { text: "another brand's" });
  const media = files();
  media.kept.set('acme/p1/up-1-k2f9x0aa.mov', { text: 'kept since', type: 'video/quicktime' });
  assert.deepEqual(await putBackUploads(backups, media, 'acme', new Set(['p1'])), {
    putBack: 1,
    left: 1,
  });
  assert.deepEqual(
    media.kept.get('acme/p1/voice-k2f9x0ab.m4a'),
    UPLOADS['acme/p1/voice-k2f9x0ab.m4a'],
  );
  assert.equal(
    media.kept.get('acme/p1/up-1-k2f9x0aa.mov')?.text,
    'kept since',
    'one still there is left as it is',
  );
  assert.equal(media.kept.has('acme/p2/up-3-k2f9x0ac.mp4'), false);
  assert.equal(media.kept.has('acme-other/p1/up-1-k2f9x0ae.mov'), false, 'only the brand named');

  const emptied: FileBucket = {
    list: (options) => backups.list(options),
    get: async () => null,
    put: (key, value, options) => backups.put(key, value, options),
  };
  assert.deepEqual(await putBackUploads(emptied, files(), 'acme', new Set(['p1', 'p2'])), {
    putBack: 0,
    left: 0,
  });
});

test("the nightly backup copies each brand's uploads and counts them in its manifest", async () => {
  const night = files();
  const kept: string[] = [];
  const manifest = await backUp({
    bucket: { put: async (key) => void kept.push(key) },
    issuer: async () => ({ tables: { brand: [{ person: 'ada', slug: 'acme' }] } }),
    brand: async () => ({ version: 1, tables: {} }),
    mark: async () => undefined,
    uploads: (slug) => copyUploads(brandMedia(), night, slug),
    at: new Date('2026-12-23T03:00:00Z'),
  });
  const n = Object.keys(UPLOADS).length;
  assert.deepEqual(manifest.brands[0]?.uploads, { uploads: n, copied: n });

  const without = await backUp({
    bucket: { put: async () => undefined },
    issuer: async () => ({ tables: { brand: [{ person: 'ada', slug: 'acme' }] } }),
    brand: async () => ({ version: 1, tables: {} }),
    mark: async () => undefined,
    at: new Date('2026-12-23T03:00:00Z'),
  });
  assert.equal('uploads' in without.brands[0]!, false, 'with no media bucket, nothing is counted');
});
