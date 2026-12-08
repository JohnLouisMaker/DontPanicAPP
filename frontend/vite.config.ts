import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // O build do frontend vai direto para a pasta que o backend C# serve.
    outDir: '../backend/wwwroot',
    emptyOutDir: true,
  },
})
