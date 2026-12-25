# form-relay

A small Cloudflare Worker that receives contact form submissions from a static
site and passes them on. It is built for a site hosted on GitHub Pages, where
there is no server to post a form to.

> **Status:** in progress. `POST /contact` validates submissions but does not
> deliver them anywhere yet, so don't point a live form at it.

## `POST /contact`

Send the form as `application/x-www-form-urlencoded` or `multipart/form-data`.
Values are trimmed before they are checked.

| Field     | Rules                                         |
| --------- | --------------------------------------------- |
| `name`    | Required, up to 100 characters, a single line |
| `email`   | Required, up to 254 characters, `x@y.z` shape |
| `message` | Required, up to 5,000 characters              |
| `website` | Honeypot: hide it from people, leave it empty |

### JSON responses

Requests that send `Accept: application/json` get JSON. `fetch` does **not**
send that header by default, so set it yourself, or you will get a redirect
instead:

```js
const res = await fetch('https://<your-worker>/contact', {
  method: 'POST',
  headers: { Accept: 'application/json' },
  body: new FormData(form),
});
const result = await res.json();
```

Leave `Content-Type` unset: the browser fills it in for `FormData`.

Only pages on an allowed origin can read the response (see
[Configuration](#configuration)). Don't add custom headers or send a JSON body:
browsers would then send a CORS preflight request first, which the Worker
doesn't support.

| Status | Body                                            | When                           |
| ------ | ----------------------------------------------- | ------------------------------ |
| `200`  | `{"ok":true}`                                   | Accepted, or honeypot filled   |
| `400`  | `{"ok":false,"error":"bad_request"}`            | The form can't be parsed       |
| `415`  | `{"ok":false,"error":"unsupported_media_type"}` | The body isn't a form          |
| `422`  | `{"ok":false,"errors":{"email":"invalid"}}`     | One or more fields are invalid |

Each field in `errors` has one code: `required`, `too_long` or `invalid`.

### Redirects

Any other request, such as a plain HTML form post without JavaScript, gets a
`303` redirect to the site set by `SITE_URL`:

- Accepted, or honeypot filled: `/contact/thanks`
- Any error: `/contact#form-error`

The site provides both pages. Give a hidden error message the id `form-error`
and show it with CSS, so it works without JavaScript:

```css
#form-error:not(:target) {
  display: none;
}
```

## Configuration

Set these under `vars` in `wrangler.jsonc`, then run `pnpm cf-typegen`:

- `SITE_URL`: the origin of the site the form lives on, such as
  `https://example.com`. Redirects go there, and its scripts can read the JSON
  responses.
- `EXTRA_ORIGINS`: a list of other origins whose scripts can read the JSON
  responses, such as a local development server. Each must match exactly,
  including the scheme and port, with no trailing slash.

This controls who can read responses, not who can send a form, so it doesn't
stop spam.

## Planned behavior

- `POST /contact` also checks a Cloudflare Turnstile token.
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
