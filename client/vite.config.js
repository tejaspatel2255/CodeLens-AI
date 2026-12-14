import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function requireProdApiUrlPlugin(mode) {
  return {
    name: 'require-prod-api-url',
    configResolved(config) {
      if (config.command === 'build' && mode === 'production') {
        const env = loadEnv(mode, config.envDir || process.cwd(), '');
        const apiUrl = (process.env.VITE_API_URL || env.VITE_API_URL || '').trim();
        if (!apiUrl) {
          throw new Error(
            'Production build aborted: VITE_API_URL is required (set it in client/.env or your hosting environment).'
          );
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), requireProdApiUrlPlugin(mode)],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          motion: ['framer-motion'],
          hljs: ['highlight.js'],
        },
      },
    },
  },
}));
