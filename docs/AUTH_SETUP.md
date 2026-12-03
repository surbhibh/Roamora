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


## Email and password support (added)

Roamora now supports both **email + password** and **email magic link** on the same Log in / Sign up screen:

- **Sign up with password:** enter email and password (minimum 12 characters) and confirm it. Supabase may send a confirmation email; the user must verify before logging in when email confirmations are enabled.
- **Log in with password:** use `supabase.auth.signInWithPassword`. A failed login gives a helpful recovery prompt.
- **Forgot password?:** use `supabase.auth.resetPasswordForEmail`. Opening the link triggers the `PASSWORD_RECOVERY` event and presents a new-password form.
- **Password settings:** logged-in users (including existing magic-link users) can set or change a password with `supabase.auth.updateUser({password})`. Existing trip ownership and expense records are preserved; no new identity is created.
- **Email link:** retained as an alternative login method.
- **Security:** passwords are sent directly over HTTPS to Supabase Auth; they are not stored in Roamora's database or code. The password fields are only held in browser component state. A production system should additionally consider CAPTCHA/rate limits, leaked-password protection (check availability by plan), and full end-to-end security testing.

### Account checks

1. Existing magic-link user logs in, opens **Password settings** and chooses a new password.
2. Sign out and log in using that same email and password; confirm the original trips remain.
3. Use **Forgot password?**, follow the email link, enter a new password, and test signing in.
4. For a new account, choose **Sign up**, enter email, create password and verify email if asked.
5. Confirm email-link login still works.
6. Verify trip invitations retain their token through both password and email-link login.
7. Test invalid passwords, mismatch errors and confirmation-email delays.

Do not create a second Supabase account with a different email to replace an existing magic-link account. Log in to the existing account and set the password instead.
