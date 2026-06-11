import { defineConfig } from 'vitest/config'

// 單元測試：純邏輯 (optimizer / calc)，node 環境即可，不需 DOM。
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
