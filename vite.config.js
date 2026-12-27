import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(() => {
  const useHttps = process.env.VITE_HTTPS === '1';

  return {
    base: './',
    plugins: useHttps ? [basicSsl()] : [],
    server: {
      port: 5173,
      https: useHttps || undefined,
    },
    build: {
      target: 'esnext',
    },
  };
});
