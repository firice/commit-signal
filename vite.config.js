import { defineConfig } from 'vite';

// Repository link shown in the app. Forks and CI override it via VITE_REPO_URL.
const REPO_URL = process.env.VITE_REPO_URL || 'https://github.com/firice/commit-signal';

export default defineConfig({
  // Relative assets work at GitHub Pages project paths and behind Nginx.
  base: process.env.VITE_BASE || './',
  define: {
    __REPO_URL__: JSON.stringify(REPO_URL),
  },
});
