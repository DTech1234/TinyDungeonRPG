import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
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
        name: 'Tiny Dungeon RPG',
        short_name: 'TinyRPG',
        description: 'A real-time action RPG with leveling and gear progression.',
        theme_color: '#1a1326',
        background_color: '#1a1326',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
      },
    }),
  ],
});
