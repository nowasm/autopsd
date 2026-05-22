import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { claudeCliPlugin } from './vite-plugin-claude-cli'

export default defineConfig({
  plugins: [react(), claudeCliPlugin()],
  resolve: {
    alias: {
      '@': '/src'
    }
  }
})
