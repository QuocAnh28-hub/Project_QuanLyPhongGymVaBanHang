const path = require('node:path');
const dotenv = require('dotenv');
const postgresModule = require('postgres');
const postgres = typeof postgresModule === 'function' ? postgresModule : postgresModule?.default;
const {
  getWorkerStore,
  getEnvVar,
  getBinding,
  registerRequestPool,
} = require('./runtime-env');

if (typeof __dirname === 'string') {
  dotenv.config({ path: path.join(__dirname, '..', '.env') });
}

let pool = null;

function resolveDbUrl() {
  const hyperdrive = getBinding('HYPERDRIVE');
  if (hyperdrive && typeof hyperdrive.connectionString === 'string' && hyperdrive.connectionString.trim()) {
    return { url: hyperdrive.connectionString.trim(), isHyperdrive: true };
  }
  return {
    url: String(getEnvVar('SUPABASE_DB_URL') || getEnvVar('DATABASE_URL') || '').trim(),
    isHyperdrive: false,
  };
}

function isLocalConnection(url) {
  return /@(?:localhost|127\.0\.0\.1|host\.docker\.internal)(?::\d+)?\//i.test(url) ||
    /[?&]sslmode=disable\b/i.test(url);
}

function usesTransactionPooler(url) {
  return /:6543(?:\/|\?|$)/.test(url) ||
    /pooler\.supabase\.com/i.test(url) ||
    /[?&]pgbouncer=true\b/i.test(url);
}

function createPool({ overrideUrl = null, isHyperdrive = false } = {}) {
  const resolved = overrideUrl ? { url: overrideUrl, isHyperdrive } : resolveDbUrl();
  const url = resolved.url;
  const hyperdrive = resolved.isHyperdrive;
  if (!url) {
    throw Object.assign(
      new Error('Thiếu cấu hình HYPERDRIVE hoặc SUPABASE_DB_URL (DATABASE_URL).'),
      { status: 503, code: 'DB_NOT_CONFIGURED' }
    );
  }

  const maxConnections = hyperdrive
    ? 5
    : Number(getEnvVar('DB_CONNECTION_LIMIT', '10') || 10);
  const idleSeconds = Math.max(1, Math.round(Number(getEnvVar('DB_IDLE_TIMEOUT_MS', '60000') || 60000) / 1000));
  const connectSeconds = Math.max(1, Math.round(Number(getEnvVar('DB_CONNECT_TIMEOUT_MS', '10000') || 10000) / 1000));
  const local = isLocalConnection(url);
  const pooled = hyperdrive || usesTransactionPooler(url);

  if (typeof postgres !== 'function') {
    throw Object.assign(
      new Error('Driver "postgres" không export hàm khởi tạo kết nối hợp lệ.'),
      { status: 500, code: 'DB_DRIVER_INVALID' }
    );
  }

  return postgres(url, {
    max: maxConnections,
    idle_timeout: idleSeconds,
    connect_timeout: connectSeconds,
    prepare: !pooled,
    fetch_types: !hyperdrive,
    ssl: hyperdrive || local ? false : 'require',
    ...(!pooled && {
      connection: {
        TimeZone: 'Asia/Ho_Chi_Minh',
      },
    }),
    onnotice() {},
  });
}

function getPool() {
  const store = getWorkerStore();
  if (store) {
    if (!store.requestPool) {
      store.requestPool = createPool();
      registerRequestPool(store.requestPool);
    }
    return store.requestPool;
  }
  if (!pool) {
    pool = createPool();
  }
  return pool;
}

function attachMeta(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const count = Number.isInteger(rows?.count) ? rows.count : list.length;
  list.affectedRows = count;
  list.rowCount = count;
  list.changedRows = count;

  if (list.length === 1 && list[0] && typeof list[0] === 'object') {
    const entries = Object.entries(list[0]);
    const idEntry = entries.find(([key]) => /ID$/i.test(key)) || entries[0];
    if (idEntry && Number.isInteger(Number(idEntry[1])) && Number(idEntry[1]) > 0) {
      list.insertId = Number(idEntry[1]);
    }
  }
  return list;
}

async function runSql(runner, sqlText, params = []) {
  const values = Array.isArray(params) ? params : [];
  const raw = await runner.unsafe(sqlText, values);
  const rows = attachMeta(raw);
  return [rows, rows];
}

function normalizeCallbackArgs(params, callback) {
  if (typeof params === 'function') {
    return { values: [], cb: params };
  }
  return { values: Array.isArray(params) ? params : [], cb: callback };
}

function wrapConnection(reserved) {
  let inTx = false;
  let released = false;

  const promiseApi = {
    async beginTransaction() {
      await reserved.unsafe('BEGIN');
      inTx = true;
    },
    query(sqlText, params = []) {
      return runSql(reserved, sqlText, params);
    },
    async commit() {
      if (inTx) {
        await reserved.unsafe('COMMIT');
        inTx = false;
      }
    },
    async rollback() {
      if (inTx) {
        await reserved.unsafe('ROLLBACK');
        inTx = false;
      }
    },
    release() {
      if (!released) {
        released = true;
        reserved.release();
      }
    },
    promise() {
      return promiseApi;
    },
  };

  const callbackApi = {
    beginTransaction(cb) {
      promiseApi.beginTransaction().then(() => cb?.(null), (err) => cb?.(err));
    },
    query(sqlText, params, cb) {
      const { values, cb: done } = normalizeCallbackArgs(params, cb);
      runSql(reserved, sqlText, values).then(
        ([rows]) => done?.(null, rows),
        (err) => done?.(err)
      );
    },
    commit(cb) {
      promiseApi.commit().then(() => cb?.(null), (err) => cb?.(err));
    },
    rollback(cb) {
      promiseApi.rollback().then(() => cb?.(null), (err) => cb?.(err));
    },
    release() {
      promiseApi.release();
    },
    promise() {
      return promiseApi;
    },
  };

  return { callbackApi, promiseApi };
}

const promisePool = {
  query(sqlText, params = []) {
    return runSql(getPool(), sqlText, params);
  },
  async getConnection() {
    const reserved = await getPool().reserve();
    return wrapConnection(reserved).promiseApi;
  },
};

const db = {
  query(sqlText, params, callback) {
    const { values, cb } = normalizeCallbackArgs(params, callback);
    Promise.resolve()
      .then(() => runSql(getPool(), sqlText, values))
      .then(
        ([rows]) => cb?.(null, rows),
        (err) => cb?.(err)
      );
  },
  getConnection(callback) {
    Promise.resolve()
      .then(() => getPool().reserve())
      .then(
        (reserved) => callback(null, wrapConnection(reserved).callbackApi),
        (err) => callback(err)
      );
  },
  promise() {
    return promisePool;
  },
  end(callback) {
    if (!pool) {
      if (typeof callback === 'function') callback(null);
      return Promise.resolve();
    }
    const current = pool;
    pool = null;
    const p = current.end({ timeout: 5 });
    if (typeof callback === 'function') {
      p.then(() => callback(null), (err) => callback(err));
    }
    return p;
  },
};

const startupResolved = resolveDbUrl();
if (startupResolved.url && typeof __dirname === 'string') {
  getPool()
    .unsafe('SELECT 1 AS ok')
    .then(() => console.log('✅ Kết nối Supabase PostgreSQL thành công'))
    .catch((err) => console.error('❌ Kết nối PostgreSQL thất bại:', err.message));
} else if (getEnvVar('NODE_ENV') !== 'test' && !getWorkerStore()) {
  console.warn('⚠️ Chưa cấu hình SUPABASE_DB_URL — bỏ qua kiểm tra kết nối PostgreSQL khi khởi động.');
}

module.exports = db;
module.exports.isLocalConnection = isLocalConnection;
module.exports.usesTransactionPooler = usesTransactionPooler;
module.exports.attachMeta = attachMeta;
