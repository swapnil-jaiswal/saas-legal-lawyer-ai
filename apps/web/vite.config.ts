import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/** The site. The dev port comes from the CLI flag so test runs never collide. */
export default defineConfig({
  plugins: [react()],
})
