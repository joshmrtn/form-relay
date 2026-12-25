import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './src/index.ts',
      wrangler: { configPath: './wrangler.jsonc' },
      remoteBindings: false,
      miniflare: {
        bindings: { TURNSTILE_SECRET: 'test-secret' },
        ratelimits: {
          RATE_LIMITER: {
            namespace_id: '1001',
            simple: { limit: 3, period: 60 },
          },
        },
      },
    }),
  ],
});
