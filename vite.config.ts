import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
// import tailwindcss from '@tailwindcss/vite'

const devPort = Number.parseInt(process.env.HAPA_DEV_PORT ?? '5173', 10)

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    // Custom plugin to exclude Stencil lazy-loaded chunks from Vite processing
    {
      name: 'stencil-loader',
      enforce: 'pre',
      resolveId(id) {
        // Don't process Stencil's internal chunks
        if (id.includes('@astrouxds') && id.includes('.entry.js')) {
          return { id, external: true };
        }
      },
    },
  ],
  base: command === 'build' ? './' : '/',
  build: {
    outDir: 'dist-renderer',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.split(path.sep).join('/');
          if (
            normalized.includes('commonjsHelpers') ||
            normalized.includes('vite/preload-helper')
          ) {
            return 'vendor-runtime';
          }
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/react-router-dom/') ||
            normalized.includes('/node_modules/scheduler/') ||
            normalized.includes('/node_modules/zustand/')
          ) {
            return 'vendor-react';
          }
          if (
            normalized.includes('/node_modules/three/') ||
            normalized.includes('/node_modules/@react-three/') ||
            normalized.includes('/node_modules/@pmndrs/') ||
            normalized.includes('/node_modules/postprocessing/') ||
            normalized.includes('/node_modules/meshline/') ||
            normalized.includes('/node_modules/stats-gl/')
          ) {
            return 'nexus-3d';
          }
        },
      },
    },
  },
  optimizeDeps: {
    // Pre-bundle the loader but exclude lazy-loaded components
    include: ['@astrouxds/astro-web-components/loader'],
    exclude: ['@astrouxds/astro-web-components'],
  },
  resolve: {
    alias: {
      '@astrouxds/astro-web-components': path.resolve(__dirname, 'node_modules/@astrouxds/astro-web-components'),
    },
  },
  server: {
    port: Number.isFinite(devPort) ? devPort : 5173,
    strictPort: true,
    fs: {
      // Allow serving ALL of node_modules for Stencil lazy loading
      allow: ['.', 'node_modules'],
    },
  },
}))
