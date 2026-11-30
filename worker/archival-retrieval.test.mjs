// Regression tests for the optional Cloudflare Worker archival retrieval bridge.
// Run: node --experimental-strip-types --test worker/archival-retrieval.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RETRIEVAL_TOOLS,
  buildRetrievalOpenApiPaths,
  dispatchRetrievalTool,
  isRetrievalTool,
  proxyRetrievalArtifact,
} from './archival-retrieval.ts';

test('all 7 archival retrieval MCP tools and OpenAPI paths are registered', () => {
  const names = RETRIEVAL_TOOLS.map((t) => t.name).sort();
  assert.deepEqual(names, [
    'extract_scan_region',
    'fetch_archive_page',
    'get_page_ocr',
    'get_retrieval_status',
    'request_source_access',
    'search_archive',
    'search_ocr_variants',
  ]);
  for (const name of names) {
    assert.equal(isRetrievalTool(name), true);
  }
  const paths = buildRetrievalOpenApiPaths();
  assert.ok(paths['/retrieval/status']);
  assert.ok(paths['/retrieval/search']);
  assert.ok(paths['/retrieval/pages/fetch']);
  assert.ok(paths['/retrieval/pages/ocr']);
  assert.ok(paths['/retrieval/ocr/search-variants']);
  assert.ok(paths['/retrieval/scans/extract-region']);
  assert.ok(paths['/retrieval/source-access-requests']);
  assert.ok(paths['/retrieval/artifacts/{artifact_id}']);
});

test('graceful offline/unconfigured degradation keeps DRAgNEt operational', async () => {
  const emptyEnv = {};
  const statusRes = await dispatchRetrievalTool('get_retrieval_status', {}, emptyEnv);
  assert.equal(statusRes.isError, false);
  assert.equal(statusRes.data.configured, false);
  assert.equal(statusRes.data.status, 'unconfigured');

  const searchRes = await dispatchRetrievalTool('search_archive', { query: 'gimmick' }, emptyEnv);
  assert.equal(searchRes.isError, true);
  assert.equal(searchRes.data.status, 'unconfigured');

  // Configured but Vigrid tunnel returns 530 (Cloudflare Tunnel offline)
  const configuredEnv = {
    RETRIEVAL_SERVICE_URL: 'https://retrieval.dragnet.tch.one',
    RETRIEVAL_API_KEY: 'separate-service-secret',
  };
  const offlineFetch = async () => new Response('Tunnel offline', { status: 530 });
  const offStatus = await dispatchRetrievalTool('get_retrieval_status', {}, configuredEnv, offlineFetch);
  assert.equal(offStatus.isError, false);
  assert.equal(offStatus.data.status, 'offline');
  assert.equal(offStatus.data.upstream_status, 530);
});

test('authenticated proxy attaches separate token, CF Access headers, and emits native MCP image block', async () => {
  let capturedUrl = '';
  let capturedHeaders = null;
  const mockFetch = async (url, init) => {
    capturedUrl = String(url);
    capturedHeaders = init.headers;
    return new Response(
      JSON.stringify({
        artifact_id: '0123456789abcdef01234567',
        cached: false,
        artifact_path_url: '/v1/artifacts/0123456789abcdef01234567',
        image_mime_type: 'image/webp',
        image_base64: 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        provenance: { masthead_date_verified: false, verified_publication_date: null },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const env = {
    RETRIEVAL_SERVICE_URL: 'https://retrieval.dragnet.tch.one',
    RETRIEVAL_API_KEY: 'vigrid-secret-token',
    CF_ACCESS_CLIENT_ID: 'cf-id',
    CF_ACCESS_CLIENT_SECRET: 'cf-secret',
  };

  const res = await dispatchRetrievalTool(
    'fetch_archive_page',
    { provider: 'loc', item_id: 'sn84024546/1889-08-12/ed-1', page_number: 6 },
    env,
    mockFetch
  );

  assert.equal(res.isError, false);
  assert.equal(capturedUrl, 'https://retrieval.dragnet.tch.one/v1/pages/fetch');
  assert.equal(capturedHeaders['X-Retrieval-Token'], 'vigrid-secret-token');
  assert.equal(capturedHeaders['CF-Access-Client-Id'], 'cf-id');
  assert.equal(capturedHeaders['CF-Access-Client-Secret'], 'cf-secret');
  assert.equal(res.data.artifact_path_url, '/api/v1/retrieval/artifacts/0123456789abcdef01234567');

  // Native MCP image content block emitted and duplicated base64 stripped from text block
  assert.equal(res.mcpContent.length, 2);
  assert.equal(res.mcpContent[0].type, 'text');
  assert.equal(res.mcpContent[1].type, 'image');
  assert.equal(res.mcpContent[1].mimeType, 'image/webp');
  assert.ok(!res.mcpContent[0].text.includes('UklGRh4'));
});

test('artifact proxy blocks invalid artifact IDs', async () => {
  const resp = await proxyRetrievalArtifact('../../secret', {}, {});
  assert.equal(resp.status, 400);
});
