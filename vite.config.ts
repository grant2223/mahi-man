import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Mahi Man for Business (VITE_APP=business) gets its own name and colour on the launch splash in index.html.
const bizSplash = (): Plugin => ({
  name: 'biz-splash',
  transformIndexHtml(html) {
    if (process.env.VITE_APP !== 'business') return html
    return html
      .replace('<b>Mahi Man</b><span>Get Help On Demand</span>', '<b>Mahi Man</b><span>for Business</span>')
      .replace(/radial-gradient\(120% 90% at 85% 0%?,#1a9c72 0%,#0b6b4f 50%,#064230 100%\)/, 'radial-gradient(120% 90% at 85% 0%,#2a3a50 0%,#101828 55%,#0a0f1a 100%)')
      .replace('<meta name="theme-color" content="#0B6B4F" />', '<meta name="theme-color" content="#101828" />')
      .replace('<title>Mahi Man</title>', '<title>Mahi Man for Business</title>')
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), bizSplash()],
})
