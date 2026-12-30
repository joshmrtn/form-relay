# form-relay

A small Cloudflare Worker that receives contact form submissions from a static
site and passes them on. It is built for a site hosted on GitHub Pages, where
there is no server to post a form to.

Each message is emailed to you, and replying to it writes to the visitor.

## `POST /contact`

Send the form as `application/x-www-form-urlencoded` or `multipart/form-data`.
Values are trimmed before they are checked.

| Field     | Rules                                         |
| --------- | --------------------------------------------- |
| `name`    | Required, up to 100 characters, a single line |
| `email`   | Required, up to 254 characters, `x@y.z` shape |
| `message` | Required, up to 5,000 characters              |
| `website` | Honeypot: hide it from people, leave it empty |

The form also needs a [Turnstile](https://developers.cloudflare.com/turnstile/)
widget, which adds its token as `cf-turnstile-response`. Turnstile needs
JavaScript, so show visitors without it another way to get in touch, for example
in a `<noscript>` element.

If Cloudflare can't be reached to check a token, the message is accepted anyway,
so an outage doesn't lose messages.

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

| Status | Body                                            | When                                       |
| ------ | ----------------------------------------------- | ------------------------------------------ |
| `200`  | `{"ok":true}`                                   | Delivered, or honeypot filled              |
| `400`  | `{"ok":false,"error":"bad_request"}`            | The form can't be parsed                   |
| `403`  | `{"ok":false,"error":"turnstile_failed"}`       | The Turnstile token is missing or rejected |
| `413`  | `{"ok":false,"error":"too_large"}`              | The request body is over the size limit    |
| `415`  | `{"ok":false,"error":"unsupported_media_type"}` | The body isn't a form                      |
| `422`  | `{"ok":false,"errors":{"email":"invalid"}}`     | One or more fields are invalid             |
| `429`  | `{"ok":false,"error":"rate_limited"}`           | Too many posts from this IP address        |
| `502`  | `{"ok":false,"error":"delivery_failed"}`        | The message couldn't be delivered          |

Each field in `errors` has one code: `required`, `too_long` or `invalid`.

A token works once. After a `403` or `502`, call `turnstile.reset()` before the
visitor tries again. A `422` doesn't use up the token.

### Redirects

Any other request, such as a plain HTML form post when the page's own script
didn't load, gets a `303` redirect to the site set by `SITE_URL`:

- Delivered, or honeypot filled: `/contact/thanks`
- Any error: `/contact#form-error`

The site provides both pages. Give a hidden error message the id `form-error`
and show it with CSS, so it doesn't depend on a script:

```css
#form-error:not(:target) {
  display: none;
}
```

## Submissions

Each accepted form becomes one JSON object:

```json
{
  "id": "0b0e6a4e-3c1f-4c55-9d5e-2f6f3b8f7a10",
  "received_at": "2026-01-31T09:30:00.000Z",
  "source": "https://example.com",
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "message": "Hello!",
  "turnstile_verified": true
}
```

- `received_at` is in UTC.
- `source` is the origin of `SITE_URL`.
- `turnstile_verified` is `false` when Cloudflare couldn't be reached to check
  the token.

### Sinks

A sink is somewhere submissions are sent. Every configured sink gets every
submission. If at least one delivers it, the visitor sees a success. If they all
fail, or none are configured, the visitor gets an error and can try again.

To add one, implement `Sink` in `src/sinks.ts` and return it from
`configuredSinks`.

- **Email** sends each submission to `EMAIL_TO` as plain text, using
  Cloudflare's
  [Email Service](https://developers.cloudflare.com/email-service/). Replies go
  to the visitor. The email has a warning if Turnstile couldn't check the
  message.
- **Log** prints submissions to the console, for local development. Turn it on
  with `LOG_SUBMISSIONS`.

## Privacy

- Name, email address and message go to the configured sinks. The Worker doesn't
  store them, and leaves them out of its own logs unless `LOG_SUBMISSIONS` is
  on.
- The visitor's IP address is used for rate limiting and sent to Turnstile. It
  isn't part of the submission.
- Cloudflare's request logs are turned off (`invocation_logs` in
  `wrangler.jsonc`), because they include headers with the visitor's IP address.
- Turnstile runs in the visitor's browser and is provided by Cloudflare.

A site that uses form-relay should have a privacy policy that covers this,
including where its sinks send messages and how long they are kept.

## Configuration

Set these under `vars` in `wrangler.jsonc`, then run `pnpm cf-typegen`:

- `SITE_URL`: the origin of the site the form lives on, such as
  `https://example.com`. Redirects go there, and its scripts can read the JSON
  responses.
- `EXTRA_ORIGINS`: a list of other origins whose scripts can read the JSON
  responses, such as a local development server. Each must match exactly,
  including the scheme and port, with no trailing slash.
- `MAX_BODY_BYTES`: the largest request body accepted, 65536 (64 KB) by default.
  The longest valid form needs about 50,000 bytes when URL-encoded, because
  characters in some languages take up 9 bytes each.
- `EMAIL_FROM`: the address emails are sent from. Its domain must be set up for
  Email Sending, but the mailbox doesn't have to exist.
- `LOG_SUBMISSIONS`: `"true"` prints every submission to the console. Only use
  it for local development: on a deployed Worker it would put personal data in
  Cloudflare's logs.

These origins control who can read responses, not who can send a form, so they
don't stop spam.

`ratelimits` in the same file sets how many posts each IP address can make, 10
per minute by default. Every post counts, including ones with mistakes. The
period must be 10 or 60 seconds. Cloudflare counts approximately, and separately
in each of its locations, so this slows down a noisy sender but isn't an exact
cap.

`TURNSTILE_SECRET` is the secret key of your Turnstile widget. Set it with
`pnpm exec wrangler secret put TURNSTILE_SECRET`.

`EMAIL_TO` is the address that receives the emails. It is a secret too, which
keeps it out of the repo. Set it with `pnpm exec wrangler secret put EMAIL_TO`.

## Requirements

- Node.js 26 or later
- [pnpm](https://pnpm.io/) (this repo uses pnpm only: run tools with
  `pnpm exec`, not `npx`)
- A Cloudflare account, for deploying

## Development

```sh
pnpm install
cp .dev.vars.example .dev.vars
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

Create a
[Turnstile widget](https://developers.cloudflare.com/turnstile/get-started/) for
your site's hostname. Then set up email in the Cloudflare dashboard, under
**Compute > Email Service**:

- Add the address that should receive messages as a destination address, and
  click the link in the email you get. Sending to a verified address is free.
- Onboard the domain of `EMAIL_FROM` for Email Sending. It must use Cloudflare's
  DNS.

Set both secrets before the first deploy. When Wrangler offers to create the
Worker, say yes.

```sh
pnpm exec wrangler login
pnpm exec wrangler secret put TURNSTILE_SECRET
pnpm exec wrangler secret put EMAIL_TO
pnpm run deploy
```

Use `pnpm run deploy`, not `pnpm deploy`, which is a different, built-in pnpm
command.

Secrets are set with `pnpm exec wrangler secret put <NAME>` and are never
committed. For local development they go in `.dev.vars`, which is ignored by
git. `.dev.vars.example` has a public Turnstile test key that accepts every
token. Its matching site key is `1x00000000000000000000AA`.

## Contributing

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/),
  with a subject of 50 characters or fewer. A commit-msg hook checks this.
- Changes go through pull requests, which are merged by rebase.

## License

[MIT](LICENSE)
