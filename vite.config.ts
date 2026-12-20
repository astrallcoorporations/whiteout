import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { rundotGameLibrariesPlugin, rundotMultiplayerPlugin } from '@series-inc/rundot-game-sdk/vite';

// CDN assets in cdn/ folder are automatically served in dev mode

/**
 * Ship the art pack inside the build as well. RUN's asset CDN only answers through its own page, and slowly,
 * so this copy is the one the game uses. It also makes the build work on any other host.
 */
function packInBuild() {
  return {
    name: 'pack-in-build',
    apply: 'build' as const,
    generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: Uint8Array }) => void }) {
      for (const f of fs.readdirSync('public/cdn-assets')) {
        if (/\.(stow|mp3)$/.test(f)) this.emitFile({ type: 'asset', fileName: `pack/${f.replace('.stow', '.bin')}`, source: fs.readFileSync(path.join('public/cdn-assets', f)) });
      }
    },
    transformIndexHtml: () => [{ tag: 'link', attrs: { rel: 'preload', href: './pack/skier.bin', as: 'fetch', crossorigin: 'anonymous', fetchpriority: 'high' }, injectTo: 'head' as const }],
  };
}

export default defineConfig({
  plugins: [
    react(), // Must come first - handles JSX transform
    rundotGameLibrariesPlugin(),
    rundotMultiplayerPlugin(),
    packInBuild(),
  ],
  base: './',
  server: {
    allowedHosts: true,
  },
  resolve: {
    alias: {
      // three.js r170 doesn't expose ./package.json in its exports map,
      // but the rundot embedded-libraries plugin needs it to detect the
      // installed version. This alias makes it resolvable.
      'three/package.json': path.resolve(__dirname, 'node_modules/three/package.json'),
    },
  },
  // Vite uses esbuild both for transforms and (in dev) dependency prebundling.
  // RUN.game SDK includes top-level await, so we must target an environment that supports it.
  esbuild: {
    target: 'es2022',
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'es2022',
    },
  },
  build: {
    target: 'es2022', // Support top-level await for embedded libraries
  },
});
