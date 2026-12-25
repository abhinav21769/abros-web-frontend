# Abros Healthcare Frontend

React dashboard for medicine inventory, customers, and invoices.

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

## Environment

| Variable | Description |
|----------|-------------|
| `VITE_API_URL` | Backend API URL (default: `http://localhost:3000` locally) |
| `VITE_UPI_ID` | UPI VPA for scan-to-pay QR codes (e.g. `storename@paytm`) |
| `VITE_UPI_PAYEE_NAME` | Payee name shown in UPI apps (default: `ABROS HEALTHCARE`) |

Production builds use `https://abros-healthcare.onrender.com` automatically.

The app requires login, and there is no public sign-up page. The first admin is created with the backend CLI; admins then add people in the app, under Settings → People. An **admin** can do everything. A **viewer** can look at everything and change nothing: the app hides those controls, and the API refuses the changes.

## Browser protection

`firebase.json` sends a Content-Security-Policy with every page, once per hosting target. It lists every other site the app may load from or talk to, so **a new outside script, font, image or API has to be added there too**, or browsers will block it. The local dev server does not send it.

## Deploy

```bash
npm run deploy
```

Or push to a deploy branch — GitHub Actions deploys `prod` to https://abros-healthcare.web.app and `dev` to https://abros-healthcare-dev.web.app.

The tests run first, and nothing is published when one fails.

Local one-off deploys: `npm run deploy` (prod site) or `npm run deploy:dev` (dev site).

**Live URL:** https://abros-healthcare.web.app

## Backend

API repo: [abros-web-backend](https://github.com/abhinav21769/abros-web-backend)
