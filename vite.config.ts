/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      workbox: {
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,woff2,json,txt,mp4}'],
        // the wireless's recordings (public/audio/radio/, ~1 MB each) are not precached: they are fetched when first
        // played and kept by the runtime cache below, so anything heard once plays offline
        globIgnores: ['**/audio/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/audio/radio/') && /\.(ogg|opus|mp3)$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'parlour-radio',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 180, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        // the largest precached file is the base64 3D Podrick (src/podrick/3d/podrick-lite.b64.txt, ~2.3 MB)
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        name: 'Parlour Bot',
        short_name: 'Parlour',
        description: 'A family games room in a damp old house, hosted by Podrick the Pigeon.',
        theme_color: '#251d18',
        background_color: '#251d18',
        display: 'standalone',
        start_url: './',
        icons: [
          // new file names (not just new pixels) so installed copies and Android's icon cache pick up the change
          { src: 'icons/parlour-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/parlour-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/parlour-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/parlour-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          // Android 13+ themed icons: a white stencil, tinted by the launcher
          { src: 'icons/parlour-monochrome-192.png', sizes: '192x192', type: 'image/png', purpose: 'monochrome' },
          { src: 'icons/parlour-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    // CI runners are 2-4x slower than a laptop; engine-backed tests (chess search, generators) need the headroom
    testTimeout: 30000,
    include: ['src/**/*.test.ts'],
  },
});
