import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Compresses text files once, while building. The server then sends them without doing any work. */
function precompress(): Plugin {
  let folder = '';
  return {
    name: 'precompress',
    apply: 'build',
    configResolved: ({ root, build }) => {
      folder = join(root, build.outDir);
    },
    closeBundle: async () => {
      const files = (await readdir(folder, { recursive: true })).filter((file) => /\.(?:js|css|html|svg|json)$/.test(file));
      await Promise.all(files.map(async (file) => {
        const path = join(folder, file);
        const content = await readFile(path);
        await Promise.all([writeFile(`${path}.br`, brotliCompressSync(content)), writeFile(`${path}.gz`, gzipSync(content, { level: 9 }))]);
      }));
    },
  };
}

export default defineConfig({ plugins: [react(), precompress()] });
