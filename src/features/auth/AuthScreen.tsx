import { FormEvent, useState } from 'react';
import { supabase } from '../../lib/supabase';

type AuthMode = 'login' | 'signup';

function callbackUrl() {
  // Preserve a trip invitation across both Google OAuth and email redirects.
  return window.location.origin + window.location.pathname + window.location.search;
}

export default function AuthScreen({ signedOut }: { signedOut: boolean }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const googleReady = import.meta.env.VITE_GOOGLE_AUTH_ENABLED === 'true';

  async function sendEmail(e: FormEvent) {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (!address) return;
    setBusy(true); setError(''); setSentTo('');
    const { error: requestError } = await supabase.auth.signInWithOtp({
      email: address,
      options: {
        emailRedirectTo: callbackUrl(),
        shouldCreateUser: mode === 'signup'
      }
    });
    if (requestError) setError(requestError.message);
    else setSentTo(address);
    setBusy(false);
  }

  async function signInGoogle() {
    setBusy(true); setError('');
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callbackUrl() }
    });
    if (oauthError) {
      setError('Google sign-in could not start: ' + oauthError.message);
      setBusy(false);
    }
  }

  return <section className="auth-layout" aria-label="Roamora account access">
    <div className="auth-intro">
      <p className="eyebrow">YOUR JOURNEY STARTS HERE</p>
      <h1>Go places.<br/><em>Together.</em></h1>
      <p>Plan beautiful trips, share expenses and keep every detail in one place.</p>
      <div className="auth-benefits">
        <span>✓ Plan itineraries</span><span>✓ Split expenses</span><span>✓ Travel with friends</span>
      </div>
    </div>
    <section className="auth-card">
      {signedOut && <p className="auth-signed-out" role="status">You've signed out successfully. Welcome back whenever you're ready.</p>}
      <div className="auth-switch" aria-label="Account options">
        <button type="button" aria-pressed={mode==='login'} className={mode==='login'?'active':''} onClick={()=>{setMode('login');setSentTo('');setError('');}}>Log in</button>
        <button type="button" aria-pressed={mode==='signup'} className={mode==='signup'?'active':''} onClick={()=>{setMode('signup');setSentTo('');setError('');}}>Sign up</button>
      </div>
      <h2>{mode==='login'?'Welcome back':'Start your journey'}</h2>
      <p className="auth-subtitle">{mode==='login'?'Sign in to continue planning your adventures.':'Create an account to start planning with friends.'}</p>
      {sentTo ? <div className="auth-email-sent" role="status">
        <span aria-hidden="true">✉</span>
        <h3>Check your inbox</h3>
        <p>We sent a secure sign-in link to <strong>{sentTo}</strong>. Open it on this device to continue.</p>
        <button className="auth-secondary" type="button" onClick={()=>setSentTo('')}>Use a different email</button>
      </div> : <>
        {googleReady && <>
          <button className="auth-google" type="button" onClick={()=>void signInGoogle()} disabled={busy}>
            <span aria-hidden="true" className="google-g">G</span> Continue with Google
          </button>
          <div className="auth-divider"><span>or use your email</span></div>
        </>}
        <form onSubmit={sendEmail}>
          <label htmlFor="auth-email">Email address</label>
          <input id="auth-email" type="email" name="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/>
          <button type="submit" disabled={busy}>{busy?'Sending your link…':mode==='login'?'Email me a login link':'Create account with email'}</button>
        </form>
        <p className="auth-note">No password needed. We'll email you a secure link.</p>
      </>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <p className="auth-privacy">Your trips are private to you and the people you choose to invite.</p>
    </section>
  </section>;
}
