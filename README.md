# StockWatch

A simple stock watchlist for iOS, Android and web. Track the stocks you want to buy and the ones you own, see your profit or loss at a glance, and get a push notification when a stock hits your buy or sell price. Works with **US stocks** (Finnhub) and **Indian stocks on NSE/BSE** (your own Upstox account).

| Watchlist | Add a stock | Dark mode |
|---|---|---|
| ![](docs/screenshots/watchlist.png) | ![](docs/screenshots/add-stock.png) | ![](docs/screenshots/watchlist-dark.png) |

## What it does

- **Watching a stock:** set the price you want to buy at. You get an alert when the price **drops to** it.
- **Own a stock:** enter what you paid and how many shares. The app shows your **profit or loss** live, and you can set a sell price to get an alert when the price **rises to** it.
- **Bought more than once?** Add each purchase (price, shares, date). The app works out your **average cost** and total shares, and profit/loss uses them.
- Each card shows the current price and the **change from yesterday's close**.
- The top of the list shows the total value and profit or loss of everything you own.
- Each alert fires **once**. It re-arms when you change the target or tap "Turn alert back on".
- **Indian stocks (NSE/BSE):** switch Add stock to "India". Prices are in ₹ and come from your own Upstox account (personal use, see [docs/UPSTOX.md](docs/UPSTOX.md)).
- Log in with email and password, or **Continue with Google / Apple** (native Apple sheet on iPhone). Forgot password works with a 6-digit code from email. You can delete your account in Settings.

## How it's built

| Part | Technology |
|---|---|
| App (iOS, Android, web) | React Native + Expo SDK 58, Expo Router, TypeScript |
| Login and database | Supabase (Auth + Postgres with Row-Level Security) |
| Stock prices | Finnhub (US) and Upstox (India), called only from Supabase Edge Functions so no API key or token ever ships in the app |
| Alerts | `check-alerts` Edge Function, run every minute by `pg_cron` while the US or Indian market is open, sends notifications through Expo Push |

```
src/app/            screens (file-based routes)
  (auth)/           login, signup, forgot-password       (only when signed out)
  (app)/(tabs)/     watchlist, settings                  (only when signed in)
  (app)/add.tsx     search + add a stock
  (app)/edit/[id]   edit / re-arm alert / remove
src/components/     StockCard, StockForm, UI building blocks
src/lib/            Supabase client, API calls, formatting, push registration
supabase/
  migrations/       tables, security policies, triggers, alert schedule, purchases/average cost
  functions/        quotes, check-alerts, delete-account (+ shared rules and tests)
```

Each owned stock has a list of purchases. The database keeps the stock's `buy_price` (average cost) and `quantity` (total shares) in sync with that list using triggers, so the alert checker never has to know about individual purchases.

The profit/loss and "target hit" rules live in one file (`supabase/functions/_shared/rules.ts`) that both the app and the server import, so they always agree.

### Security
- **Row-Level Security** on every table: users can only read or change their own rows (tested against Postgres).
- Login sessions are stored in the phone's **encrypted keychain/keystore** (`expo-secure-store`). Google/Apple sign-in uses the **PKCE** flow, and native Apple sign-in uses a one-time nonce.
- Stock API key, service-role key and cron secret exist **only on the server**.
- The daily Upstox token sits in a table that no app user can read. It's accepted only after Upstox confirms it belongs to your Upstox account, and only your account can request a new one.
- Input is validated in the app and again by database constraints (symbol format, positive numbers, 50-stock cap).
- The alert job is protected by a shared secret, and each hit is claimed atomically so you never get a duplicate notification.

---

## Setup (about 15 minutes)

You need: Node 20+, a free [Supabase](https://supabase.com) account and a free [Finnhub](https://finnhub.io) API key.

### 1. Install

```bash
npm install
```

### 2. Create the Supabase project

1. Create a new project at supabase.com.
2. Copy `.env.example` to `.env` and fill in the **Project URL** and **anon public key** (Dashboard → Project Settings → API).

### 3. Set up the database and server functions

```bash
npx supabase login
```

```bash
npx supabase link --project-ref YOUR-PROJECT-REF
```

```bash
npx supabase db push
```

Choose a long random string to use as the cron secret, then:

```bash
npx supabase secrets set FINNHUB_API_KEY=your-finnhub-key CRON_SECRET=your-random-string
```

```bash
npx supabase functions deploy quotes check-alerts delete-account
```

Then in the Supabase **SQL Editor**, run this once, so the every-minute job can call the alert function:

```sql
select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'project_url');
select vault.create_secret('your-random-string', 'cron_secret');
```

### 4. Email settings (Dashboard → Authentication)

- **Emails → Reset Password** template: add the code so people can type it in the app, e.g. `Your code is {{ .Token }}`.
- Email confirmation for sign-up is on by default. Keep it on for production.
- Supabase's built-in email sender is rate-limited. Before launch, add your own SMTP (Authentication → SMTP Settings).

### 4b. Google and Apple sign-in (optional, any time)

Follow [docs/SOCIAL_LOGIN.md](docs/SOCIAL_LOGIN.md). The buttons appear by themselves once a provider is switched on in Supabase.

### 4c. Indian stocks with Upstox (optional, personal use)

Follow [docs/UPSTOX.md](docs/UPSTOX.md). It covers creating an Upstox app, three secrets, and deploying `upstox-notifier` and `upstox-token-request`.

| Indian stocks | Search NSE/BSE | Upstox connection |
|---|---|---|
| ![](docs/screenshots/india-watchlist.png) | ![](docs/screenshots/india-search.png) | ![](docs/screenshots/india-settings.png) |

### 5. Run the app

```bash
npx expo start
```

Then press `w` for web, or scan the QR code with the **Expo Go** app on your phone.

### 6. Push notifications on a phone

Push needs an Expo project ID and a development build (Expo Go doesn't support remote push on Android):

```bash
npx eas-cli@latest init
```

```bash
npx eas-cli@latest build --profile development --platform android
```

For iOS you also need an Apple Developer account ($99/year). EAS walks you through the push certificate.

To test an alert outside market hours, set a target the current price has already passed, then call:

```bash
curl -X POST "https://YOUR-PROJECT-REF.supabase.co/functions/v1/check-alerts?force=1" -H "x-cron-secret: your-random-string"
```

### 7. Publish to the stores

```bash
npx eas-cli@latest build --profile production --platform all
```

```bash
npx eas-cli@latest submit --platform ios
```

For the web version: `npx expo export --platform web`, then upload the `dist/` folder to any static host.

---

## Checks

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

Server function tests (fake Finnhub, Upstox, database and push):

```bash
npx deno test --allow-env --allow-net=127.0.0.1 supabase/functions/tests/
```

## Limits to know

- Finnhub's free tier allows about **60 requests per minute**. The alert job checks up to 40 symbols per minute and rotates if there are more. For many users, upgrade the plan or switch provider (`supabase/functions/_shared/finnhub.ts` is the only file to change).
- Alerts run during regular market hours: US 9:30am–4pm ET, India 9:15am–3:30pm IST, Mon–Fri. Market holidays aren't skipped, but no alerts fire because prices don't move.
- Indian prices need that day's Upstox approval (one tap in the Upstox app each weekday morning).
- Prices may be delayed. Tracking only, not financial advice.
