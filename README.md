# form-relay

A small Cloudflare Worker that receives contact form submissions from a static
site and passes them on. It is built for a site hosted on GitHub Pages, where
there is no server to post a form to.

> **Status:** early scaffold. `POST /contact` answers `501 Not Implemented`
> until the handler is written.

## Planned behavior

- `POST /contact` accepts a name, email address and message, validates them, and
  checks a honeypot field and a Cloudflare Turnstile token.
- It answers in two ways: JSON for pages that submit with `fetch`, and a `303`
  redirect back to the site for plain HTML form posts, so visitors never land on
  a third-party page.
- Each submission is normalized into one documented JSON shape and handed to one
  or more "sinks". The first sink sends an email; others (such as storage for a
  CRM) can be added without changing the site.

## Requirements

- Node.js 26 or later
- [pnpm](https://pnpm.io/) (this repo uses pnpm only: run tools with
  `pnpm exec`, not `npx`)
- A Cloudflare account, for deploying

## Development

```sh
pnpm install
pnpm dev          # local server on http://localhost:8787
pnpm test         # tests run inside the Workers runtime (Vitest)
pnpm typecheck
pnpm lint
pnpm format:check
```

`pnpm install` generates the binding types (`worker-configuration.d.ts`, not
committed). After changing `wrangler.jsonc`, regenerate them with
`pnpm cf-typegen`.

## Deploying

```sh
pnpm exec wrangler login
pnpm deploy
```

Secrets are set with `pnpm exec wrangler secret put <NAME>` and are never
committed. For local development, put them in a `.dev.vars` file, which is
ignored by git.

## Contributing

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/),
  with a subject of 50 characters or fewer. A commit-msg hook checks this.
- Changes go through pull requests, which are merged by rebase.

## License

[MIT](LICENSE)
