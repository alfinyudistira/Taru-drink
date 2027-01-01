import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingle = Boolean(process.env.SINGLE);

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: isSingle ? 2000 : 500,
  },
  server: {
    host: true,
  },
  preview: {
    host: true,
  },
  plugins: [
    react(),
    tailwind(),
    ...(isSingle ? [viteSingleFile()] : []),
  ],
});
