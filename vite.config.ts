import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 開發：一般 Vite dev server（HMR、preview 驗證）。
// 建置：vite-plugin-singlefile 把 JS/CSS 全部內嵌進單一 dist/index.html，
//       無外部 module fetch → 可直接雙擊 (file://) 開啟做 pitch 展示。
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  server: {
    proxy: {
      // 開發時前端 /api/* 轉到後端服務 (server/ 預設跑 :8787)
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2018',
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000000,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
})
