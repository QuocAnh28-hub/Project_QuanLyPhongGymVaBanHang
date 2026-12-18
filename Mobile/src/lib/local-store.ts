export async function readLocal(key: string): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export async function writeLocal(key: string, value: string | null): Promise<void> {
  if (!globalThis.localStorage) return;
  if (value === null) {
    globalThis.localStorage.removeItem(key);
  } else {
    globalThis.localStorage.setItem(key, value);
  }
}
