import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/grid-battery-dispatch-dashboard/',
  plugins: [react()],
})
