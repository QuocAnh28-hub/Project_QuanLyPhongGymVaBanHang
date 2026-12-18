import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.API_PROXY_TARGET || 'http://127.0.0.1:3000';
  return {
    plugins: [react()],
    envPrefix: ['VITE_', 'EXPO_PUBLIC_'],
    build: {
      emptyOutDir: true,
    },
    resolve: {
      alias: {
        '@/assets': path.resolve(import.meta.dirname, 'assets'),
        '@': path.resolve(import.meta.dirname, 'src'),
      },
    },
    server: {
      proxy: {
        '/uploads': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
          configure(proxy) {
            proxy.on('error', (_error, _request, response) => {
              if ('writeHead' in response && !response.headersSent) {
                response.writeHead(502, {
                  'Content-Type': 'application/json; charset=utf-8',
                });
                response.end(
                  JSON.stringify({
                    message:
                      'Không thể kết nối backend. Vui lòng khởi động BE và kiểm tra cổng API.',
                  })
                );
              }
            });
          },
        },
      },
    },
  };
});
