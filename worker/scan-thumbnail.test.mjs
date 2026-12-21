import assert from 'node:assert/strict';
import test from 'node:test';
import { PhotonImage } from '@cf-wasm/photon';
import worker from './index.ts';

test('one cached preview per scan, separate from the untouched original', async (t) => {
  const original = new PhotonImage(new Uint8Array(800 * 500 * 4).fill(255), 800, 500);
  const webp = original.get_bytes_webp();
  original.free();
  const entries = new Map();
  const previous = globalThis.caches;
  t.after(() => {
    globalThis.caches = previous;
  });
  globalThis.caches = {
    default: {
      match: async (key) => entries.get(key.url)?.clone(),
      put: async (key, response) => entries.set(key.url, response),
    },
  };
  const context = { waitUntil() {} };
  const env = { SCANS: { get: async () => ({ arrayBuffer: async () => webp, body: webp, httpEtag: 'plate' }) } };
  const url = 'https://example.org/scans/test/CERT-100-001.webp';
  const get = (search = '', bindings = env) => worker.fetch(new Request(url + search), bindings, context);
  const thumb = await get('?thumb=1&noise=1');
  assert.equal(thumb.headers.get('Content-Type'), 'image/jpeg');
  const image = PhotonImage.new_from_byteslice(new Uint8Array(await thumb.arrayBuffer()));
  assert.equal(image.get_width(), 400);
  assert.equal(image.get_height(), 250);
  image.free();
  const full = await get();
  assert.equal(full.headers.get('Content-Type'), 'image/webp');
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), webp);
  assert.equal((await get('?thumb=1', {})).status, 200);
  assert.equal(entries.size, 2);
  entries.clear();
  const local = { SCANS: { get: async () => null }, ASSETS: { fetch: async () => new Response(webp) } };
  assert.equal((await get('?thumb=1', local)).headers.get('Content-Type'), 'image/jpeg');
  entries.clear();
  local.ASSETS.fetch = async () => new Response('invalid');
  assert.equal((await get('?thumb=1', local)).status, 422);
});
