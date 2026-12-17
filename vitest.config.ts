import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: { name: 'offline', include: ['test/**/*.test.ts'], exclude: ['test/live.test.ts'] },
      },
      {
        // Real B2 and the Hugging Face Hub: uploads a model revision, loads it back, cleans up.
        test: { name: 'live', include: ['test/live.test.ts'], testTimeout: 600_000, hookTimeout: 600_000 },
      },
    ],
  },
})
