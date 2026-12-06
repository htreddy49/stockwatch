# Turning on Google and Apple sign-in

The buttons stay hidden until a provider is switched on in Supabase, so you can do this whenever you're ready.
Replace `YOUR-REF` below with your Supabase project ref (the `xxxx` in `https://xxxx.supabase.co`).

## 0. Allow the app's return addresses (once)

Supabase Dashboard → **Authentication → URL Configuration → Redirect URLs**, add:

| Address | Used by |
|---|---|
| `stockwatch://auth/callback` | the installed iOS/Android app |
| `exp://**` | testing in Expo Go (remove before launch if you like) |
| `http://localhost:8081/auth/callback` | web while developing |
| `https://YOUR-WEB-DOMAIN/auth/callback` | the live web version |

## 1. Google (free, about 10 minutes)

1. Go to <https://console.cloud.google.com>, create a project (e.g. "StockWatch").
2. **Google Auth Platform → Branding**: app name "StockWatch", your support email. **Audience**: External.
3. **Clients → Create client** → type **Web application**.
   - **Authorized redirect URIs**: `https://YOUR-REF.supabase.co/auth/v1/callback`
4. Copy the **Client ID** and **Client secret**.
5. Supabase → **Authentication → Sign In / Providers → Google**: turn it on, paste both, save.
6. When you're ready for the public: Google Auth Platform → **Audience → Publish app**. (Only email and profile are requested, so no Google review is needed. If you add a logo, Google verifies the branding first.)

That's it. "Continue with Google" now appears on all platforms, Expo Go included.

## 2. Apple (needs the Apple Developer Program, $99/year)

Apple sign-in is **required by the App Store** for any iPhone app that offers Google sign-in, so do this before submitting.

At <https://developer.apple.com/account/resources>:

1. **Identifiers → App IDs**: open (or create) `com.stockwatch.app` and tick **Sign in with Apple**. This powers the native sheet on iPhone.
2. **Identifiers → Services IDs → +**: create `com.stockwatch.app.web`, tick **Sign in with Apple → Configure**:
   - Domain: `YOUR-REF.supabase.co`
   - Return URL: `https://YOUR-REF.supabase.co/auth/v1/callback`

   This powers Apple sign-in on Android and web.
3. **Keys → +**: tick **Sign in with Apple**, pick the App ID, download the `.p8` file. Note the **Key ID** and your **Team ID** (top right of the page).
4. Supabase → **Authentication → Sign In / Providers → Apple**: turn it on.
   - **Client IDs**: `com.stockwatch.app,com.stockwatch.app.web`
   - **Secret key**: generate it from the `.p8` file, Team ID, Key ID and Services ID (Supabase's Apple provider page links to a generator).
5. ⚠️ **That secret key expires after 6 months.** Put a reminder in your calendar to generate a new one, or Apple sign-in on Android/web stops working. (Native iPhone sign-in doesn't use it.)

To try the native iPhone sheet you need a development build: Expo Go uses Expo's own app ID, not yours.

```bash
npx eas-cli@latest build --profile development --platform ios
```

## Good to know

- Signing in with Google or Apple using the **same email** as an existing password account logs into that same account (Supabase links them).
- With Apple's **Hide My Email**, the account gets an `@privaterelay.appleid.com` address. Alerts still work, since they go by push, not email.
- **Before App Store submission:** Apple asks apps that use Sign in with Apple to also revoke the Apple token when someone deletes their account. That needs one more server step (storing Apple's token and calling Apple's revoke API from the `delete-account` function), which isn't built yet. Ask for it when you're preparing the iOS release.
