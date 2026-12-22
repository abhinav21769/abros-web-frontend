import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

const getCommit = () => {
  try {
    const sha = process.env.GITHUB_SHA || execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
    return String(sha).trim().slice(0, 7)
  } catch {
    return 'local'
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Shown in the sidebar (components/AppVersion.jsx).
  define: {
    'import.meta.env.APP_VERSION': JSON.stringify(version),
    'import.meta.env.APP_COMMIT': JSON.stringify(getCommit()),
    'import.meta.env.APP_BUILT_AT': JSON.stringify(new Date().toISOString()),
  },
  server: {
    port: 5173,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/tests/setup.js',
    css: false,
  },
})
