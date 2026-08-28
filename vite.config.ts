import { sites } from '@openai/sites-vite-plugin';
import tailwindcss from '@tailwindcss/postcss';
import vinext from 'vinext';
import { defineConfig } from 'vite';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import hostingConfig from './.openai/hosting.json';

const require = createRequire(import.meta.url);
const pdfjsRoot = dirname(require.resolve('pdfjs-dist/package.json'));
const pdfWorkerSource = readFileSync(
  require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'),
);
const pdfAssetGroups = [
  ['wasm', 'pdfjs-wasm'],
  ['standard_fonts', 'pdfjs-standard-fonts'],
  ['cmaps', 'pdfjs-cmaps'],
] as const;
const pdfAssets = pdfAssetGroups.flatMap(([directory, publicDirectory]) =>
  readdirSync(join(pdfjsRoot, directory), { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => ({
      fileName: `${publicDirectory}/${entry.name}`,
      source: readFileSync(join(pdfjsRoot, directory, entry.name)),
    })),
);

const pdfWorkerAsset = {
  name: 'pdf-worker-asset',
  configureServer(server: { middlewares: { use: (handler: (request: { url?: string }, response: { setHeader: (name: string, value: string) => void; end: (body: Buffer) => void }, next: () => void) => void) => void } }) {
    server.middlewares.use((request, response, next) => {
      if (!request.url?.startsWith('/pdf.worker.min.mjs')) return next();
      response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      response.end(pdfWorkerSource);
    });
    server.middlewares.use((request, response, next) => {
      const path = request.url?.split('?')[0].replace(/^\//, '');
      const asset = pdfAssets.find((item) => item.fileName === path);
      if (!asset) return next();
      response.setHeader(
        'Content-Type',
        path?.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream',
      );
      response.end(asset.source);
    });
  },
  generateBundle(this: { emitFile: (asset: { type: 'asset'; fileName: string; source: Buffer }) => void }) {
    this.emitFile({
      type: 'asset',
      fileName: 'pdf.worker.min.mjs',
      source: pdfWorkerSource,
    });
    for (const asset of pdfAssets) {
      this.emitFile({ type: 'asset', ...asset });
    }
  },
};

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  '00000000-0000-4000-8000-000000000000';

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === 'seatbelt';

const localBindingConfig = {
  main: 'vinext/server/app-router-entry',
  compatibility_flags: ['nodejs_compat'],
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: 'site-creator-d1',
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: 'site-creator-r2',
        },
      ]
    : [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= 'false';
  process.env.WRANGLER_LOG_PATH ??= '.wrangler/logs';
  process.env.MINIFLARE_REGISTRY_PATH ??= '.wrangler/registry';

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import('@cloudflare/vite-plugin');

  return {
    css: { postcss: { plugins: [tailwindcss()] } },
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      pdfWorkerAsset,
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
        config: localBindingConfig,
      }),
    ],
  };
});
