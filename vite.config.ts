import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Hosting sub-path. '/' for Render/local; the GitHub Pages workflow sets
  // BASE_PATH=/TinyDungeonRPG/ because Pages serves the game from that folder.
  base: process.env.BASE_PATH || '/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // Keep disabled during development: a dev-mode service worker caches the old
      // bundle and masks code/asset changes behind stale content. Flip to true only
      // when deliberately testing offline/install behavior, then hard-refresh after.
      devOptions: {
        enabled: false,
      },
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'Tiny RPG',
        short_name: 'Tiny RPG',
        description: 'A vibrant 2:1 isometric fantasy action RPG with modular 3D gear and open realms.',
        theme_color: '#1a1326',
        background_color: '#1a1326',
        display: 'standalone',
        orientation: 'any',
        // Relative to the manifest, so it works at any hosting sub-path.
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,webmanifest}'],
        // Music (~10 MB) is not precached; each track is cached the first time it plays.
        // rangeRequests lets the <audio> element seek/stream from the cached copy offline.
        runtimeCaching: [
          {
            urlPattern: /\.mp3$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'music',
              rangeRequests: true,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 8 },
            },
          },
        ],
      },
    }),
  ],
});
