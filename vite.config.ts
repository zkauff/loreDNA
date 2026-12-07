import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { localProjects } from './server/projects';
import { localAi } from './server/ai';
import { EnvStore } from './server/envStore';
import { rewriteCss, themeVariablesCss } from './src/lib/themes';

/** Makes every color in the app's stylesheets themeable (see src/lib/themes.ts). */
function themes(): Plugin {
  return {
    name: 'loredna-themes',
    enforce: 'pre',
    transform(code, id) {
      if (!/\/src\/.*\.css(\?|$)/.test(id)) return null;
      const { code: rewritten, colors } = rewriteCss(code);
      return { code: `${rewritten}\n${themeVariablesCss(colors)}\n`, map: null };
    },
  };
}

export default defineConfig(() => ({
  // The browser bundle uses no env variables. Vite would otherwise restart (and reload
  // the open page) whenever .env changes, including when the key is saved from the app.
  // The AI server reads .env itself, on demand, so it never reaches the browser.
  envDir: false as const,
  plugins: [themes(), react(), localProjects(process.env.LOREDNA_PROJECTS_DIR ? resolve(process.env.LOREDNA_PROJECTS_DIR) : fileURLToPath(new URL('./projects', import.meta.url))),
    localAi(new EnvStore(fileURLToPath(new URL('./.env', import.meta.url))))],
  build: {
    rollupOptions: {
      output: { manualChunks: { editor: ['@tiptap/react', '@tiptap/starter-kit'] } },
    },
  },
}));
