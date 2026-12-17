const { AsyncLocalStorage } = require('node:async_hooks');

const runtimeStore = new AsyncLocalStorage();

function getWorkerStore() {
  return runtimeStore.getStore() || null;
}

function getWorkerEnv() {
  return getWorkerStore()?.env || null;
}

function getEnvVar(name, fallback = '') {
  const workerEnv = getWorkerEnv();
  if (workerEnv && typeof workerEnv[name] === 'string') {
    return workerEnv[name];
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[name] === 'string') {
    return process.env[name];
  }
  return fallback;
}

function getMergedEnv() {
  const base = typeof process !== 'undefined' && process.env ? { ...process.env } : {};
  const workerEnv = getWorkerEnv();
  if (!workerEnv || typeof workerEnv !== 'object') return base;
  for (const [key, value] of Object.entries(workerEnv)) {
    if (typeof value === 'string') {
      base[key] = value;
    }
  }
  return base;
}

function getBinding(name) {
  const workerEnv = getWorkerEnv();
  return workerEnv && workerEnv[name] ? workerEnv[name] : null;
}

function isWorkerRuntime() {
  if (getWorkerStore()) return true;
  return typeof WebSocketPair !== 'undefined' && typeof caches !== 'undefined' && typeof process?.versions?.node === 'undefined';
}

function scheduleBackground(promise) {
  const p = Promise.resolve(promise).catch(() => {});
  const ctx = getWorkerStore()?.ctx;
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(p);
  }
  return p;
}

async function runWithWorkerContext(env, ctx, fn) {
  const store = {
    env: env || {},
    ctx: ctx || null,
    requestPools: new Set(),
  };
  return runtimeStore.run(store, fn);
}

function registerRequestPool(poolInstance) {
  const store = getWorkerStore();
  if (store && poolInstance) {
    store.requestPools.add(poolInstance);
  }
}

async function closeRequestPools() {
  const store = getWorkerStore();
  if (!store || !store.requestPools.size) return;
  const pools = [...store.requestPools];
  store.requestPools.clear();
  await Promise.all(
    pools.map((p) => (typeof p.end === 'function' ? p.end({ timeout: 1 }).catch(() => {}) : Promise.resolve())),
  );
}

module.exports = {
  runtimeStore,
  getWorkerStore,
  getWorkerEnv,
  getEnvVar,
  getMergedEnv,
  getBinding,
  isWorkerRuntime,
  scheduleBackground,
  runWithWorkerContext,
  registerRequestPool,
  closeRequestPools,
};
