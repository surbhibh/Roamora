import { FormEvent, useState } from 'react';
import { supabase } from '../../lib/supabase';

export default function PasswordSettings({ recovery, onDone }: { recovery: boolean; onDone: () => void }) {
  const [password,setPassword]=useState('');
  const [confirm,setConfirm]=useState('');
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [saved,setSaved]=useState(false);
  async function save(e:FormEvent) {
    e.preventDefault();setError('');
    if(password.length<12||password.length>72){setError('Use a password between 12 and 72 characters.');return;}
    if(password!==confirm){setError('Passwords do not match.');return;}
    setBusy(true);
    const {error:authError}=await supabase.auth.updateUser({password});
    if(authError)setError(authError.message);
    else{setSaved(true);setPassword('');setConfirm('');}
    setBusy(false);
  }
  return <section className="password-settings panel">
    <p className="eyebrow">ACCOUNT SECURITY</p>
    <h2>{recovery?'Reset your password':'Set or change password'}</h2>
    <p>{recovery?'Choose a new password to finish recovering access to your account.':'Already use magic links? You can add a password to your existing account without losing your trips.'}</p>
    {saved ? <div className="auth-email-sent" role="status"><h3>Password saved</h3><p>You can use your email and password the next time you log in.</p>
      <button type="button" onClick={onDone}>Continue to Roamora</button></div> :
    <form onSubmit={save}>
      <label htmlFor="settings-password">New password</label>
      <div className="auth-password-wrap">
        <input id="settings-password" type={show?'text':'password'} autoComplete="new-password" minLength={12} maxLength={72} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/>
        <button type="button" className="auth-password-toggle" onClick={()=>setShow(x=>!x)}>{show?'Hide':'Show'}</button>
      </div>
      <label htmlFor="settings-confirm">Confirm password</label>
      <input id="settings-confirm" type={show?'text':'password'} autoComplete="new-password" minLength={12} maxLength={72} required value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Repeat new password"/>
      <p className="auth-note">Use a unique password of at least 12 characters.</p>
      {error&&<p className="auth-error" role="alert">{error}</p>}
      <div className="button-row"><button type="submit" disabled={busy}>{busy?'Saving…':'Save new password'}</button>
      {!recovery&&<button type="button" className="compact-btn" onClick={onDone}>Cancel</button>}</div>
    </form>}
  </section>;
}
