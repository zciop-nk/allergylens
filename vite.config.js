import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Amplify Gen 3 sets AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY for
// the build and for `aws amplifygen3 local run`. Both values are safe in browser
// code (the publishable key only grants the anon role; RLS still applies).
// We pass them through Vite `define` so the browser bundle can read them.
// When they are absent (plain `npm run dev`), the app runs in demo mode with
// src/lib/mock.js and prototype/index.html shows the same flow.
export default defineConfig(() => ({
  plugins: [react()],
  define: {
    __BACKEND_URL__: JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    __BACKEND_KEY__: JSON.stringify(process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''),
  },
  server: { port: 5173 },
}))
