# Live Color 3D

Live Color 3D (by STLWKR) is a 3D coloring book. The name lives in `lib/brand.ts`. Change that file to rename the app in the UI, the document title, and the web manifest. A customer opens a page (a model), colors it, and orders a real print of that coloring. William Steele prints it on his Bambu Lab H3C in Willacoochee and ships it. The paid order is stored with a Bambu Studio 3MF. A webhook (and optional email) can hand that order to his Print Shop Sales bot.

The same screens are meant to be wrapped later as an iPad and iPhone app with Capacitor. Routes stay ordinary pages (`/`, `/paint`, `/quote`, `/checkout`, `/order`, `/admin`). Controls are pointer events and buttons at least 44px tall, including Apple Pencil, finger orbit, and pinch zoom. Nothing is hover-only. Safe areas are respected on the coloring toolbar. When the App Store build starts: `npm install @capacitor/core @capacitor/ios`, `npx cap init`, `npx cap add ios`, and point the webview at this server. The painter does not have to be rewritten.

The painter, quote, and checkout are original. See `NOTICE.md` for what was referenced and what was not copied.

## Run locally

```bash
npm install
npm run generate:examples
cp .env.example .env.local
# set ADMIN_PASSWORD to 8 or more characters
npm run dev
```

Open http://127.0.0.1:3000 unless you pass a port: `npx next dev -p 47231`.

```bash
npm test
```

## What William has to set

| Need | Where |
| --- | --- |
| Shop-desk password | `ADMIN_PASSWORD` (8+ characters) |
| Real prices | Shop desk → Prices. Seed rates are placeholders and the site says so until he turns the warning off. |
| Bed size | Same screen. 256 mm is a placeholder until he confirms the H3C volume. |
| Filaments actually on the rack | Shop desk → Filaments. Defaults are eight Bambu PLA Basic colors. |
| Real catalog models | Shop desk → Catalog. The coin and star are examples and are labeled that way. |
| Stripe test key **or** PayPal sandbox | `STRIPE_SECRET_KEY` must start with `sk_test_`. Live keys are refused. PayPal uses `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` and only talks to `api-m.sandbox.paypal.com`. |
| Stripe webhook signing secret | `STRIPE_WEBHOOK_SECRET`, endpoint `https://YOUR_DOMAIN/api/stripe/webhook` |
| Public site URL | `PUBLIC_BASE_URL`, so the 3MF link in the webhook is absolute |
| Print Shop Sales bot | `ORDER_WEBHOOK_URL` — left unset in this repo. POST JSON on each newly paid order. |
| Email, optional | `ORDER_NOTIFY_EMAIL` and `SMTP_URL`. Left unset. If the address is set without SMTP, the order records that email was skipped. |

`PAYMENT_MODE=auto` uses Stripe test when `sk_test_` is set, PayPal sandbox when those credentials are set, and the built-in sandbox card otherwise. `PAYMENT_MODE=sandbox` forces the built-in card. The sandbox card is `4242 4242 4242 4242`. `4000 0000 0000 0002` is declined. No charge is made.

Orders and uploads live in `DATA_DIR` (default `./data`). That directory needs a real disk. Do not run more than one server against the same folder.

## Webhook body

`POST` `application/json` to `ORDER_WEBHOOK_URL`:

- `event`: `order.paid` or `order.updated`
- `sandbox`: true when the built-in card was used
- `order.id`, `order.status`, `order.customer`, `order.quote`, `order.model`
- `order.downloadUrl`: link to the painted 3MF (`/api/orders/:id/file?token=…`)

The shop desk can resend a paid order to the bot.

## Deploy

This app is a Next.js Node server plus a data directory. Serverless hosts that throw the disk away (a plain Vercel or Netlify function, or a Cloudflare Worker) will lose orders. Use a container with a volume.

### Docker on a VPS

```bash
docker build -t stlwkr .
docker run -d --name stlwkr -p 8080:8080 \
  -v stlwkr-data:/app/data \
  --env-file .env \
  -e DATA_DIR=/app/data \
  -e PUBLIC_BASE_URL=https://shop.example.com \
  stlwkr
```

Put Caddy or nginx in front for HTTPS, and point `PUBLIC_BASE_URL` at that origin.

### Railway

1. Push this repo and create a Railway service from it (Dockerfile).
2. Add a volume mounted at `/app/data`.
3. Set `DATA_DIR=/app/data`, `ADMIN_PASSWORD`, `PUBLIC_BASE_URL`, and the payment and webhook variables from the table above.
4. Railway sets `PORT`. The start script listens on it.
5. Open the generated URL, sign in at `/admin`, replace the placeholder prices, and place a sandbox order before sharing the link.

### Render

1. New Web Service → Docker.
2. Add a persistent disk mounted at `/app/data`.
3. Set the same environment variables as Railway.
4. Health check path: `/api/health`.

### Fly.io

```bash
fly launch --dockerfile Dockerfile --no-deploy
fly volumes create stlwkr_data --size 1
```

In `fly.toml`, mount the volume at `/app/data`, set `DATA_DIR=/app/data`, then `fly secrets set` for `ADMIN_PASSWORD` and the payment keys, and `fly deploy`.

### Vercel, Netlify, and Cloudflare

These can build the Next.js app, and they cannot keep the order folder:

- **Vercel**: deploying here would serve the UI, but there is no durable disk, so the painted 3MF and the order list would disappear. Use Railway, Render, Fly, or the VPS container instead.
- **Netlify**: same limit. Do not use a Netlify function as the shop server.
- **Cloudflare Workers / Pages**: no durable local disk. R2 is not wired up in this version. Run the container on a Fly machine or a VPS.

## Tests

`npm test` covers the paint codes, a cube’s volume, brush/fill, the quote math, a 3MF round-trip, live-key refusal, and the sandbox card.

An end-to-end sandbox run is `npx tsx scripts/e2e-sandbox.ts http://127.0.0.1:PORT` while the app is running with `ORDER_WEBHOOK_URL` pointed at `node scripts/webhook-receiver.mjs`.
