import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { localProjects } from './server/projects';

export default defineConfig({
  plugins: [react(), localProjects(fileURLToPath(new URL('./projects', import.meta.url)))],
  build: {
    rollupOptions: {
      output: { manualChunks: { editor: ['@tiptap/react', '@tiptap/starter-kit'] } },
    },
  },
});
