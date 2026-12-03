import { FormEvent, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { User } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import TripWorkspace from './features/trips/TripWorkspace';
import AuthScreen from './features/auth/AuthScreen';
import PasswordSettings from './features/auth/PasswordSettings';
import type { TravelTrip } from './features/trips/TripWorkspace';
import './styles.css';

type Trip = TravelTrip;
function App() {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [passwordRecovery,setPasswordRecovery]=useState(false);
  const [showPasswordSettings,setShowPasswordSettings]=useState(false);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [trips, setTrips] = useState<Trip[]>([]);
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const acceptingInvite = useRef(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data, error }) => {
      if (!mounted) return;
      if (error && error.name !== 'AuthSessionMissingError') setMessage(error.message);
      setUser(data.user ?? null);
      if (data.user) setSignedOut(false);
      setInitializing(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if(event==='PASSWORD_RECOVERY')setPasswordRecovery(true);
      setUser(session?.user ?? null);
      if (session?.user) setSignedOut(false);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!user) { setTrips([]); setActiveTripId(null); return; }
    let active = true;
    supabase.from('trips').select('id,name,base_currency,starts_on,ends_on,created_at')
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage(error.message);
        else setTrips(data ?? []);
      });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user || acceptingInvite.current) return;
    const token = new URLSearchParams(window.location.search).get('invite');
    if (!token) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
      setMessage('Invalid invitation link.'); return;
    }
    acceptingInvite.current = true;
    void (async () => {
      const { data: tripId, error } = await supabase.rpc('accept_trip_invite', { p_token: token });
      if (error) { setMessage(error.message); acceptingInvite.current = false; return; }
      window.history.replaceState(null, '', window.location.pathname);
      const { data, error: loadError } = await supabase.from('trips')
        .select('id,name,base_currency,starts_on,ends_on,created_at')
        .order('created_at', { ascending: false });
      if (loadError) setMessage(loadError.message);
      else { setTrips(data ?? []); setActiveTripId(tripId); setMessage('Invitation accepted! Welcome to your trip.'); }
      acceptingInvite.current = false;
    })();
  }, [user]);

  async function signOut() {
    setBusy(true); setMessage('');
    const {error}=await supabase.auth.signOut();
    if (error) setMessage(error.message);
    else {
      setPasswordRecovery(false);setShowPasswordSettings(false);
      setSignedOut(true);
      setActiveTripId(null);
      setTrips([]);
    }
    setBusy(false);
  }
  async function addTrip(event: FormEvent) {
    event.preventDefault();
    if (!user || !name.trim()) return;
    if (startsOn && endsOn && startsOn > endsOn) { setMessage('End date must be after start date.'); return; }
    setBusy(true); setMessage('');
    const { data, error } = await supabase.from('trips').insert({
      name: name.trim(), created_by: user.id, base_currency: currency,
      starts_on: startsOn || null, ends_on: endsOn || null
    }).select('id,name,base_currency,starts_on,ends_on,created_at').single();
    if (error) setMessage(error.message);
    else if (data) { setTrips(prev => [data, ...prev]); setName(''); setStartsOn(''); setEndsOn(''); setMessage('Your trip is saved.'); }
    setBusy(false);
  }

  return <main>
    <header><strong>ROAMORA<span className="brand-dot">.</span></strong><span>Travel better, together.</span>
      {user && !passwordRecovery && <><button className="text-button" type="button" onClick={()=>setShowPasswordSettings(x=>!x)}>{showPasswordSettings?"Back to trips":"Password settings"}</button><button className="text-button" disabled={busy} onClick={() => void signOut()}>Sign out</button></>}
    </header>
    {user && !activeTripId && !passwordRecovery && !showPasswordSettings && <section className="hero"><p className="eyebrow">YOUR JOURNEY STARTS HERE</p><h1>Where to next?</h1>
      <p>One beautiful place for every adventure, whether you're travelling solo or together.</p></section>}
    {initializing ? <p role="status">Loading your workspace…</p> : passwordRecovery && user ?
      <PasswordSettings recovery onDone={()=>{setPasswordRecovery(false);setShowPasswordSettings(false);}} /> :
      !user ? <AuthScreen signedOut={signedOut} onPasswordRecovery={()=>{}} /> :
      showPasswordSettings ? <PasswordSettings recovery={false} onDone={()=>setShowPasswordSettings(false)} /> :
      activeTripId && trips.some(t => t.id === activeTripId) ? <TripWorkspace key={activeTripId} trip={trips.find(t => t.id === activeTripId)!} userId={user.id} onBack={() => setActiveTripId(null)} /> : <>
        <section className="panel"><div className="section-heading"><h2>Create a new trip</h2><span>✦ Your next chapter</span></div>
          <form onSubmit={addTrip}>
            <label htmlFor="name">Trip name</label>
            <input id="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} required placeholder="A new adventure…" />
            <div className="two"><div><label htmlFor="start">Start date (optional)</label><input id="start" type="date" value={startsOn} onChange={e => setStartsOn(e.target.value)} /></div>
              <div><label htmlFor="end">End date (optional)</label><input id="end" type="date" min={startsOn || undefined} value={endsOn} onChange={e => setEndsOn(e.target.value)} /></div></div>
            <label htmlFor="currency">Trip currency</label>
            <select id="currency" value={currency} onChange={e => setCurrency(e.target.value)}><option value="INR">INR · Indian Rupee</option><option value="GEL">GEL · Georgian Lari</option><option value="USD">USD · US Dollar</option><option value="EUR">EUR · Euro</option><option value="GBP">GBP · British Pound</option><option value="AED">AED · UAE Dirham</option></select>
            <button disabled={busy}>{busy ? 'Saving…' : 'Create trip'}</button>
          </form>
        </section>
        <section className="trips"><div className="section-heading"><h2>Your trips</h2><span>{trips.length} adventures</span></div>
          {trips.length ? <div className="cards">{trips.map(trip => <article key={trip.id} className="trip-card">
            <span className="eyebrow">TRAVEL WORKSPACE</span><h3>{trip.name}</h3>
            <p>{trip.starts_on || 'Dates to be decided'}{trip.ends_on ? ' — ' + trip.ends_on : ''}</p><span className="chip">{trip.base_currency}</span><button type="button" className="open-trip" onClick={() => { setActiveTripId(trip.id); setMessage(''); }}>Open trip →</button>
          </article>)}</div> : <p className="empty">No trips yet. Your journey starts here.</p>}
        </section>
      </>}
    {message && <p role="status" className="feedback">{message}</p>}
    <footer>Thoughtfully made for journeys worth remembering. · v0.3</footer>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
