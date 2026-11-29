import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The page: jsx2py in the browser, a source in memory, which reaches nothing
// of Node's but the two names below, answered for a page that has no disk.
const shim = (name) => fileURLToPath(new URL(`./shims/${name}.js`, import.meta.url));

export default defineConfig({
    // Relative paths, so that Pages serves it under the repository's name.
    base: './',
    resolve: { alias: { 'node:fs': shim('fs'), 'node:path': shim('path') } },
    build: { outDir: '../dist', emptyOutDir: true }
});
