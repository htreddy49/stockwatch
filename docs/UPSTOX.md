# Indian stocks (NSE/BSE) with Upstox — personal use

StockWatch prices Indian stocks with your own [Upstox](https://upstox.com) account. This is set up for **one person, you**. Upstox's API terms are for the account holder's own use, so don't turn this on for other users. Only the account you set as `UPSTOX_OWNER_EMAIL` sees the Upstox controls. Other users can still add Indian stocks, but their prices come from your token, so keep this to yourself.

## How it works

Upstox access tokens last **one day**: they expire at 3:30am IST and can't be refreshed. To avoid a daily manual login:

1. Every weekday at **8:45am IST**, a scheduled job asks Upstox to send you an approval request (Upstox's "Access Token Request" flow).
2. You approve it in the **Upstox app**, or through the link Upstox sends you.
3. Upstox posts the day's token to the `upstox-notifier` function. The function checks that the token really works and belongs to your Upstox user, then stores it in a locked table (`upstox_token`). Neither the app nor any user can read that table.
4. Until 3:30am the next morning, prices, search and alerts for NSE/BSE stocks work. Alerts are checked every minute from 9:15am to 3:30pm IST, Mon–Fri.

If you miss the morning request, open **Settings → Indian stocks (Upstox) → Request Upstox login now**.

## Setup (about 10 minutes)

### 1. Create an Upstox app

1. Sign in at the [Upstox Developer portal](https://account.upstox.com/developer/apps) and create a new app.
2. **Redirect URL:** any URL you own works (it isn't used by this flow), for example `https://YOUR-PROJECT-REF.supabase.co`.
3. **Notifier URL (Postback / webhook):**
   ```
   https://YOUR-PROJECT-REF.supabase.co/functions/v1/upstox-notifier
   ```
4. Copy the **API key** (client id) and **API secret**.
5. Find your **Upstox user id** (the UCC shown in the Upstox app under your profile). It's optional, but it adds an extra check.

### 2. Server secrets

```bash
npx supabase secrets set UPSTOX_CLIENT_ID=your-api-key UPSTOX_CLIENT_SECRET=your-api-secret UPSTOX_OWNER_EMAIL=the-email-you-log-in-to-stockwatch-with UPSTOX_USER_ID=your-upstox-ucc
```

Optional: `UPSTOX_ACCESS_TOKEN` is used whenever no token has been delivered today, for example a long-lived token if your Upstox plan offers one.

### 3. Database and functions

```bash
npx supabase db push
```

```bash
npx supabase functions deploy quotes check-alerts upstox-notifier upstox-token-request
```

`db push` adds the `exchange` and `instrument_key` columns and the `upstox_token` table, and schedules the 8:45am request. The schedule uses the same Vault secrets (`project_url`, `cron_secret`) as the price-alert job.

### 4. Try it

1. In the app, go to **Settings → Indian stocks (Upstox) → Request Upstox login now** and approve the request in the Upstox app.
2. Tap **Check connection**. It should say "Connected until …".
3. Go to **Add stock → India (NSE/BSE)**, search for "Reliance" and add it.

## Good to know

- Indian stocks are added from search only, because each one needs its Upstox instrument key (for example `NSE_EQ|INE002A01018`). The same company on NSE and on BSE counts as two separate stocks.
- Amounts are shown in ₹ with Indian digit grouping. The watchlist shows separate totals for US and Indian stocks.
- "Change from yesterday" uses Upstox's previous close (`cp`).
- If Upstox isn't connected, US prices keep working, and the watchlist shows a note.
- Market holidays aren't skipped, but no alerts fire because prices don't move.
