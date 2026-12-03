import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  publicDir: false,
  build: { outDir: fileURLToPath(new URL('./dist', import.meta.url)), emptyOutDir: true, minify: true,
    lib: { entry: fileURLToPath(new URL('./entry.ts', import.meta.url)), formats: ['iife'], name: 'HouseBandBundle', fileName: () => 'house-band.js' } },
});
