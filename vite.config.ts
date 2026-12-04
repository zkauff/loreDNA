import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { localProjects } from './server/projects';
import { localAi } from './server/ai';

export default defineConfig(({ mode }) => {
  // Server-only: never use a VITE_ prefix or expose this object through define.
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'OPENAI_');
  return {
    plugins: [react(), localProjects(process.env.LOREDNA_PROJECTS_DIR ? resolve(process.env.LOREDNA_PROJECTS_DIR) : fileURLToPath(new URL('./projects', import.meta.url))),
      localAi({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL })],
    build: {
      rollupOptions: {
        output: { manualChunks: { editor: ['@tiptap/react', '@tiptap/starter-kit'] } },
      },
    },
  };
});
