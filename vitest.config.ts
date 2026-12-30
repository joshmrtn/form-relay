import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The log sink prints every submission the tests make.
  test: { silent: 'passed-only' },
  plugins: [
    cloudflareTest({
      main: './src/index.ts',
      wrangler: { configPath: './wrangler.jsonc' },
      remoteBindings: false,
      miniflare: {
        bindings: {
          TURNSTILE_SECRET: 'test-secret',
          LOG_SUBMISSIONS: 'true',
          // Off, whatever .dev.vars says. The email tests use their own.
          EMAIL_TO: '',
        },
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
