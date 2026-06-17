# MPC - Movie Priority Queue

To run this application:

```bash
pnpm install
pnpm run dev
```

To build this application for production:

```bash
pnpm run build
```

This project uses [Vitest](https://vitest.dev/) for testing. You can run the tests with:

```bash
pnpm run test
```

This project uses [Tailwind CSS](https://tailwindcss.com/) for styling.
This project uses [Biome](https://biomejs.dev/) for linting and formatting. The following scripts are available:


```bash
pnpm run lint
pnpm run format
pnpm run check
```

This project uses [TanStack Router](https://tanstack.com/router) with file-based routing. Routes are managed as files in `src/routes`.

## Deploy (Cloudflare Workers)

Realtime collaboration runs on a Durable Object (`GroupRoom`, one per group). The database stays on Neon — `postgres.js` connects directly over `nodejs_compat` TCP sockets.

```bash
wrangler login
# Set production secrets (once):
wrangler secret put DATABASE_URL
wrangler secret put SESSION_SECRET
wrangler secret put TMDB_API_KEY
wrangler secret put WEBAUTHN_RP_ID
wrangler secret put WEBAUTHN_ORIGIN

pnpm deploy        # vite build && wrangler deploy
pnpm cf-preview    # build + run locally in workerd
```

DB migrations are unchanged and run against Neon directly: `pnpm db:migrate`.
