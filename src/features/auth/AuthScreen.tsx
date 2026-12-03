import { FormEvent, useState } from 'react';
import { supabase } from '../../lib/supabase';

type AuthMode = 'login' | 'signup';
type LoginMethod = 'password' | 'magic';

function callbackUrl() {
  return window.location.origin + window.location.pathname + window.location.search;
}
const passwordIsValid = (value: string) => value.length >= 12 && value.length <= 72;

export default function AuthScreen({ signedOut, onPasswordRecovery }: { signedOut: boolean; onPasswordRecovery: () => void }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [method, setMethod] = useState<LoginMethod>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [sentKind, setSentKind] = useState<'magic' | 'signup' | 'reset'>('magic');
  const [error, setError] = useState('');
  const googleReady = import.meta.env.VITE_GOOGLE_AUTH_ENABLED === 'true';

  function switchMode(next: AuthMode) {
    setMode(next); setError(''); setSentTo(''); setPassword(''); setConfirm('');
  }
  async function submitAuth(e: FormEvent) {
    e.preventDefault();
    const address=email.trim().toLowerCase();
    if (!address) return;
    if (method==='password') {
      if (mode==='signup' && !passwordIsValid(password)) {
        setError('Choose a password between 12 and 72 characters.'); return;
      }
      if (mode==='signup' && password!==confirm) {
        setError('Passwords do not match.'); return;
      }
      if (!password) { setError('Enter your password.'); return; }
    }
    setBusy(true);setError('');setSentTo('');
    if (method==='magic') {
      const {error:requestError}=await supabase.auth.signInWithOtp({
        email:address,
        options:{emailRedirectTo:callbackUrl(),shouldCreateUser:mode==='signup'}
      });
      if (requestError)setError(requestError.message);
      else {setSentTo(address);setSentKind('magic');}
    } else if (mode==='signup') {
      const {data, error:requestError}=await supabase.auth.signUp({
        email:address,password,
        options:{emailRedirectTo:callbackUrl()}
      });
      if (requestError)setError(requestError.message);
      else if(!data.session){setSentTo(address);setSentKind('signup');setPassword('');setConfirm('');}
      // When confirmation is disabled, Supabase supplies a session and the app navigates automatically.
    } else {
      const {error:requestError}=await supabase.auth.signInWithPassword({email:address,password});
      if(requestError)setError('Unable to sign in. Check your email and password, or use Forgot password.');
      else setPassword('');
    }
    setBusy(false);
  }
  async function forgotPassword() {
    const address=email.trim().toLowerCase();
    if(!address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Enter your email address first to receive a reset link.');return;
    }
    setBusy(true);setError('');
    const {error:requestError}=await supabase.auth.resetPasswordForEmail(address,{redirectTo:callbackUrl()});
    if(requestError)setError(requestError.message);
    else {setSentTo(address);setSentKind('reset');onPasswordRecovery();}
    setBusy(false);
  }
  async function signInGoogle() {
    setBusy(true);setError('');
    const {error:oauthError}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:callbackUrl()}});
    if(oauthError){setError('Google sign-in could not start: '+oauthError.message);setBusy(false);}
  }
  return <section className="auth-layout" aria-label="Roamora account access">
    <div className="auth-intro">
      <p className="eyebrow">YOUR JOURNEY STARTS HERE</p>
      <h1>Go places.<br/><em>Together.</em></h1>
      <p>Plan beautiful trips, share expenses and keep every detail in one place.</p>
      <div className="auth-benefits"><span>✓ Plan itineraries</span><span>✓ Split expenses</span><span>✓ Travel with friends</span></div>
    </div>
    <section className="auth-card">
      {signedOut && <p className="auth-signed-out" role="status">You've signed out successfully. Welcome back whenever you're ready.</p>}
      <div className="auth-switch" aria-label="Account options">
        <button type="button" aria-pressed={mode==='login'} className={mode==='login'?'active':''} onClick={()=>switchMode('login')}>Log in</button>
        <button type="button" aria-pressed={mode==='signup'} className={mode==='signup'?'active':''} onClick={()=>switchMode('signup')}>Sign up</button>
      </div>
      <h2>{mode==='login'?'Welcome back':'Start your journey'}</h2>
      <p className="auth-subtitle">{mode==='login'?'Sign in to continue planning your adventures.':'Create an account to start planning with friends.'}</p>
      {sentTo ? <div className="auth-email-sent" role="status">
        <span aria-hidden="true">✉</span>
        <h3>Check your inbox</h3>
        <p>{sentKind==='reset'?'If an account exists for this email, a password reset link has been sent to':sentKind==='signup'?'Check your confirmation link at':'We sent a secure sign-in link to'} <strong>{sentTo}</strong>.</p>
        <p>{sentKind==='reset'?'Open the link to choose a new password.':sentKind==='signup'?'Confirm your email before signing in.':'Open the link on this device to continue.'}</p>
        <button className="auth-secondary" type="button" onClick={()=>{setSentTo('');setPassword('');}}>Back to sign in</button>
      </div> : <>
        {googleReady && <>
          <button className="auth-google" type="button" onClick={()=>void signInGoogle()} disabled={busy}><span className="google-g" aria-hidden="true">G</span>Continue with Google</button>
          <div className="auth-divider"><span>or use your email</span></div>
        </>}
        <div className="auth-methods" aria-label="Sign in method">
          <button className={method==='password'?'selected':''} type="button" aria-pressed={method==='password'} onClick={()=>{setMethod('password');setError('');}}>Password</button>
          <button className={method==='magic'?'selected':''} type="button" aria-pressed={method==='magic'} onClick={()=>{setMethod('magic');setError('');}}>Email link</button>
        </div>
        <form onSubmit={submitAuth}>
          <label htmlFor="auth-email">Email address</label>
          <input id="auth-email" type="email" name="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/>
          {method==='password' && <>
            <label htmlFor="auth-password">{mode==='signup'?'Create password':'Password'}</label>
            <div className="auth-password-wrap">
              <input id="auth-password" type={showPassword?'text':'password'} name="password" autoComplete={mode==='signup'?'new-password':'current-password'} minLength={mode==='signup'?12:undefined} maxLength={72} required value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==='signup'?'At least 12 characters':'Enter your password'}/>
              <button type="button" className="auth-password-toggle" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(x=>!x)}>{showPassword?'Hide':'Show'}</button>
            </div>
            {mode==='signup' && <>
              <label htmlFor="auth-confirm">Confirm password</label>
              <input id="auth-confirm" type={showPassword?'text':'password'} name="confirm-password" autoComplete="new-password" minLength={12} maxLength={72} required value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Repeat your password"/>
              <p className="auth-note">Use 12 or more characters. Never reuse an important password.</p>
            </>}
          </>}
          <button type="submit" disabled={busy}>{busy?'Working…':method==='magic'?'Send email sign-in link':mode==='signup'?'Create account':'Log in'}</button>
        </form>
        {mode==='login' && method==='password' && <button className="auth-forgot" type="button" onClick={()=>void forgotPassword()} disabled={busy}>Forgot password?</button>}
        {method==='magic' && <p className="auth-note">We'll email you a secure one-time sign-in link. No password required.</p>}
        {mode==='login' && <p className="auth-note">Already use email links? You can continue with them, or set a password after signing in.</p>}
      </>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <p className="auth-privacy">Your trips are private to you and the people you choose to invite.</p>
    </section>
  </section>;
}
