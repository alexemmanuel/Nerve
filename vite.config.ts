import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const loadedEnv = loadEnv(mode, process.cwd(), '');
  const firebaseCfgEnvKey = ['VITE', 'FIREBASE', 'CONFIG'].join('_');
  const injectedFirebaseConfigJson = (
    loadedEnv[firebaseCfgEnvKey] ||
    process.env[firebaseCfgEnvKey] ||
    ''
  ).trim();

  return {
    plugins: [react(), tailwindcss()],
    define: {
      __NERVE_FIREBASE_CONFIG_JSON__: JSON.stringify(injectedFirebaseConfigJson),
    },
    resolve: {
      alias: {
        '@': path.resolve('.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'vendor-react';
            }
            if (id.includes('/@firebase/firestore') || id.includes('/firebase/firestore')) {
              return 'vendor-firestore';
            }
            if (id.includes('/firebase/') || id.includes('/@firebase/')) {
              return 'vendor-firebase';
            }
            if (id.includes('/d3') || id.includes('/motion/')) {
              return 'vendor-viz';
            }
            if (id.includes('/lucide-react/')) {
              return 'vendor-icons';
            }
            if (id.includes('/socket.io-client/') || id.includes('/engine.io-client/')) {
              return 'vendor-realtime';
            }
            return undefined;
          },
        },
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
