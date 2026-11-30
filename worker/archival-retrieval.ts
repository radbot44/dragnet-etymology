/**
 * Optional Archival Retrieval Service Bridge (worker/archival-retrieval.ts)
 * =========================================================================
 * Connects the DRAgNEt Cloudflare Worker (MCP + REST + OpenAPI) to the
 * deterministic archival retrieval backend running on Vigrid (via Cloudflare
 * Tunnel with separate service authentication).
 *
 * Strictly optional: if RETRIEVAL_SERVICE_URL / RETRIEVAL_API_KEY are unset or
 * Vigrid is offline, all existing DRAgNEt tools remain fully operational and
 * retrieval tools return graceful structured unavailability responses.
 *
 * Never writes to canonical D1 citations, targets, or runs.
 */

import type { Env } from './index';

export interface RetrievalEnv extends Env {
  RETRIEVAL_SERVICE_URL?: string;
  RETRIEVAL_API_KEY?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
}

export interface McpContentBlock {
  type: 'text' | 'image';
  text?: string;
  data?: string;
  mimeType?: string;
}

export interface RetrievalToolResult {
  data: Record<string, unknown>;
  mcpContent: McpContentBlock[];
  isError?: boolean;
}

const READ_META = { securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:read'] }] };
const WRITE_META = { securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:write'] }] };
const PROVIDER_ENUM = ['loc', 'internet_archive', 'wikimedia_commons'];
const ARTIFACT_ID_RE = /^[a-f0-9]{16,64}$/;

export const RETRIEVAL_TOOLS = [
  {
    name: 'search_archive',
    description:
      'Optional Vigrid backend: execute provider-native searches on Library of Congress / Chronicling America, Internet Archive, or Wikimedia Commons with historical date filters. Catalog dates returned are unverified metadata (Trap A).',
    inputSchema: {
      type: 'object',
      required: ['query'],
      additionalProperties: false,
      properties: {
        provider: {
          type: 'string',
          enum: PROVIDER_ENUM,
          description: 'Optional archive provider; omit to search all enabled providers.',
        },
        query: { type: 'string', minLength: 1, maxLength: 400, description: 'Search query terms.' },
        publication: { type: 'string', maxLength: 200, description: 'Optional newspaper or serial title.' },
        date_start: { type: 'string', description: 'Inclusive start date (YYYY or YYYY-MM-DD).' },
        date_end: { type: 'string', description: 'Inclusive end date (YYYY or YYYY-MM-DD).' },
        media_type: { type: 'string', description: 'Optional media type hint (newspaper, texts, image).' },
        limit: { type: 'integer', minimum: 1, maximum: 25, default: 10 },
        page: { type: 'integer', minimum: 1, maximum: 50, default: 1 },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: READ_META,
  },
  {
    name: 'fetch_archive_page',
    description:
      'Optional Vigrid backend: retrieve an individual newspaper or book page (including bounded single-page extraction from large PDFs) and return both provenance metadata and an inspectable page image. Never auto-promotes to verified evidence.',
    inputSchema: {
      type: 'object',
      required: ['provider', 'item_id'],
      additionalProperties: false,
      properties: {
        provider: { type: 'string', enum: PROVIDER_ENUM },
        item_id: { type: 'string', minLength: 1, maxLength: 400, description: 'Provider item/page ID or allowlisted archive URL.' },
        page_number: { type: 'integer', minimum: 1, maximum: 5000, default: 1 },
        source_url: { type: 'string', description: 'Optional explicit allowlisted source URL.' },
        image_format: { type: 'string', enum: ['webp', 'png'], default: 'webp' },
        max_dimension: { type: 'integer', minimum: 400, maximum: 3600, default: 1800 },
        include_image_base64: { type: 'boolean', default: true },
        pdf_dpi: { type: 'integer', minimum: 100, maximum: 300, default: 180 },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: READ_META,
  },
  {
    name: 'get_page_ocr',
    description:
      'Optional Vigrid backend: obtain existing archive OCR, PDF text layer, or optional local Tesseract OCR for a fetched page and index it in SQLite FTS5. OCR text is an unverified search aid only (Trap B).',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        artifact_id: { type: 'string', description: 'Artifact ID from fetch_archive_page.' },
        provider: { type: 'string', enum: PROVIDER_ENUM },
        item_id: { type: 'string', maxLength: 400 },
        page_number: { type: 'integer', minimum: 1, maximum: 5000, default: 1 },
        source_url: { type: 'string' },
        prefer_existing_ocr: { type: 'boolean', default: true },
        run_local_ocr_fallback: { type: 'boolean', default: true },
        force_retry: { type: 'boolean', default: false, description: 'Bypass cached OCR and re-run extraction.' },
        ocr_mode: {
          type: 'string',
          enum: ['auto', 'single_column', 'multi_column'],
          default: 'auto',
          description: 'Layout mode for local Tesseract OCR (auto segments dense broadsheet newspapers into columns).',
        },
        tesseract_psm: { type: 'integer', minimum: 1, maximum: 13, description: 'Optional explicit Tesseract --psm mode.' },
        preprocess: { type: 'boolean', default: true, description: 'Apply deterministic grayscale/contrast/sharpen preprocessing.' },
        max_chars: { type: 'integer', minimum: 500, maximum: 200000, default: 50000 },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: READ_META,
  },
  {
    name: 'search_ocr_variants',
    description:
      'Optional Vigrid backend: search retrieved OCR using DRAgNEt historical spelling/OCR variants, dirty-OCR regex, SQLite FTS5, and RapidFuzz fuzzy matching. All hits remain unverified_ocr_hit until scan inspection.',
    inputSchema: {
      type: 'object',
      required: ['headword'],
      additionalProperties: false,
      properties: {
        headword: { type: 'string', minLength: 2, maxLength: 120 },
        extra_variants: { type: 'array', items: { type: 'string' }, maxItems: 40 },
        ocr_id: { type: 'string' },
        artifact_id: { type: 'string' },
        provider: { type: 'string', enum: PROVIDER_ENUM },
        fuzzy_threshold: { type: 'integer', minimum: 60, maximum: 100, default: 82 },
        max_matches: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
        context_chars: { type: 'integer', minimum: 40, maximum: 400, default: 120 },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: READ_META,
  },
  {
    name: 'extract_scan_region',
    description:
      'Optional Vigrid backend: crop a readable page region or word strip from a cached page artifact (using normalized 0..1 or pixel coordinates) and return the cropped image for primary-ink verification.',
    inputSchema: {
      type: 'object',
      required: ['artifact_id', 'x', 'y', 'width', 'height'],
      additionalProperties: false,
      properties: {
        artifact_id: { type: 'string', minLength: 4, maxLength: 128 },
        x: { type: 'number', minimum: 0 },
        y: { type: 'number', minimum: 0 },
        width: { type: 'number', exclusiveMinimum: 0 },
        height: { type: 'number', exclusiveMinimum: 0 },
        normalized: { type: 'boolean', default: true },
        upscale: { type: 'number', minimum: 1, maximum: 3, default: 1 },
        enhance_contrast: { type: 'boolean', default: false },
        image_format: { type: 'string', enum: ['webp', 'png'], default: 'webp' },
        include_image_base64: { type: 'boolean', default: true },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: READ_META,
  },
  {
    name: 'get_retrieval_status',
    description:
      'Report health, cache usage, enabled providers, and recent job status of the optional Vigrid archival retrieval backend. Returns configured=false or status="offline" gracefully if Vigrid is unavailable.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: READ_META,
  },
  {
    name: 'request_source_access',
    description:
      'Optional Vigrid backend: record a historical source that requires human-assisted retrieval (subscription, paywall, institutional access, unindexed microfilm, or CAPTCHA) without bypassing access controls.',
    inputSchema: {
      type: 'object',
      required: ['publication', 'date_text', 'access_barrier', 'reason'],
      additionalProperties: false,
      properties: {
        publication: { type: 'string', minLength: 1, maxLength: 300 },
        date_text: { type: 'string', minLength: 1, maxLength: 100 },
        page_reference: { type: 'string', maxLength: 100 },
        headword: { type: 'string', maxLength: 120 },
        provider_attempted: { type: 'string', maxLength: 100 },
        source_url: { type: 'string', maxLength: 1000 },
        access_barrier: {
          type: 'string',
          enum: [
            'subscription_or_paywall',
            'institutional_access_required',
            'not_digitized_in_open_archives',
            'rights_or_embargo_restricted',
            'captcha_or_bot_gate',
            'other',
          ],
        },
        reason: { type: 'string', minLength: 5, maxLength: 2000 },
        requested_by: { type: 'string', maxLength: 150 },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: WRITE_META,
  },
];

const TOOL_ROUTE_MAP: Record<string, { method: 'GET' | 'POST'; path: string }> = {
  search_archive: { method: 'POST', path: '/v1/search' },
  fetch_archive_page: { method: 'POST', path: '/v1/pages/fetch' },
  get_page_ocr: { method: 'POST', path: '/v1/pages/ocr' },
  search_ocr_variants: { method: 'POST', path: '/v1/ocr/search-variants' },
  extract_scan_region: { method: 'POST', path: '/v1/scans/extract-region' },
  get_retrieval_status: { method: 'GET', path: '/v1/status' },
  request_source_access: { method: 'POST', path: '/v1/source-access-requests' },
};

export function isRetrievalTool(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(TOOL_ROUTE_MAP, name);
}

function resolveBackendConfig(env: RetrievalEnv): { baseUrl: string; apiKey: string; cfClientId?: string; cfClientSecret?: string } | null {
  const baseUrl = (env.RETRIEVAL_SERVICE_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (env.RETRIEVAL_API_KEY || '').trim();
  if (!baseUrl || !apiKey) return null;
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    return null;
  }
  return {
    baseUrl,
    apiKey,
    cfClientId: (env.CF_ACCESS_CLIENT_ID || '').trim() || undefined,
    cfClientSecret: (env.CF_ACCESS_CLIENT_SECRET || '').trim() || undefined,
  };
}

function buildBackendHeaders(cfg: { apiKey: string; cfClientId?: string; cfClientSecret?: string }, json = true): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Retrieval-Token': cfg.apiKey,
    Accept: json ? 'application/json' : '*/*',
  };
  if (json) headers['Content-Type'] = 'application/json';
  if (cfg.cfClientId && cfg.cfClientSecret) {
    headers['CF-Access-Client-Id'] = cfg.cfClientId;
    headers['CF-Access-Client-Secret'] = cfg.cfClientSecret;
  }
  return headers;
}

function rewriteArtifactPath(data: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...data };
  if (typeof copy.artifact_path_url === 'string' && copy.artifact_path_url.startsWith('/v1/artifacts/')) {
    copy.artifact_path_url = `/api/v1/retrieval/artifacts/${copy.artifact_path_url.slice('/v1/artifacts/'.length)}`;
  }
  return copy;
}

export async function dispatchRetrievalTool(
  name: string,
  args: Record<string, unknown>,
  env: RetrievalEnv,
  fetchImpl: typeof fetch = fetch
): Promise<RetrievalToolResult> {
  const route = TOOL_ROUTE_MAP[name];
  if (!route) {
    throw new Error(`Unknown archival retrieval tool '${name}'.`);
  }

  const cfg = resolveBackendConfig(env);
  if (!cfg) {
    const payload = {
      ok: false,
      configured: false,
      status: 'unconfigured',
      message:
        'Optional Vigrid archival retrieval backend is not configured on this Worker (RETRIEVAL_SERVICE_URL / RETRIEVAL_API_KEY unset). Existing DRAgNEt tools remain fully operational.',
    };
    return {
      data: payload,
      mcpContent: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      isError: name !== 'get_retrieval_status',
    };
  }

  const targetUrl = `${cfg.baseUrl}${route.path}`;
  let resp: Response;
  try {
    resp = await fetchImpl(targetUrl, {
      method: route.method,
      headers: buildBackendHeaders(cfg, true),
      body: route.method === 'POST' ? JSON.stringify(args || {}) : undefined,
      signal: AbortSignal.timeout(45_000),
    });
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    const payload = {
      ok: false,
      configured: true,
      status: 'offline',
      message: `Vigrid archival retrieval backend is currently unreachable (${detail}). Existing DRAgNEt tools remain operational.`,
    };
    return {
      data: payload,
      mcpContent: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      isError: name !== 'get_retrieval_status',
    };
  }

  // Cloudflare Tunnel offline / bad gateway status codes
  if (resp.status === 502 || resp.status === 503 || resp.status === 522 || resp.status === 524 || resp.status === 530) {
    const payload = {
      ok: false,
      configured: true,
      status: 'offline',
      upstream_status: resp.status,
      message: `Vigrid archival retrieval backend returned HTTP ${resp.status} (service offline or tunnel disconnected). Existing DRAgNEt tools remain operational.`,
    };
    return {
      data: payload,
      mcpContent: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      isError: name !== 'get_retrieval_status',
    };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = (await resp.json()) as Record<string, unknown>;
  } catch {
    parsed = { ok: false, error: `Unexpected non-JSON response (HTTP ${resp.status}) from retrieval backend.` };
  }

  if (!resp.ok) {
    const errPayload = {
      ok: false,
      status: 'backend_error',
      upstream_status: resp.status,
      ...parsed,
    };
    return {
      data: errPayload,
      mcpContent: [{ type: 'text', text: JSON.stringify(errPayload, null, 2) }],
      isError: true,
    };
  }

  const normalized = rewriteArtifactPath(parsed);

  // For image-bearing responses, emit native MCP image content block so AI agents visually inspect the scan
  // and omit the duplicated base64 blob from the sibling JSON text block.
  const b64 = typeof normalized.image_base64 === 'string' && normalized.image_base64.length > 0 ? normalized.image_base64 : null;
  const mime = typeof normalized.image_mime_type === 'string' ? normalized.image_mime_type : 'image/webp';
  const mcpContent: McpContentBlock[] = [];
  if (b64) {
    const textMeta = { ...normalized };
    delete textMeta.image_base64;
    textMeta.image_attached_as_mcp_content = true;
    mcpContent.push({ type: 'text', text: JSON.stringify(textMeta, null, 2) });
    mcpContent.push({ type: 'image', data: b64, mimeType: mime });
  } else {
    mcpContent.push({ type: 'text', text: JSON.stringify(normalized, null, 2) });
  }

  return { data: normalized, mcpContent, isError: false };
}

export async function proxyRetrievalArtifact(
  artifactId: string,
  env: RetrievalEnv,
  corsHeaders: Record<string, string>,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const cleanId = artifactId.trim().toLowerCase();
  if (!ARTIFACT_ID_RE.test(cleanId)) {
    return new Response(JSON.stringify({ error: 'Invalid artifact_id format.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
    });
  }
  const cfg = resolveBackendConfig(env);
  if (!cfg) {
    return new Response(
      JSON.stringify({ ok: false, configured: false, status: 'unconfigured', error: 'Archival retrieval backend is not configured.' }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders } }
    );
  }
  try {
    const resp = await fetchImpl(`${cfg.baseUrl}/v1/artifacts/${cleanId}`, {
      method: 'GET',
      headers: buildBackendHeaders(cfg, false),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok) {
      return new Response(JSON.stringify({ error: `Artifact unavailable (HTTP ${resp.status}).` }), {
        status: resp.status === 404 ? 404 : 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
      });
    }
    const headers = new Headers(corsHeaders);
    headers.set('Content-Type', resp.headers.get('Content-Type') || 'image/webp');
    headers.set('Cache-Control', 'private, max-age=3600');
    const sha = resp.headers.get('X-Content-SHA256');
    if (sha) headers.set('X-Content-SHA256', sha);
    return new Response(resp.body, { status: 200, headers });
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ ok: false, status: 'offline', error: `Retrieval backend offline: ${detail}` }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
    });
  }
}

export function buildRetrievalOpenApiPaths(): Record<string, unknown> {
  return {
    '/retrieval/status': {
      get: {
        operationId: 'getRetrievalStatus',
        summary: 'Report health, cache usage, and provider status of the optional Vigrid archival retrieval backend.',
        'x-openai-isConsequential': false,
        responses: { '200': { description: 'Backend status or graceful offline/unconfigured report' } },
      },
    },
    '/retrieval/search': {
      post: {
        operationId: 'searchArchive',
        summary: 'Search LoC / Chronicling America, Internet Archive, or Wikimedia Commons with historical date filters.',
        'x-openai-isConsequential': false,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: RETRIEVAL_TOOLS.find((t) => t.name === 'search_archive')!.inputSchema,
            },
          },
        },
        responses: { '200': { description: 'Archive search results with unverified catalog metadata' } },
      },
    },
    '/retrieval/pages/fetch': {
      post: {
        operationId: 'fetchArchivePage',
        summary: 'Retrieve an individual historical newspaper or book page (with bounded PDF extraction) and provenance.',
        'x-openai-isConsequential': false,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: RETRIEVAL_TOOLS.find((t) => t.name === 'fetch_archive_page')!.inputSchema,
            },
          },
        },
        responses: { '200': { description: 'Page artifact metadata, provenance, and bounded image' } },
      },
    },
    '/retrieval/pages/ocr': {
      post: {
        operationId: 'getPageOcr',
        summary: 'Obtain archive OCR, PDF text layer, or local Tesseract OCR for a historical page.',
        'x-openai-isConsequential': false,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: RETRIEVAL_TOOLS.find((t) => t.name === 'get_page_ocr')!.inputSchema,
            },
          },
        },
        responses: { '200': { description: 'Unverified OCR text indexed in SQLite FTS5' } },
      },
    },
    '/retrieval/ocr/search-variants': {
      post: {
        operationId: 'searchOcrVariants',
        summary: 'Search retrieved OCR using DRAgNEt spelling variants, dirty-OCR regex, FTS5, and RapidFuzz.',
        'x-openai-isConsequential': false,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: RETRIEVAL_TOOLS.find((t) => t.name === 'search_ocr_variants')!.inputSchema,
            },
          },
        },
        responses: { '200': { description: 'Unverified OCR variant matches with surrounding snippets' } },
      },
    },
    '/retrieval/scans/extract-region': {
      post: {
        operationId: 'extractScanRegion',
        summary: 'Crop a readable page region or word strip from a cached archival scan.',
        'x-openai-isConsequential': false,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: RETRIEVAL_TOOLS.find((t) => t.name === 'extract_scan_region')!.inputSchema,
            },
          },
        },
        responses: { '200': { description: 'Cropped scan metadata and bounded image' } },
      },
    },
    '/retrieval/source-access-requests': {
      post: {
        operationId: 'requestSourceAccess',
        summary: 'Record an archival source requiring human-assisted retrieval (paywall, subscription, or institutional access).',
        'x-openai-isConsequential': true,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: RETRIEVAL_TOOLS.find((t) => t.name === 'request_source_access')!.inputSchema,
            },
          },
        },
        responses: { '200': { description: 'Recorded human-assisted retrieval request' } },
      },
    },
    '/retrieval/artifacts/{artifact_id}': {
      get: {
        operationId: 'getRetrievalArtifact',
        summary: 'Stream raw cached WebP/PNG page or crop image bytes from the Vigrid retrieval backend.',
        'x-openai-isConsequential': false,
        parameters: [{ name: 'artifact_id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Raw WebP or PNG image bytes' } },
      },
    },
  };
}
