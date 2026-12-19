import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import worker from './index.ts';

const legacy = 'https://dragnet.tch.one';
const current = 'https://dragnet.callahan.here';
const key = 'test-only-worker-key';
const env = { SITE_ORIGIN: current, DRAGNET_API_KEY: key };
const previousEnv = { ...env, SITE_ORIGIN: legacy };
const fetchRoute = (origin, path, init, bindings = env) =>
  worker.fetch(new Request(origin + path, init), bindings, {});
const form = (values) => ({ method: 'POST', body: new URLSearchParams(values) });

const verifier = 'normal-flow-test-verifier-12345678901234567890';
const callback = 'http://localhost:3000/callback';

async function signIn(origin, bindings) {
  const common = {
    client_id: 'test-client',
    redirect_uri: callback,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state: 'test-state',
  };
  const authorize = await fetchRoute(origin, '/oauth/authorize', form({
    ...common, decision: 'allow', api_key: key,
  }), bindings);
  assert.equal(authorize.status, 302);
  const redirect = new URL(authorize.headers.get('location'));
  assert.equal(redirect.searchParams.get('iss'), origin);
  assert.equal(redirect.searchParams.get('state'), common.state);
  const token = await fetchRoute(origin, '/oauth/token', form({
    grant_type: 'authorization_code',
    code: redirect.searchParams.get('code'),
    code_verifier: verifier,
    client_id: common.client_id,
    redirect_uri: callback,
  }), bindings);
  assert.equal(token.status, 200);
  return token.json();
}

async function initialize(origin, token) {
  return fetchRoute(origin, '/mcp', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  });
}

for (const origin of [legacy, current]) {
  test(`discovery and normal OAuth flow use ${origin}`, async () => {
    const protectedResource = await fetchRoute(origin, '/.well-known/oauth-protected-resource');
    assert.equal(protectedResource.status, 200);
    const meta = await protectedResource.json();
    assert.equal(meta.resource, origin + '/mcp');
    assert.deepEqual(meta.authorization_servers, [origin]);

    const discovery = await fetchRoute(origin, '/.well-known/oauth-authorization-server');
    assert.equal(discovery.status, 200);
    const oauth = await discovery.json();
    assert.equal(oauth.issuer, origin);
    assert.equal(oauth.token_endpoint, origin + '/oauth/token');

    const spec = await fetchRoute(origin, '/api/v1/openapi.json');
    assert.equal(spec.status, 200);
    assert.equal((await spec.json()).servers[0].url, origin + '/api/v1');

    const challenge = await fetchRoute(origin, '/mcp');
    assert.equal(challenge.status, 401);
    assert.ok(challenge.headers.get('www-authenticate').includes(origin + '/.well-known/oauth-protected-resource'));

    // Mint legacy tokens with the pre-migration binding, then use and refresh
    // them after setting SITE_ORIGIN to the new public website.
    const tokens = await signIn(origin, origin === legacy ? previousEnv : env);
    const initialized = await initialize(origin, tokens.access_token);
    assert.equal(initialized.status, 200);
    assert.equal((await initialized.json()).result.serverInfo.name, 'dragnet-etymology-hub');
    const refresh = await fetchRoute(origin, '/oauth/token', form({
      grant_type: 'refresh_token', refresh_token: tokens.refresh_token,
    }));
    assert.equal(refresh.status, 200);
    assert.equal((await initialize(origin, (await refresh.json()).access_token)).status, 200);
    assert.equal((await initialize(origin, key)).status, 200);
  });
}

test('an unconfigured origin does not serve OAuth discovery', async () => {
  const response = await fetchRoute('https://preview.example.com', '/.well-known/oauth-authorization-server');
  assert.equal(response.status, 404);
});
