import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  base: '/AlamalMarket/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
      },
      manifest: {
        name: 'تطبيق المحاسبة - AlamalMarket',
        short_name: 'AlamalMarket',
        description: 'نظام نقاط البيع والمحاسبة',
        theme_color: '#059669',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/AlamalMarket/',
        scope: '/AlamalMarket/',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
