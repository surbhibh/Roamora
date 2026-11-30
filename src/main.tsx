import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
function App(){const [name,setName]=useState('');const [trips,setTrips]=useState<string[]>([]);return <main><header>ROAMORA <span>Travel better, together.</span></header><section><p className="eyebrow">YOUR WORKSPACE</p><h1>Where to next?</h1><p>Make room for your next adventure.</p><form onSubmit={e=>{e.preventDefault();if(name.trim()){setTrips(t=>[...t,name.trim()]);setName('')}}}><label htmlFor="trip">Trip name</label><input id="trip" value={name} onChange={e=>setName(e.target.value)} placeholder="Name your next journey" required/><button>Create trip</button></form></section><h2>My trips</h2>{trips.length?trips.map((t,i)=><article key={i}>{t}</article>):<p>No trips yet. Your journey starts here.</p>}<small>Foundation preview · trips are temporary until database integration.</small></main>}
createRoot(document.getElementById('root')!).render(<App/>);
