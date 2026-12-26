import fs from 'fs';
import path from 'path';
import { defineConfig, type IndexHtmlTransformContext } from 'vite';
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
        if (/\.(stow|mp3|bin|png|webp)$/.test(f)) this.emitFile({ type: 'asset', fileName: `pack/${f.replace('.stow', '.bin')}`, source: fs.readFileSync(path.join('public/cdn-assets', f)) });
      }
    },
    // They set off with the page, behind the code but not waiting for it. src/asset.ts picks them up.
    transformIndexHtml: () => [
      {
        tag: 'script',
        children: `window.__packs = {};
      ['alpine_height.bin', 'alpine_mask.png', 'skier.bin', 'alpine.bin', 'default.bin'].forEach(function (f) {
        window.__packs[f] = fetch('./pack/' + f, { priority: 'low' })
          .then(function (r) { return r.ok && !/text\\/html/.test(r.headers.get('content-type')) ? r.blob() : null; })
          .catch(function () { return null; });
      });
      // What unpacks them. Only so that it is in the browser's cache by the time the workers ask.
      ['stowkit_reader.wasm', 'basis/basis_transcoder.js', 'basis/basis_transcoder.wasm', 'draco/draco_wasm_wrapper.js', 'draco/draco_decoder.wasm'].forEach(function (f) {
        fetch('./stowkit/' + f, { priority: 'low' }).then(function (r) { return r.arrayBuffer(); }).catch(function () {});
      });`,
        injectTo: 'head' as const,
      },
    ],
  };
}

/** main.tsx fetches the game only once the loading screen is up. Have it on its way by then. */
function preloadGame() {
  return {
    name: 'preload-game',
    apply: 'build' as const,
    transformIndexHtml: {
      order: 'post' as const,
      handler(_html: string, { bundle }: IndexHtmlTransformContext) {
        const holding = (file: string) => {
          const chunk = Object.values(bundle ?? {}).find((f) => f.type === 'chunk' && f.moduleIds.some((id) => id.endsWith(file)));
          if (chunk?.type !== 'chunk') throw new Error(`preload-game: no chunk for ${file}`);
          return chunk;
        };
        const game = holding('/src/start.tsx');
        const mountain = holding('/src/alpine/AlpineGame.ts');
        const link = (attrs: Record<string, string | boolean>) => ({ tag: 'link', attrs: { crossorigin: true, ...attrs }, injectTo: 'head' as const });
        return [
          link({ rel: 'modulepreload', href: `./${game.fileName}` }),
          link({ rel: 'modulepreload', href: `./${mountain.fileName}` }),
          ...[...(game.viteMetadata?.importedCss ?? [])].map((css) => link({ rel: 'preload', as: 'style', href: `./${css}` })),
        ];
      },
    },
  };
}

export default defineConfig({
  plugins: [
    react(), // Must come first - handles JSX transform
    rundotGameLibrariesPlugin(),
    rundotMultiplayerPlugin(),
    packInBuild(),
    preloadGame(),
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
