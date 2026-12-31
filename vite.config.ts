import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Mengubah flag env ("1", "true", "yes") menjadi boolean.
 * Menghindari bug klasik JS di mana string "0" atau "false" dianggap true.
 */
const isEnvTrue = (value?: string): boolean =>
  ['1', 'true', 'yes'].includes((value ?? '').trim().toLowerCase());

/**
 * Menentukan base path otomatis sesuai target deployment:
 * - Dev server lokal  -> '/'
 * - Single-file HTML  -> './'
 * - Override manual   -> VITE_BASE_PATH (mis. '/Taru-drink/')
 * - Vercel            -> '/'
 * - GitHub Pages      -> '/<nama-repo>/' (peka huruf besar-kecil)
 * - Fallback static   -> './'
 */
function resolveBasePath(options: {
  isDevServer: boolean;
  isSingle: boolean;
  envBase?: string;
}): string {
  if (options.isDevServer) return '/';
  if (options.isSingle) return './';

  const manualBase = options.envBase?.trim();
  if (manualBase) {
    return manualBase.endsWith('/') ? manualBase : `${manualBase}/`;
  }

  if (isEnvTrue(process.env.VERCEL)) return '/';

  if (isEnvTrue(process.env.GITHUB_ACTIONS) && process.env.GITHUB_REPOSITORY) {
    const [, repoName] = process.env.GITHUB_REPOSITORY.split('/');
    if (repoName && !repoName.endsWith('.github.io')) {
      return `/${repoName}/`;
    }
    return '/';
  }

  return './';
}

export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const isDevServer = command === 'serve' && !isPreview;
  const isDevMode = mode === 'development';
  const isSingle = isEnvTrue(process.env.SINGLE ?? env.SINGLE);

  const base = resolveBasePath({
    isDevServer,
    isSingle,
    envBase: process.env.VITE_BASE_PATH ?? env.VITE_BASE_PATH,
  });

  return {
    base,

    plugins: [
      react(),
      tailwind(),
      ...(isSingle ? [viteSingleFile()] : []),
    ],

    css: {
      devSourcemap: true,
    },

    server: {
      host: true,
      port: 5173,
      strictPort: false,
      open: false,
    },

    preview: {
      host: true,
      port: 4173,
      strictPort: false,
    },

    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      emptyOutDir: true,
      target: 'es2020',
      sourcemap: isDevMode,
      cssCodeSplit: !isSingle,
      reportCompressedSize: true,
      chunkSizeWarningLimit: isSingle ? 100_000 : 1_000,
    },
  };
});
