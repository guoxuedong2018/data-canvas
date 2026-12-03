import { copyFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from 'tailwindcss';
import { type Plugin, defineConfig } from 'vite';

const ROOT_DIR = import.meta.dirname;
const OUT_DIR = resolve(ROOT_DIR, 'dist-pages');

function cloudflarePagesArtifacts(): Plugin {
  return {
    name: 'datacanvas-cloudflare-pages-artifacts',
    closeBundle() {
      // 复用唯一品牌 Favicon 真源（方案 C2 几何切面 DC）
      copyFileSync(resolve(ROOT_DIR, 'src/app/icon.svg'), resolve(OUT_DIR, 'icon.svg'));

      // 仅 /api/* 走边缘 Pages Functions，其余静态资源 100% 走免费边缘 CDN 直出
      writeFileSync(
        resolve(OUT_DIR, '_routes.json'),
        `${JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }, null, 2)}\n`,
      );

      // 安全响应头与指纹静态资源长效缓存
      writeFileSync(
        resolve(OUT_DIR, '_headers'),
        [
          '/*',
          '  X-Frame-Options: DENY',
          '  X-Content-Type-Options: nosniff',
          '  Referrer-Policy: strict-origin-when-cross-origin',
          '',
          '/assets/*',
          '  Cache-Control: public, max-age=31536000, immutable',
          '',
        ].join('\n'),
      );
    },
  };
}

export default defineConfig({
  root: resolve(ROOT_DIR, 'pages-site'),
  envDir: ROOT_DIR,
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          content: [
            resolve(ROOT_DIR, 'pages-site/**/*.{html,ts,tsx}'),
            resolve(ROOT_DIR, 'src/components/landing/**/*.{ts,tsx}'),
            resolve(ROOT_DIR, 'src/components/BrandLogo.tsx'),
          ],
        }),
      ],
    },
  },
  resolve: {
    alias: {
      '@': resolve(ROOT_DIR, 'src'),
    },
  },
  plugins: [cloudflarePagesArtifacts()],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020',
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      onwarn(warning, defaultHandler) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE') return;
        defaultHandler(warning);
      },
    },
  },
});
