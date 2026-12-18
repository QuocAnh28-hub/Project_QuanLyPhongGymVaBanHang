#!/usr/bin/env node
/**
 * End-to-end smoke check for QA-Gym Cloudflare Workers + Cloudflare Pages deployment.
 * Usage:
 *   node BE/scripts/smoke-live.mjs --api https://api.qagym.vn --web https://qa-gym.pages.dev --origin https://qa-gym.pages.dev
 */

function normalizeBaseUrl(rawUrl) {
  return String(rawUrl || '').trim().replace(/\/+$/, '');
}

export function parseSmokeArgs(argv = []) {
  const parsed = {
    apiUrl: process.env.SMOKE_API_URL || '',
    webUrl: process.env.SMOKE_WEB_URL || '',
    mobileUrl: process.env.SMOKE_MOBILE_URL || '',
    origin: process.env.SMOKE_CORS_ORIGIN || '',
    mediaUrl: process.env.SMOKE_MEDIA_URL || '',
    token: process.env.SMOKE_BEARER_TOKEN || '',
    allowDegradedDb: false,
    timeoutMs: 12000,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if ((arg === '--api' || arg === '-a') && next) {
      parsed.apiUrl = next;
      i += 1;
    } else if ((arg === '--web' || arg === '-w') && next) {
      parsed.webUrl = next;
      i += 1;
    } else if ((arg === '--mobile' || arg === '-p') && next) {
      parsed.mobileUrl = next;
      i += 1;
    } else if ((arg === '--origin' || arg === '-o') && next) {
      parsed.origin = next;
      i += 1;
    } else if ((arg === '--media' || arg === '-m') && next) {
      parsed.mediaUrl = next;
      i += 1;
    } else if ((arg === '--token' || arg === '-t') && next) {
      parsed.token = next;
      i += 1;
    } else if (arg === '--allow-degraded-db') {
      parsed.allowDegradedDb = true;
    } else if (arg === '--timeout' && next) {
      const ms = Number(next);
      if (Number.isFinite(ms) && ms > 0) parsed.timeoutMs = ms;
      i += 1;
    }
  }

  parsed.apiUrl = normalizeBaseUrl(parsed.apiUrl);
  parsed.webUrl = normalizeBaseUrl(parsed.webUrl);
  parsed.mobileUrl = normalizeBaseUrl(parsed.mobileUrl);
  parsed.origin = normalizeBaseUrl(parsed.origin || parsed.webUrl || parsed.mobileUrl);
  parsed.mediaUrl = String(parsed.mediaUrl || '').trim();
  parsed.token = String(parsed.token || '').trim();
  return parsed;
}

async function fetchJsonOrText(fetchFn, url, init = {}, timeoutMs = 12000) {
  const signal =
    init.signal ||
    (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined);
  const res = await fetchFn(url, { ...init, signal });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, text, json };
}

export async function runSmokeChecks({
  apiUrl,
  webUrl = '',
  mobileUrl = '',
  origin = '',
  mediaUrl = '',
  token = '',
  allowDegradedDb = false,
  timeoutMs = 12000,
  fetchFn = globalThis.fetch,
} = {}) {
  const baseApi = normalizeBaseUrl(apiUrl);
  const baseWeb = normalizeBaseUrl(webUrl);
  const baseMobile = normalizeBaseUrl(mobileUrl);
  const corsOrigin = normalizeBaseUrl(origin || baseWeb || baseMobile);
  if (!baseApi && !baseWeb && !baseMobile) {
    throw new Error('Cần truyền ít nhất --api <url>, --web <url> hoặc --mobile <url> để chạy smoke test.');
  }
  if (typeof fetchFn !== 'function') {
    throw new Error('Global fetch không khả dụng.');
  }

  const results = [];
  const check = async (name, fn) => {
    const startedAt = Date.now();
    try {
      const detail = await fn();
      results.push({ name, ok: true, durationMs: Date.now() - startedAt, detail });
    } catch (error) {
      results.push({
        name,
        ok: false,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  if (baseApi) {
    await check('API root', async () => {
      const { res, json } = await fetchJsonOrText(fetchFn, `${baseApi}/`, {}, timeoutMs);
      if (res.status !== 200 || json?.health !== '/health') {
        throw new Error(`Expected 200 with health=/health, got ${res.status}`);
      }
      return '200 OK';
    });

    await check('API /health + database', async () => {
      const { res, json } = await fetchJsonOrText(fetchFn, `${baseApi}/health`, {}, timeoutMs);
      const degradedAllowed = allowDegradedDb && res.status === 503 && json?.api === 'ok';
      if (!(res.status === 200 && json?.status === 'ok' && json?.database === 'ok') && !degradedAllowed) {
        throw new Error(`Health check failed (${res.status}): ${JSON.stringify(json)}`);
      }
      return `${res.status} (${json?.database || 'unknown'})`;
    });

    if (corsOrigin) {
      await check('API CORS preflight', async () => {
        const res = await fetchFn(`${baseApi}/auth/admin/login`, {
          method: 'OPTIONS',
          headers: {
            Origin: corsOrigin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'Content-Type,Authorization',
          },
          signal:
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(timeoutMs)
              : undefined,
        });
        const allowOrigin = res.headers.get('access-control-allow-origin');
        if (![200, 204].includes(res.status) || (allowOrigin !== '*' && allowOrigin !== corsOrigin)) {
          throw new Error(`CORS preflight rejected (${res.status}, allow-origin=${allowOrigin})`);
        }
        return `${res.status} (${allowOrigin})`;
      });
    }

    await check('Public active equipment (/maytap/active)', async () => {
      const { res, json } = await fetchJsonOrText(fetchFn, `${baseApi}/maytap/active`, {}, timeoutMs);
      const validShape = Array.isArray(json) || Array.isArray(json?.data);
      if (res.status !== 200 || !validShape) {
        throw new Error(`Expected 200 array payload, got ${res.status}`);
      }
      const count = Array.isArray(json) ? json.length : json.data.length;
      return `200 (${count} items)`;
    });

    await check('Auth guard (/auth/me rejects unauthenticated)', async () => {
      const { res } = await fetchJsonOrText(fetchFn, `${baseApi}/auth/me`, {}, timeoutMs);
      if (res.status !== 401) {
        throw new Error(`Expected 401 for missing bearer token, got ${res.status}`);
      }
      return '401 Unauthorized';
    });

    await check('Protected route guard (/goitap/active rejects unauthenticated)', async () => {
      const { res } = await fetchJsonOrText(fetchFn, `${baseApi}/goitap/active`, {}, timeoutMs);
      if (res.status !== 401) {
        throw new Error(`Expected 401 for protected endpoint, got ${res.status}`);
      }
      return '401 Unauthorized';
    });

    if (token) {
      for (const [label, endpoint] of [
        ['Authenticated packages (/goitap/active)', '/goitap/active'],
        ['Authenticated products (/sanpham)', '/sanpham'],
        ['Authenticated trainers (/pt/active)', '/pt/active'],
      ]) {
        await check(label, async () => {
          const { res, json } = await fetchJsonOrText(
            fetchFn,
            `${baseApi}${endpoint}`,
            { headers: { Authorization: `Bearer ${token}` } },
            timeoutMs,
          );
          const validShape = Array.isArray(json) || Array.isArray(json?.data);
          if (res.status !== 200 || !validShape) {
            throw new Error(`Expected 200 array payload, got ${res.status}`);
          }
          const count = Array.isArray(json) ? json.length : json.data.length;
          return `200 (${count} items)`;
        });
      }
    }
  }

  if (baseWeb) {
    await check('Website root HTML + security headers', async () => {
      const { res, text } = await fetchJsonOrText(fetchFn, `${baseWeb}/`, {}, timeoutMs);
      if (res.status !== 200 || !/<html/i.test(text) || !/<div id="root"/i.test(text)) {
        throw new Error(`Unexpected Website root response (${res.status})`);
      }
      const nosniff = res.headers.get('x-content-type-options');
      if (nosniff && nosniff.toLowerCase() !== 'nosniff') {
        throw new Error(`Unexpected x-content-type-options header: ${nosniff}`);
      }
      return '200 HTML';
    });

    await check('Website SPA fallback (/checkin-live)', async () => {
      const { res, text } = await fetchJsonOrText(fetchFn, `${baseWeb}/checkin-live`, {}, timeoutMs);
      if (res.status !== 200 || !/<div id="root"/i.test(text)) {
        throw new Error(`SPA fallback returned ${res.status}`);
      }
      return '200 SPA fallback';
    });

    await check('Website static face-models manifest', async () => {
      const { res, json } = await fetchJsonOrText(
        fetchFn,
        `${baseWeb}/face-models/tiny_face_detector_model-weights_manifest.json`,
        {},
        timeoutMs,
      );
      if (res.status !== 200 || !Array.isArray(json)) {
        throw new Error(`Face model manifest failed (${res.status})`);
      }
      return `200 (${json.length} manifest groups)`;
    });
  }

  if (baseMobile) {
    await check('Mobile PWA root HTML + security headers', async () => {
      const { res, text } = await fetchJsonOrText(fetchFn, `${baseMobile}/`, {}, timeoutMs);
      if (res.status !== 200 || !/<html/i.test(text) || !/<div id="root"/i.test(text)) {
        throw new Error(`Unexpected Mobile PWA root response (${res.status})`);
      }
      return '200 HTML';
    });

    await check('Mobile PWA manifest & Service Worker', async () => {
      const [{ res: manifestRes, json: manifest }, { res: swRes, text: swText }] = await Promise.all([
        fetchJsonOrText(fetchFn, `${baseMobile}/manifest.webmanifest`, {}, timeoutMs),
        fetchJsonOrText(fetchFn, `${baseMobile}/sw.js`, {}, timeoutMs),
      ]);
      if (manifestRes.status !== 200 || !manifest?.name || !Array.isArray(manifest?.icons)) {
        throw new Error(`Invalid Mobile PWA manifest (${manifestRes.status})`);
      }
      if (swRes.status !== 200 || !/addEventListener\(['"]fetch['"]/.test(swText)) {
        throw new Error(`Invalid Mobile PWA Service Worker (${swRes.status})`);
      }
      return '200 manifest + sw.js';
    });

    if (baseApi) {
      await check('Mobile PWA CORS preflight', async () => {
        const res = await fetchFn(`${baseApi}/auth/login`, {
          method: 'OPTIONS',
          headers: {
            Origin: baseMobile,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'Content-Type,Authorization',
          },
          signal:
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(timeoutMs)
              : undefined,
        });
        const allowOrigin = res.headers.get('access-control-allow-origin');
        if (![200, 204].includes(res.status) || (allowOrigin !== '*' && allowOrigin !== baseMobile)) {
          throw new Error(`Mobile CORS preflight rejected (${res.status}, allow-origin=${allowOrigin})`);
        }
        return `${res.status} (${allowOrigin})`;
      });
    }
  }

  if (mediaUrl) {
    await check('Media CDN asset', async () => {
      const res = await fetchFn(mediaUrl, {
        method: 'GET',
        signal:
          typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? AbortSignal.timeout(timeoutMs)
            : undefined,
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.status !== 200 || !/^image\//i.test(contentType)) {
        throw new Error(`Unexpected media response (${res.status}, content-type=${contentType})`);
      }
      return `200 (${contentType})`;
    });
  }

  const passed = results.filter((item) => item.ok).length;
  const failed = results.filter((item) => !item.ok).length;
  return { ok: failed === 0, passed, failed, total: results.length, results };
}

async function main() {
  const args = parseSmokeArgs(process.argv.slice(2));
  if (!args.apiUrl && !args.webUrl && !args.mobileUrl) {
    console.log(
      'Usage: node BE/scripts/smoke-live.mjs --api <WORKER_URL> [--web <PAGES_URL>] [--mobile <MOBILE_PWA_URL>] [--origin <CORS_ORIGIN>] [--media <IMAGE_URL>] [--allow-degraded-db]',
    );
    process.exit(1);
  }
  const summary = await runSmokeChecks(args);
  for (const item of summary.results) {
    const badge = item.ok ? 'PASS' : 'FAIL';
    const info = item.ok ? item.detail : item.error;
    console.log(`[${badge}] ${item.name} (${item.durationMs}ms) -> ${info}`);
  }
  console.log(`\nSummary: ${summary.passed}/${summary.total} passed, ${summary.failed} failed`);
  process.exit(summary.ok ? 0 : 1);
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isCli) {
  main().catch((error) => {
    console.error('Smoke check error:', error?.message || error);
    process.exit(1);
  });
}
