import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function requireProdEnvPlugin(mode) {
  let canonicalUrl = 'https://code-lens-ai-gray.vercel.app';
  return {
    name: 'require-prod-env',
    configResolved(config) {
      const env = loadEnv(mode, config.envDir || process.cwd(), '');
      canonicalUrl = (process.env.VITE_CANONICAL_URL || env.VITE_CANONICAL_URL || canonicalUrl)
        .trim()
        .replace(/\/$/, '');

      if (config.command === 'build' && mode === 'production') {
        const apiUrl = (process.env.VITE_API_URL || env.VITE_API_URL || '').trim();
        if (!apiUrl) {
          throw new Error(
            'Production build aborted: VITE_API_URL is required (set it in client/.env or your hosting environment).'
          );
        }

        const contactEmail = (process.env.VITE_CONTACT_EMAIL || env.VITE_CONTACT_EMAIL || '').trim();
        if (!contactEmail || contactEmail.toLowerCase().includes('example.com')) {
          console.warn(
            'WARNING: VITE_CONTACT_EMAIL is missing or uses example.com. Set it in Vercel Environment Variables for live /privacy and /terms.'
          );
        }
      }
    },
    transformIndexHtml(html) {
      return html.replace(/%VITE_CANONICAL_URL%/g, canonicalUrl);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), requireProdEnvPlugin(mode)],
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
