import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/app-icon.svg'],
      manifest: {
        name: 'AI Council',
        short_name: 'AI Council',
        description: 'A human-led council for multi-model debate and evaluation.',
        theme_color: '#0b1220',
        background_color: '#080e19',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: '/icons/app-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
      }
    })
  ]
})