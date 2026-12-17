const ENCODING_MAP = {
  utf8: 'utf-8',
  'utf-8': 'utf-8',
  ascii: 'ascii',
  latin1: 'windows-1252',
  'iso-8859-1': 'windows-1252',
  iso88591: 'windows-1252',
  'windows-1252': 'windows-1252',
  cp1252: 'windows-1252',
  utf16le: 'utf-16le',
  'utf-16le': 'utf-16le',
  ucs2: 'utf-16le',
};

function normalizeEncoding(encoding) {
  const key = String(encoding || 'utf-8').trim().toLowerCase();
  const mapped = ENCODING_MAP[key];
  if (!mapped) {
    throw new Error(`Encoding not recognized: '${encoding}'`);
  }
  return mapped;
}

function getDecoder(encoding, options = {}) {
  const mapped = normalizeEncoding(encoding);
  const decoder = new TextDecoder(mapped, { ignoreBOM: options?.stripBOM === false });
  return {
    write(chunk) {
      if (!chunk || chunk.length === 0) return '';
      return decoder.decode(chunk, { stream: true });
    },
    end() {
      return decoder.decode();
    },
  };
}

function decode(buf, encoding, options) {
  const dec = getDecoder(encoding, options);
  return dec.write(buf) + dec.end();
}

function getEncoder(encoding) {
  normalizeEncoding(encoding);
  const encoder = new TextEncoder();
  return {
    write(str) {
      return Buffer.from(encoder.encode(String(str ?? '')));
    },
    end() {
      return Buffer.alloc(0);
    },
  };
}

function encode(str, encoding) {
  return getEncoder(encoding).write(str);
}

function encodingExists(encoding) {
  try {
    normalizeEncoding(encoding);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  encodingExists,
  getDecoder,
  decode,
  getEncoder,
  encode,
};
