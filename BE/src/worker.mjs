import http from 'node:http';
import { Hono } from 'hono';
import expressApp from '../app.js';
import db from '../common/db.js';
import CheckinModel from '../models/checkin.model.js';
import DangkygoitapModel from '../models/dangkygoitap.model.js';
import runtimeEnv from '../common/runtime-env.js';

const { runWithWorkerContext, closeRequestPools } = runtimeEnv;

function buildVirtualRequest(webRequest, bodyBuffer) {
  const url = new URL(webRequest.url);
  const reqPath = `${url.pathname}${url.search}`;

  const lowerHeaders = {};
  webRequest.headers.forEach((value, key) => {
    const lowerKey = key.toLowerCase();
    lowerHeaders[lowerKey] = value;
  });
  if (bodyBuffer && bodyBuffer.byteLength > 0 && !lowerHeaders['content-length']) {
    lowerHeaders['content-length'] = String(bodyBuffer.byteLength);
  }

  const clientIp =
    lowerHeaders['cf-connecting-ip'] ||
    (lowerHeaders['x-forwarded-for'] ? lowerHeaders['x-forwarded-for'].split(',')[0].trim() : '') ||
    '0.0.0.0';

  const socket = {
    remoteAddress: clientIp,
    destroyed: false,
    destroy() {
      this.destroyed = true;
    },
  };

  const req = new http.IncomingMessage(socket);
  req.method = webRequest.method.toUpperCase();
  req.url = reqPath;
  req.originalUrl = reqPath;
  req.headers = lowerHeaders;
  req.httpVersion = '1.1';
  req.httpVersionMajor = 1;
  req.httpVersionMinor = 1;
  Object.defineProperty(req, 'ip', { value: clientIp, configurable: true, writable: true });
  if (!req.socket) {
    Object.defineProperty(req, 'socket', { value: socket, configurable: true, writable: true });
  }
  if (!req.connection) {
    Object.defineProperty(req, 'connection', { value: socket, configurable: true, writable: true });
  }
  req.get = function get(name) {
    return this.headers[String(name).toLowerCase()];
  };
  req.header = function header(name) {
    return this.get(name);
  };

  if (bodyBuffer && bodyBuffer.byteLength > 0) {
    req.push(bodyBuffer);
  }
  try {
    req.complete = true;
  } catch {
    Object.defineProperty(req, 'complete', { value: true, configurable: true, writable: true });
  }
  req.push(null);
  return req;
}

async function dispatchExpress(appInstance, webRequest) {
  const method = webRequest.method.toUpperCase();
  const hasBody = !['GET', 'HEAD'].includes(method) && webRequest.body !== null;
  const bodyBuffer = hasBody ? Buffer.from(await webRequest.arrayBuffer()) : null;

  return new Promise((resolve, reject) => {
    const req = buildVirtualRequest(webRequest, bodyBuffer);
    const res = new http.ServerResponse(req);
    const chunks = [];
    let resolved = false;

    const finalize = (cb) => {
      if (resolved) return;
      resolved = true;
      const status = res.statusCode || 200;
      const outHeaders = new Headers();
      const rawHeaders = res.getHeaders();
      for (const [key, val] of Object.entries(rawHeaders)) {
        if (val === undefined) continue;
        if (Array.isArray(val)) {
          for (const item of val) outHeaders.append(key, String(item));
        } else {
          outHeaders.set(key, String(val));
        }
      }
      const noBodyStatus = status === 204 || status === 304 || method === 'HEAD';
      const payload = noBodyStatus ? null : Buffer.concat(chunks);
      resolve(new Response(payload, { status, headers: outHeaders }));
      if (typeof cb === 'function') cb();
    };

    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
      }
      if (typeof encoding === 'function') encoding();
      else if (typeof cb === 'function') cb();
      return true;
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
      }
      finalize(typeof encoding === 'function' ? encoding : cb);
      return res;
    };

    try {
      appInstance(req, res, (err) => {
        if (err) return reject(err);
        finalize();
      });
    } catch (error) {
      reject(error);
    }
  });
}

function applyMediaCorsHeaders(headers, webRequest, env) {
  const configured = String(env?.CORS_ORIGINS || '*').trim() || '*';
  const origins = configured
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const requestOrigin = webRequest?.headers?.get('origin');
  if (origins.includes('*')) {
    headers.set('access-control-allow-origin', '*');
  } else if (requestOrigin && origins.includes(requestOrigin)) {
    headers.set('access-control-allow-origin', requestOrigin);
    headers.set('vary', 'Origin');
  }
}

function createWorkerApp({ appInstance = expressApp } = {}) {
  const hono = new Hono();

  hono.get('/uploads/:folder/:filename', async (c) => {
    const bucket = c.env?.MEDIA_BUCKET;
    const folder = c.req.param('folder');
    const filename = c.req.param('filename');
    if (
      bucket &&
      ['pt', 'members', 'products', 'equipment'].includes(folder) &&
      /^[a-zA-Z0-9_.-]+\.(?:jpe?g|png|webp)$/i.test(filename)
    ) {
      const object = await bucket.get(`${folder}/${filename}`);
      if (object) {
        const headers = new Headers();
        if (typeof object.writeHttpMetadata === 'function') {
          object.writeHttpMetadata(headers);
        }
        if (!headers.get('content-type')) {
          const ext = filename.split('.').pop()?.toLowerCase();
          headers.set('content-type', ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
        }
        headers.set('x-content-type-options', 'nosniff');
        headers.set('cache-control', 'public, max-age=31536000, immutable');
        applyMediaCorsHeaders(headers, c.req.raw, c.env);
        if (object.httpEtag) headers.set('etag', object.httpEtag);
        return new Response(object.body, { status: 200, headers });
      }
    }
    return dispatchExpress(appInstance, c.req.raw);
  });

  hono.all('*', async (c) => dispatchExpress(appInstance, c.req.raw));

  return hono;
}

const workerHono = createWorkerApp();

async function runMaintenanceTasks() {
  const callModel = (fn) =>
    new Promise((resolve, reject) => {
      fn((err, result) => (err ? reject(err) : resolve(result)));
    });

  const results = await Promise.allSettled([
    callModel((cb) => CheckinModel.closeStalePreviousDays(cb)),
    callModel((cb) => DangkygoitapModel.expireElapsedSubscriptions(cb)),
    db.promise().query('DELETE FROM revoked_tokens WHERE "ExpiresAt" <= NOW()'),
  ]);
  return results;
}

export { createWorkerApp, dispatchExpress, runMaintenanceTasks };

export default {
  async fetch(request, env, ctx) {
    return runWithWorkerContext(env, ctx, async () => {
      try {
        return await workerHono.fetch(request, env, ctx);
      } finally {
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(closeRequestPools());
        } else {
          await closeRequestPools();
        }
      }
    });
  },

  async scheduled(_controller, env, ctx) {
    const job = runWithWorkerContext(env, ctx, async () => {
      try {
        return await runMaintenanceTasks();
      } finally {
        await closeRequestPools();
      }
    });
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(job);
    }
    return job;
  },
};
