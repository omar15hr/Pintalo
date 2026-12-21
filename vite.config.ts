import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Replaces `%SITE_URL%` in index.html with the absolute site URL, needed by
 * the Open Graph tags (WhatsApp only shows the preview image with an absolute URL).
 * Uses `VITE_SITE_URL` if set, otherwise Vercel's production domain.
 */
function siteUrlPlugin(siteUrl: string): Plugin {
  return {
    name: 'pintalo-site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', siteUrl),
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const vercelHost = env.VERCEL_PROJECT_PRODUCTION_URL;
  const siteUrl = (env.VITE_SITE_URL || (vercelHost ? `https://${vercelHost}` : '')).replace(/\/+$/, '');

  return {
    plugins: [react(), tailwindcss(), siteUrlPlugin(siteUrl)],
  };
});
