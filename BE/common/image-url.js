const dns = require('node:dns').promises;
const net = require('node:net');
const { getEnvVar, isWorkerRuntime } = require('./runtime-env');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_FOLDERS = ['pt', 'members', 'products', 'equipment'];

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function isPrivateIpv4(ip) {
  const num = ipv4ToInt(ip);
  if (num === null) return true;
  const inRange = (start, maskBits) => {
    const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
    return (num & mask) === (ipv4ToInt(start) & mask);
  };
  return (
    inRange('0.0.0.0', 8) ||
    inRange('10.0.0.0', 8) ||
    inRange('100.64.0.0', 10) ||
    inRange('127.0.0.0', 8) ||
    inRange('169.254.0.0', 16) ||
    inRange('172.16.0.0', 12) ||
    inRange('192.0.0.0', 24) ||
    inRange('192.0.2.0', 24) ||
    inRange('192.168.0.0', 16) ||
    inRange('198.18.0.0', 15) ||
    inRange('198.51.100.0', 24) ||
    inRange('203.0.113.0', 24) ||
    (num >>> 28) >= 14 // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  );
}

function isPrivateIp(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIndex = ip.indexOf('%');
  const clean = zoneIndex >= 0 ? ip.slice(0, zoneIndex) : ip;
  if (net.isIPv4(clean)) return isPrivateIpv4(clean);
  if (!net.isIPv6(clean)) return true;
  if (clean === '::' || clean === '::1') return true;
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        return isPrivateIpv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
      }
    }
    return true;
  }
  const firstHextet = parseInt(clean.split(':')[0] || '0', 16);
  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

function isForbiddenHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  const bare = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bare) && isPrivateIp(bare)) return true;
  return false;
}

function validateImagePath(value, { allowedFolders = DEFAULT_FOLDERS } = {}) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw Object.assign(new Error('Đường dẫn ảnh không hợp lệ.'), { status: 400 });
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 255) {
    throw Object.assign(new Error('Đường dẫn ảnh tối đa 255 ký tự.'), { status: 400 });
  }
  if (trimmed.startsWith('/uploads/')) {
    if (trimmed.includes('..')) {
      throw Object.assign(new Error('Đường dẫn ảnh không hợp lệ.'), { status: 400 });
    }
    const folderGroup = allowedFolders.join('|');
    const pattern = new RegExp(`^\\/uploads\\/(?:${folderGroup})\\/[a-zA-Z0-9_.-]+\\.(?:jpe?g|png|webp)$`, 'i');
    if (!pattern.test(trimmed)) {
      throw Object.assign(new Error('Đường dẫn ảnh /uploads/ không hợp lệ.'), { status: 400 });
    }
    return trimmed;
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Object.assign(new Error('Đường dẫn ảnh phải là URL HTTP/HTTPS hoặc /uploads/ hợp lệ.'), { status: 400 });
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw Object.assign(new Error('URL ảnh không hợp lệ.'), { status: 400 });
  }
  if (isForbiddenHostname(parsed.hostname)) {
    throw Object.assign(new Error('Không chấp nhận URL ảnh trỏ tới địa chỉ nội bộ.'), { status: 400 });
  }
  const allowlist = String(getEnvVar('ALLOWED_IMAGE_HOSTS') || '').trim();
  if (allowlist && !isHostInAllowlist(parsed.hostname, allowlist)) {
    throw Object.assign(new Error('Tên miền URL ảnh không nằm trong danh sách được phép.'), { status: 400 });
  }
  return trimmed;
}

function isHostInAllowlist(hostname, allowlist = '') {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  const patterns = String(allowlist || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase().replace(/\.$/, ''))
    .filter(Boolean);
  if (!patterns.length) return true;
  return patterns.some((pattern) => {
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(1); // '.r2.dev'
      return host.endsWith(suffix) && host.length > suffix.length;
    }
    return host === pattern;
  });
}

async function assertSafeRemoteUrl(rawUrl, { lookup = dns.lookup } = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error('Đường dẫn ảnh đại diện không hợp lệ.'), { status: 400, code: 'INVALID_IMAGE_URL' });
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw Object.assign(new Error('Đường dẫn ảnh đại diện không hợp lệ.'), { status: 400, code: 'INVALID_IMAGE_URL' });
  }
  if (isForbiddenHostname(parsed.hostname)) {
    throw Object.assign(new Error('URL ảnh trỏ tới địa chỉ nội bộ không được phép.'), { status: 400, code: 'UNSAFE_IMAGE_URL' });
  }
  const bare = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(bare)) {
    let records;
    try {
      records = await lookup(bare, { all: true });
    } catch (lookupError) {
      if (
        isWorkerRuntime() &&
        (lookupError?.code === 'ERR_NOT_IMPLEMENTED' ||
          /not implemented/i.test(String(lookupError?.message || '')))
      ) {
        return parsed;
      }
      throw Object.assign(new Error('Không phân giải được tên miền ảnh đại diện.'), { status: 404, code: 'IMAGE_HOST_UNRESOLVED' });
    }
    if (!Array.isArray(records) || !records.length || records.some((entry) => isPrivateIp(entry.address))) {
      throw Object.assign(new Error('URL ảnh trỏ tới địa chỉ nội bộ không được phép.'), { status: 400, code: 'UNSAFE_IMAGE_URL' });
    }
  }
  return parsed;
}

async function fetchSafeImage(rawUrl, { fetchImpl = fetch, lookup = dns.lookup, maxRedirects = 3, maxBytes = MAX_IMAGE_BYTES } = {}) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const parsed = await assertSafeRemoteUrl(currentUrl, { lookup });
    const response = await fetchImpl(parsed.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || hop === maxRedirects) {
        throw Object.assign(new Error('Không thể tải ảnh đại diện qua chuyển hướng.'), { status: 400, code: 'IMAGE_REDIRECT_BLOCKED' });
      }
      currentUrl = new URL(location, parsed).href;
      continue;
    }
    if (!response.ok) {
      throw Object.assign(new Error('Không thể tải ảnh đại diện từ URL.'), { status: 404, code: 'IMAGE_FETCH_FAILED' });
    }
    const rawType = (response.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
    if (!rawType.startsWith('image/') || rawType === 'image/svg+xml') {
      throw Object.assign(new Error('URL không phải là tệp ảnh hợp lệ.'), { status: 400, code: 'INVALID_IMAGE_TYPE' });
    }
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw Object.assign(new Error('Ảnh đại diện vượt quá giới hạn 5 MB.'), { status: 400, code: 'IMAGE_TOO_LARGE' });
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) {
      throw Object.assign(new Error('Ảnh đại diện vượt quá giới hạn 5 MB.'), { status: 400, code: 'IMAGE_TOO_LARGE' });
    }
    return { buffer, contentType: rawType };
  }
  throw Object.assign(new Error('Không thể tải ảnh đại diện từ URL.'), { status: 400, code: 'IMAGE_FETCH_FAILED' });
}

module.exports = {
  MAX_IMAGE_BYTES,
  isPrivateIp,
  isForbiddenHostname,
  isHostInAllowlist,
  validateImagePath,
  assertSafeRemoteUrl,
  fetchSafeImage,
};
