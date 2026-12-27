import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Stamps a unique cache version and full built asset list into dist/sw.js
      // so every Vite JS/CSS/icon bundle is precached for offline airplane mode.
      {
        name: 'inject-pwa-precache-manifest',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const swPath = path.resolve(distDir, 'sw.js');
          if (!fs.existsSync(swPath)) {
            return;
          }

          const assetUrls = new Set<string>(['/', '/index.html', '/manifest.json']);
          const collect = (dir: string) => {
            for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
              const fullPath = path.join(dir, entry.name);
              if (entry.isDirectory()) {
                collect(fullPath);
                continue;
              }
              const rel = path
                .relative(distDir, fullPath)
                .split(path.sep)
                .join('/');
              if (rel === 'sw.js' || rel.endsWith('.map')) {
                continue;
              }
              // Precache app bundles, fonts, icons, manifest, and the printed card logo
              const isCoreAsset =
                rel.startsWith('assets/') && !rel.startsWith('assets/aistudio/')
                  ? /\.(js|css|woff2?|svg|png|jpe?g|webp|ico)$/i.test(rel)
                  : rel.startsWith('icons/') ||
                    rel === 'favicon.ico' ||
                    rel === 'assets/aistudio/PG_Logo_dfda6cac.png';
              if (isCoreAsset) {
                assetUrls.add(`/${rel}`);
              }
            }
          };

          collect(distDir);
          const cacheName = `pg-pwa-${Date.now()}`;
          const swSource = fs.readFileSync(swPath, 'utf8');
          const updated = swSource
            .replace('__PG_CACHE_NAME__', cacheName)
            .replace(
              '__PG_PRECACHE_ASSETS__',
              JSON.stringify(Array.from(assetUrls).sort(), null, 2)
            );
          fs.writeFileSync(swPath, updated, 'utf8');
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
