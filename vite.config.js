import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  // Na GitHub Pages aplikacija živi na /web-aplikacija-popis/, lokalno na /
  base: command === 'build' || isPreview ? '/web-aplikacija-popis/' : '/',
  // Dostupno i s mobitela u istoj Wi-Fi mreži (http://<IP računala>:5173)
  server: { host: true },
}))
