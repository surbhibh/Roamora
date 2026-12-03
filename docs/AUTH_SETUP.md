# Authentication setup and testing

## Current behaviour

- **Log in** and **Sign up** are clear, separate options. Both use email magic links (no password required).
- In Log in mode, Supabase is asked **not** to create a new account automatically.
- In Sign up mode, Supabase may create an account, subject to the configured Supabase email confirmation settings.
- After a successful request, the UI shows a confirmation with the destination email address.
- After signing out, a visible signed-out confirmation appears.
- Existing sessions are restored by Supabase JS automatically; explicit sign-out ends the session.
- Invitation query parameters are preserved through both email-link and Google OAuth redirects.
- All existing trips and expenses remain tied to the user's Supabase account.

## Optional Google sign-in: required one-time configuration

The Google button is **hidden until Google OAuth is configured**. Do not enable the flag first.

1. Open Google Cloud Console > Google Auth Platform > Clients: https://console.cloud.google.com/auth/clients
2. Configure the OAuth consent screen/branding and testing/audience settings.
3. Create a **Web application** OAuth client:
   - Authorized JavaScript origin: `https://roamora-xwh.pages.dev`
   - Authorized redirect URI: `https://clpwvfxnxvtqdhumtysk.supabase.co/auth/v1/callback`
4. Copy the client ID and client secret **directly into** Supabase Dashboard > Authentication > Sign In / Providers > Google:
   https://supabase.com/dashboard/project/clpwvfxnxvtqdhumtysk/auth/providers
   Enable the Google provider and save. Keep the **client secret out of GitHub and chat**.
5. In Supabase Dashboard > Authentication > URL Configuration, set Site URL to `https://roamora-xwh.pages.dev` and add `https://roamora-xwh.pages.dev/**` to Redirect URLs.
6. In GitHub > Roamora > Settings > Secrets and variables > Actions > Variables, add repository variable `VITE_GOOGLE_AUTH_ENABLED` with the value `true`.
7. Trigger a new Cloudflare deployment by rerunning the deployment workflow (or pushing a new commit). Confirm the button appears and test with Google.

**Important:** The GitHub variable is a **non-secret feature toggle**; the actual Google client secret should only be entered in Supabase.

## Acceptance checks

- Log out; confirm the new Log in / Sign up screen appears with signed-out confirmation.
- Choose Log in; enter an existing email; open the magic link; confirm the original trip appears.
- Choose Sign up; enter a new email; confirm link and account creation.
- Reload while signed in; confirm session remains (unless tokens have expired).
- Log out; reload; confirm the session does not return.
- Try invite link while signed out and confirm the invite query parameter persists across sign-in.
- Once configured: continue with Google and verify the correct existing account and its trips.
- Test desktop and narrow-screen mobile sizes, email deliverability and loading/error states.

Google OAuth provider credentials cannot be configured via the connected Supabase plugin tools. Follow the official guide: https://supabase.com/docs/guides/auth/social-sign-in/auth-google

If the same email was previously created using email OTP, test identity linking carefully rather than assuming providers always link automatically.
