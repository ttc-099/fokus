import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// names the offline cache after the page this build made, so a new release replaces the old one
const nameOfflineCache = (): Plugin => ({
  name: 'name-offline-cache',
  apply: 'build',
  writeBundle({ dir = 'dist' }, bundle) {
    const files = Object.keys(bundle).filter((file) => /\.(js|css)$/.test(file)).sort()
    const release = files.map((file) => file.replace(/^assets\/(index-)?|\.\w+$/g, '')).join('-')
    const path = join(dir, 'sw.js')
    const worker = readFileSync(path, 'utf8')
    if (!release || !worker.includes('"fokus-dev"')) this.error('the offline cache could not be named')
    writeFileSync(path, worker.replace('"fokus-dev"', JSON.stringify(`fokus-${release}`)))
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), nameOfflineCache()],
})
