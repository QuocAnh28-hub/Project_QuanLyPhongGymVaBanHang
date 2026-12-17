const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { getMergedEnv, getBinding } = require('./runtime-env');

const UPLOADS_ROOT = typeof __dirname === 'string'
  ? path.resolve(__dirname, '..', 'uploads')
  : '/uploads';
const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};
const EXT_TO_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function detectImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    if (Buffer.isBuffer(buffer) && buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
      return 'image/jpeg';
    }
    if (Buffer.isBuffer(buffer) && buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      return 'image/png';
    }
    return null;
  }
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function isValidImageBuffer(buffer, mimetype) {
  const detected = detectImageMime(buffer);
  return Boolean(detected && detected === mimetype);
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(value).digest();
}

function normalizeObjectKey(keyOrPath) {
  const clean = String(keyOrPath || '')
    .trim()
    .replace(/^\/+/, '')
    .replace(/^uploads\/+/i, '');
  if (!clean || clean.includes('..') || clean.includes('\\')) {
    throw Object.assign(new Error('Key lưu trữ ảnh không hợp lệ.'), { status: 400, code: 'INVALID_MEDIA_KEY' });
  }
  return clean;
}

function encodeObjectKey(key) {
  return normalizeObjectKey(key)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function resolveStorageProvider(env = getMergedEnv(), r2Bucket = getBinding('MEDIA_BUCKET')) {
  const explicit = String(env.MEDIA_STORAGE_DRIVER || '').trim().toLowerCase();
  if (['r2', 'supabase', 'local'].includes(explicit)) {
    return explicit;
  }
  if (r2Bucket && String(env.MEDIA_PUBLIC_BASE_URL || env.R2_PUBLIC_URL || '').trim()) {
    return 'r2';
  }
  if (env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET) {
    return 'r2';
  }
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && String(env.SUPABASE_STORAGE_ENABLED || 'true').toLowerCase() !== 'false') {
    return 'supabase';
  }
  return 'local';
}

function resolveCloudPublicBase(env = getMergedEnv()) {
  const explicit = String(env.MEDIA_PUBLIC_BASE_URL || env.R2_PUBLIC_URL || env.SUPABASE_STORAGE_PUBLIC_URL || '').trim();
  if (explicit) {
    return explicit.replace(/\/+$/, '');
  }
  const supabaseUrl = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const bucket = String(env.SUPABASE_STORAGE_BUCKET || env.MEDIA_BUCKET || 'qa-gym-media').trim();
  if (supabaseUrl && bucket) {
    return `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}`;
  }
  return '';
}

function resolveLegacyUploadUrl(uploadPath, env = getMergedEnv()) {
  const value = String(uploadPath || '').trim();
  if (!value.startsWith('/uploads/')) return null;
  const publicBase = resolveCloudPublicBase(env);
  if (!publicBase) return null;
  const key = normalizeObjectKey(value);
  return `${publicBase}/${encodeObjectKey(key)}`;
}

function signAwsV4Request({
  method,
  url,
  body = Buffer.alloc(0),
  headers = {},
  accessKeyId,
  secretAccessKey,
  region = 'auto',
  service = 's3',
  now = new Date(),
}) {
  const parsed = typeof url === 'string' ? new URL(url) : url;
  const iso = now.toISOString();
  const amzDate = iso.replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);

  const normalizedHeaders = new Map();
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) {
      normalizedHeaders.set(k.toLowerCase(), String(v).trim());
    }
  }
  normalizedHeaders.set('host', parsed.host);
  normalizedHeaders.set('x-amz-content-sha256', payloadHash);
  normalizedHeaders.set('x-amz-date', amzDate);

  const sortedKeys = [...normalizedHeaders.keys()].sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${normalizedHeaders.get(k)}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const queryPairs = [...parsed.searchParams.entries()]
    .map(([k, v]) => [encodeURIComponent(k), encodeURIComponent(v)])
    .sort(([ka, va], [kb, vb]) => (ka === kb ? va.localeCompare(vb) : ka.localeCompare(kb)));
  const canonicalQuery = queryPairs.map(([k, v]) => `${k}=${v}`).join('&');

  const canonicalRequest = [
    method.toUpperCase(),
    parsed.pathname || '/',
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const finalHeaders = {};
  for (const [k, v] of normalizedHeaders.entries()) {
    finalHeaders[k] = v;
  }
  finalHeaders.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { url: parsed.href, headers: finalHeaders, signature, amzDate };
}

function resolveR2Config(env = getMergedEnv()) {
  const accountId = String(env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = String(env.R2_BUCKET || env.MEDIA_BUCKET || '').trim();
  const endpoint = String(env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')).trim().replace(/\/+$/, '');
  const publicBase = String(env.MEDIA_PUBLIC_BASE_URL || env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    throw Object.assign(new Error('Thiếu cấu hình Cloudflare R2 (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET).'), {
      status: 503,
      code: 'R2_NOT_CONFIGURED',
    });
  }
  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint, publicBase };
}

function resolveSupabaseConfig(env = getMergedEnv()) {
  const supabaseUrl = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const bucket = String(env.SUPABASE_STORAGE_BUCKET || env.MEDIA_BUCKET || 'qa-gym-media').trim();
  const explicitPublic = String(env.MEDIA_PUBLIC_BASE_URL || env.SUPABASE_STORAGE_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (!supabaseUrl || !serviceKey) {
    throw Object.assign(new Error('Thiếu cấu hình Supabase Storage (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).'), {
      status: 503,
      code: 'SUPABASE_STORAGE_NOT_CONFIGURED',
    });
  }
  return {
    supabaseUrl,
    serviceKey,
    bucket,
    publicBase: explicitPublic || `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}`,
  };
}

async function uploadToR2({ key, buffer, contentType }, { env = getMergedEnv(), fetchImpl = fetch, now = new Date(), r2Bucket = getBinding('MEDIA_BUCKET') } = {}) {
  const encodedKey = encodeObjectKey(key);
  const publicBase = String(env.MEDIA_PUBLIC_BASE_URL || env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  if (r2Bucket && typeof r2Bucket.put === 'function') {
    if (!publicBase) {
      throw Object.assign(new Error('Thiếu cấu hình R2_PUBLIC_URL hoặc MEDIA_PUBLIC_BASE_URL để trả về link ảnh công khai.'), {
        status: 503,
        code: 'R2_PUBLIC_URL_MISSING',
      });
    }
    await r2Bucket.put(key, buffer, {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
    const publicUrl = `${publicBase}/${encodedKey}`;
    return { storage: 'r2', bucket: env.R2_BUCKET || 'MEDIA_BUCKET', key, path: publicUrl, url: publicUrl };
  }

  const cfg = resolveR2Config(env);
  if (!cfg.publicBase) {
    throw Object.assign(new Error('Thiếu cấu hình R2_PUBLIC_URL hoặc MEDIA_PUBLIC_BASE_URL để trả về link ảnh công khai.'), {
      status: 503,
      code: 'R2_PUBLIC_URL_MISSING',
    });
  }
  const signed = signAwsV4Request({
    method: 'PUT',
    url: `${cfg.endpoint}/${encodeURIComponent(cfg.bucket)}/${encodedKey}`,
    body: buffer,
    headers: {
      'content-type': contentType,
      'cache-control': 'public, max-age=31536000, immutable',
    },
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    now,
  });
  const response = await fetchImpl(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: buffer,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Tải ảnh lên Cloudflare R2 thất bại (${response.status}).`), {
      status: 502,
      code: 'CLOUD_STORAGE_ERROR',
    });
  }
  const publicUrl = `${cfg.publicBase}/${encodedKey}`;
  return { storage: 'r2', bucket: cfg.bucket, key, path: publicUrl, url: publicUrl };
}

async function uploadToSupabase({ key, buffer, contentType }, { env = getMergedEnv(), fetchImpl = fetch } = {}) {
  const cfg = resolveSupabaseConfig(env);
  const encodedKey = encodeObjectKey(key);
  const targetUrl = `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodedKey}`;
  const response = await fetchImpl(targetUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.serviceKey}`,
      apikey: cfg.serviceKey,
      'Content-Type': contentType,
      'x-upsert': 'true',
      'Cache-Control': '31536000',
    },
    body: buffer,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Tải ảnh lên Supabase Storage thất bại (${response.status}).`), {
      status: 502,
      code: 'CLOUD_STORAGE_ERROR',
    });
  }
  const publicUrl = `${cfg.publicBase}/${encodedKey}`;
  return { storage: 'supabase', bucket: cfg.bucket, key, path: publicUrl, url: publicUrl };
}

async function uploadToLocal({ folder, filename, key, buffer }, { uploadsRoot = UPLOADS_ROOT } = {}) {
  const safeFolder = String(folder || '').trim();
  const safeFile = path.basename(String(filename || ''));
  const targetDir = path.join(uploadsRoot, safeFolder);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, safeFile), buffer, { flag: 'wx' });
  const localPath = `/uploads/${key}`;
  return { storage: 'local', bucket: null, key, path: localPath, url: localPath };
}

async function uploadImageObject(
  { folder, filename, buffer, contentType = 'image/jpeg' },
  { env = getMergedEnv(), fetchImpl = fetch, uploadsRoot = UPLOADS_ROOT, now = new Date(), r2Bucket = getBinding('MEDIA_BUCKET') } = {},
) {
  const key = normalizeObjectKey(`${folder}/${path.basename(filename)}`);
  const provider = resolveStorageProvider(env, r2Bucket);
  if (provider === 'r2') {
    return uploadToR2({ key, buffer, contentType }, { env, fetchImpl, now, r2Bucket });
  }
  if (provider === 'supabase') {
    return uploadToSupabase({ key, buffer, contentType }, { env, fetchImpl });
  }
  return uploadToLocal({ folder, filename, key, buffer }, { uploadsRoot });
}

async function deleteImageObject(
  keyOrPath,
  { env = getMergedEnv(), fetchImpl = fetch, uploadsRoot = UPLOADS_ROOT, now = new Date(), r2Bucket = getBinding('MEDIA_BUCKET') } = {},
) {
  const key = normalizeObjectKey(keyOrPath);
  const provider = resolveStorageProvider(env, r2Bucket);
  if (provider === 'r2') {
    if (r2Bucket && typeof r2Bucket.delete === 'function') {
      await r2Bucket.delete(key);
      return { deleted: true };
    }
    const cfg = resolveR2Config(env);
    const signed = signAwsV4Request({
      method: 'DELETE',
      url: `${cfg.endpoint}/${encodeURIComponent(cfg.bucket)}/${encodeObjectKey(key)}`,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      now,
    });
    const res = await fetchImpl(signed.url, { method: 'DELETE', headers: signed.headers, signal: AbortSignal.timeout(10000) });
    return { deleted: res.ok || res.status === 404 };
  }
  if (provider === 'supabase') {
    const cfg = resolveSupabaseConfig(env);
    const res = await fetchImpl(`${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.bucket)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${cfg.serviceKey}`,
        apikey: cfg.serviceKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [key] }),
      signal: AbortSignal.timeout(10000),
    });
    return { deleted: res.ok || res.status === 404 };
  }
  const resolved = path.resolve(uploadsRoot, key);
  if (!resolved.startsWith(`${path.resolve(uploadsRoot)}${path.sep}`)) {
    throw Object.assign(new Error('Đường dẫn file không hợp lệ.'), { status: 400 });
  }
  try {
    await fs.unlink(resolved);
    return { deleted: true };
  } catch (err) {
    if (err?.code === 'ENOENT') return { deleted: false };
    throw err;
  }
}

module.exports = {
  UPLOADS_ROOT,
  MIME_TO_EXT,
  EXT_TO_MIME,
  detectImageMime,
  isValidImageBuffer,
  normalizeObjectKey,
  encodeObjectKey,
  resolveStorageProvider,
  resolveCloudPublicBase,
  resolveLegacyUploadUrl,
  signAwsV4Request,
  uploadImageObject,
  deleteImageObject,
};
