function positiveInteger(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function isValidYmdDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidYmdDateTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return false;
  const date = new Date(`${value.replace(' ', 'T')}Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19).replace('T', ' ') === value;
}

function normalizePhone(value) {
  return typeof value === 'string' ? value.replace(/\s/g, '').replace(/^\+84/, '0') : '';
}

function isValidVnPhone(value) {
  return typeof value === 'string' && /^0[35789]\d{8}$/.test(value);
}

function isValidContactPhone(value) {
  return typeof value === 'string' && /^\+?[\d\s()-]{8,20}$/.test(value.trim());
}

function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 100 && /^[^\s<>;,]+@[^\s<>;,]+\.[^\s<>;,]+$/.test(trimmed);
}

function isValidAccountPassword(value, { strict = false } = {}) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 255) return false;
  if (strict) {
    return /[A-Z]/.test(value) && /[a-z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
  }
  return /[A-Za-z]/.test(value) && /\d/.test(value);
}

function pickFields(body, allowedKeys) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const picked = {};
  for (const key of allowedKeys) {
    if (Object.hasOwn(body, key)) picked[key] = body[key];
  }
  return picked;
}

function sendDbError(res, err, fallbackMessage, options = {}) {
  if (err?.status) {
    return res.status(err.status).json({
      message: err.message,
      ...(err.code && { code: err.code }),
      ...(err.data && { data: err.data }),
    });
  }
  if (err?.code === '23505' || err?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      message: options.duplicateMessage || 'Dữ liệu đã tồn tại.',
      code: 'DUPLICATE_ENTRY',
    });
  }
  const isReferenced =
    err?.code === 'ER_ROW_IS_REFERENCED_2' ||
    (err?.code === '23503' && (err?.detail?.includes('still referenced') || res.req?.method === 'DELETE'));
  if (isReferenced) {
    return res.status(409).json({
      message:
        options.referencedMessage ||
        'Không thể xóa vì dữ liệu đang được sử dụng. Bạn có thể chuyển sang trạng thái ngừng hoạt động.',
      code: 'REFERENCED_RECORD',
    });
  }
  if (err?.code === '23503' || err?.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({
      message: options.referenceMessage || 'Dữ liệu tham chiếu không tồn tại.',
      code: 'INVALID_REFERENCE',
    });
  }
  console.error(fallbackMessage, err?.code || err?.message || err);
  return res.status(500).json({ message: fallbackMessage });
}

module.exports = {
  positiveInteger,
  isValidYmdDate,
  isValidYmdDateTime,
  normalizePhone,
  isValidVnPhone,
  isValidContactPhone,
  isValidEmail,
  isValidAccountPassword,
  pickFields,
  sendDbError,
};
