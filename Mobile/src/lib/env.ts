export function readRuntimeEnv() {
  const procEnv =
    typeof process !== 'undefined' && process.env ? process.env : undefined;
  return {
    apiUrl: (
      import.meta.env.VITE_API_URL ||
      import.meta.env.VITE_API_BASE_URL ||
      import.meta.env.EXPO_PUBLIC_API_URL ||
      procEnv?.VITE_API_URL ||
      procEnv?.VITE_API_BASE_URL ||
      procEnv?.EXPO_PUBLIC_API_URL ||
      ''
    ).trim(),
    mediaBaseUrl: (
      import.meta.env.VITE_MEDIA_BASE_URL ||
      import.meta.env.EXPO_PUBLIC_MEDIA_BASE_URL ||
      procEnv?.VITE_MEDIA_BASE_URL ||
      procEnv?.EXPO_PUBLIC_MEDIA_BASE_URL ||
      ''
    ).trim(),
    isDev: Boolean(import.meta.env.DEV),
  };
}
