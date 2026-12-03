import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';

export type TravelTrip = {
  id: string; name: string; base_currency: string;
  starts_on: string | null; ends_on: string | null; created_at: string;
};
type Member = { trip_id: string; user_id: string; role: string; display_name: string; removed_at: string | null };
type Expense = { id: string; title: string; amount_minor: number; currency: string; incurred_on: string; visibility: 'private' | 'shared'; created_by: string; paid_by: string };
type Split = { expense_id: string; user_id: string; share_minor: number };
type Settlement = { id: string; from_user: string; to_user: string; amount_minor: number; settled_on: string };
type Activity = { id: string; created_by: string; title: string; activity_date: string; start_time: string | null; location: string; notes: string };
type Reservation = { id: string; created_by: string; kind: string; title: string; reference: string; visibility: 'private' | 'shared'; starts_at: string | null; notes: string };
type Checklist = { id: string; created_by: string; label: string; completed: boolean; visibility: 'private' | 'shared' };
type Tab = 'overview' | 'expenses' | 'members' | 'itinerary' | 'settlements' | 'bookings' | 'checklist' | 'analytics';

const today = () => { const d = new Date(); const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 10); };
function fmt(minor: number, currency: string) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(minor / 100);
}
function amountToMinor(s: string): number | null {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(s)) return null;
  const [whole, cents = ''] = s.split('.');
  const n = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
function dateLabel(s: string) {
  return new Date(s + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
export default function TripWorkspace({ trip, userId, onBack }: { trip: TravelTrip; userId: string; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [members, setMembers] = useState<Member[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [splits, setSplits] = useState<Split[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [checklist, setChecklist] = useState<Checklist[]>([]);
  const [nickname, setNickname] = useState('');
  const [splitMode, setSplitMode] = useState<'equal' | 'custom'>('equal');
  const [customShares, setCustomShares] = useState<Record<string,string>>({});
  const [bookingTitle, setBookingTitle] = useState('');
  const [bookingType, setBookingType] = useState('hotel');
  const [bookingRef, setBookingRef] = useState('');
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingVisibility, setBookingVisibility] = useState<'private'|'shared'>('shared');
  const [checklistText, setChecklistText] = useState('');
  const [checklistVisibility, setChecklistVisibility] = useState<'private'|'shared'>('shared');
  const [budget, setBudget] = useState<number | null>(null);
  const [budgetInput, setBudgetInput] = useState('');
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(today());
  const [expenseType, setExpenseType] = useState<'private' | 'shared'>('private');
  const [payer, setPayer] = useState(userId);
  const [selected, setSelected] = useState<string[]>([userId]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [settleTo, setSettleTo] = useState('');
  const [settleAmount, setSettleAmount] = useState('');
  const [activityTitle, setActivityTitle] = useState('');
  const [activityDate, setActivityDate] = useState(trip.starts_on || today());
  const [activityTime, setActivityTime] = useState('');
  const [activityLocation, setActivityLocation] = useState('');
  const [activityNotes, setActivityNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [removalTarget, setRemovalTarget] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, e, s, st, a, b, r, c] = await Promise.all([
      supabase.from('trip_members').select('trip_id,user_id,role,display_name,removed_at').eq('trip_id', trip.id),
      supabase.from('expenses').select('id,title,amount_minor,currency,incurred_on,visibility,created_by,paid_by').eq('trip_id', trip.id).order('incurred_on', { ascending: false }),
      supabase.from('expense_splits').select('expense_id,user_id,share_minor').eq('trip_id', trip.id),
      supabase.from('settlements').select('id,from_user,to_user,amount_minor,settled_on').eq('trip_id', trip.id).order('settled_on', { ascending: false }),
      supabase.from('itinerary_items').select('id,created_by,title,activity_date,start_time,location,notes').eq('trip_id', trip.id).order('activity_date').order('start_time'),
      supabase.from('budgets').select('amount_minor').eq('trip_id', trip.id).eq('user_id', userId).maybeSingle(),
      supabase.from('reservations').select('id,created_by,kind,title,reference,visibility,starts_at,notes').eq('trip_id',trip.id).order('created_at',{ascending:false}),
      supabase.from('checklist_items').select('id,created_by,label,completed,visibility').eq('trip_id',trip.id).order('created_at',{ascending:true})
    ]);
    const error = [m.error,e.error,s.error,st.error,a.error,b.error,r.error,c.error].find(Boolean);
    if (error) setNotice(error.message);
    else {
      setMembers(m.data ?? []); setExpenses(e.data ?? []); setSplits(s.data ?? []);
      setSettlements(st.data ?? []); setActivities(a.data ?? []);
      setReservations(r.data ?? []); setChecklist(c.data ?? []);
      setNickname(m.data?.find(x => x.user_id===userId)?.display_name ?? '');
      setBudget(b.data?.amount_minor ?? null);
      setBudgetInput(b.data ? String(b.data.amount_minor / 100) : '');
      setSelected(prev => (m.data ?? []).filter(x => prev.includes(x.user_id)).map(x => x.user_id));
    }
    setLoading(false);
  }, [trip.id, userId]);
  useEffect(() => { void load(); }, [load]);

  const activeMembers = members.filter(m => !m.removed_at);
  const label = (id: string) => {
    const nick = members.find(m => m.user_id === id)?.display_name?.trim();
    return (id === userId ? 'You' : nick || 'Traveller ' + id.slice(0, 6));
  };
  const mine = expenses.filter(e => e.visibility === 'private' && e.created_by === userId);
  const shared = expenses.filter(e => e.visibility === 'shared');
  const spent = mine.reduce((sum, e) => sum + e.amount_minor, 0);
  const sharedTotal = shared.reduce((sum, e) => sum + e.amount_minor, 0);
  const myShares = splits.filter(s => s.user_id === userId && shared.some(e => e.id === s.expense_id)).reduce((sum, s) => sum + s.share_minor, 0);
  const net = useMemo(() => {
    const totals: Record<string, number> = Object.fromEntries(members.map(m => [m.user_id, 0]));
    for (const e of shared) if (e.paid_by in totals) totals[e.paid_by] += e.amount_minor;
    for (const s of splits) if (s.user_id in totals && shared.some(e => e.id === s.expense_id)) totals[s.user_id] -= s.share_minor;
    for (const s of settlements) {
      if (s.from_user in totals) totals[s.from_user] += s.amount_minor;
      if (s.to_user in totals) totals[s.to_user] -= s.amount_minor;
    }
    return totals;
  }, [members, shared, splits, settlements]);
  const myNet = net[userId] || 0;
  const suggestedPayments = useMemo(() => {
    const debtors = Object.entries(net).filter(([,amount]) => amount < 0).map(([id,amount]) => ({id,amount:-amount}));
    const creditors = Object.entries(net).filter(([,amount]) => amount > 0).map(([id,amount]) => ({id,amount}));
    const results: {from:string;to:string;amount:number}[] = [];
    let i=0, j=0;
    while(i<debtors.length && j<creditors.length) {
      const amount=Math.min(debtors[i].amount,creditors[j].amount);
      results.push({from:debtors[i].id,to:creditors[j].id,amount});
      debtors[i].amount-=amount;creditors[j].amount-=amount;
      if(debtors[i].amount===0)i++;
      if(creditors[j].amount===0)j++;
    }
    return results;
  }, [net]);
  const spendingByDay = useMemo(() => {
    const daily:Record<string,{private:number;shared:number}> = {};
    for(const e of expenses) {
      if(!(e.incurred_on in daily))daily[e.incurred_on]={private:0,shared:0};
      if(e.visibility==='shared') daily[e.incurred_on].shared+=e.amount_minor;
      else if(e.created_by===userId)daily[e.incurred_on].private+=e.amount_minor;
    }
    return Object.entries(daily).sort(([a],[b])=>a.localeCompare(b));
  },[expenses,userId]);

  function startEditingExpense(expense: Expense) {
    if (expense.created_by!==userId) return;
    setEditingExpenseId(expense.id);
    setExpenseTitle(expense.title);
    setExpenseAmount(String(expense.amount_minor / 100));
    setExpenseDate(expense.incurred_on);
    setExpenseType(expense.visibility);
    setPayer(expense.paid_by);
    const existingSplits = splits.filter(split => split.expense_id===expense.id);
    setSelected(existingSplits.map(split => split.user_id));
    setCustomShares(Object.fromEntries(existingSplits.map(split => [split.user_id, String(split.share_minor / 100)])));
    setSplitMode('custom');
    setNotice('Editing your expense. Changes to shared expenses will recalculate balances for everyone.');
    setTab('expenses');
    document.getElementById('exp-title')?.focus();
  }
  function cancelEditingExpense() {
    setEditingExpenseId(null);
    setExpenseTitle(''); setExpenseAmount(''); setExpenseDate(today());
    setExpenseType('private'); setPayer(userId); setSelected([userId]); setCustomShares({});
    setSplitMode('equal');
  }
  async function addExpense(e: FormEvent) {
    e.preventDefault();
    const minor = amountToMinor(expenseAmount);
    if (!minor || !expenseTitle.trim()) { setNotice('Enter a valid title and positive amount (up to two decimals).'); return; }
    if (expenseType === 'shared' && !selected.length) { setNotice('Choose at least one traveller to split with.'); return; }
    const existing = editingExpenseId ? expenses.find(item=>item.id===editingExpenseId) : null;
    if (editingExpenseId && (!existing || existing.created_by!==userId || existing.visibility!==expenseType)) {
      setNotice('You can only edit your own expense without changing its privacy type.'); return;
    }
    setBusy(true); setNotice('');
    let result;
    if (editingExpenseId) {
      let shares: number[] | null = null;
      if (expenseType === 'shared' && splitMode === 'custom') {
        const amounts = selected.map(id => {
          const value = customShares[id];
          return value === '0' || value === '0.00' ? 0 : amountToMinor(value || '');
        });
        if (amounts.some(value => value===null) || amounts.reduce<number>((total,value)=>total+(value??0),0)!==minor) {
          setNotice('Custom shares must add up exactly to the expense total.'); setBusy(false); return;
        }
        shares = amounts as number[];
      }
      result = await supabase.rpc('edit_own_expense', {
        p_expense: editingExpenseId, p_title:expenseTitle.trim(),p_amount_minor:minor,
        p_paid_by:expenseType==='private'?userId:payer,
        p_participants:expenseType==='private'?[]:selected,
        p_shares:shares,p_date:expenseDate
      });
    } else if (expenseType === 'private') {
      result = await supabase.from('expenses').insert({ trip_id: trip.id, created_by: userId, paid_by: userId, title: expenseTitle.trim(), amount_minor: minor, currency: trip.base_currency, incurred_on: expenseDate, visibility: 'private' });
    } else if (splitMode === 'custom') {
      const shares = selected.map(id => {
        const value = customShares[id];
        return value === '0' || value === '0.00' ? 0 : amountToMinor(value || '') ;
      });
      if (shares.some(x => x===null) || shares.reduce<number>((total,x)=>total+(x??0),0)!==minor) {
        setNotice('Custom shares must add up exactly to the total amount.'); setBusy(false); return;
      }
      result = await supabase.rpc('add_custom_shared_expense',{ p_trip:trip.id,p_title:expenseTitle.trim(),p_amount_minor:minor,p_paid_by:payer,p_participants:selected,p_shares:shares,p_date:expenseDate });
    } else {
      result = await supabase.rpc('add_shared_expense', { p_trip: trip.id, p_title: expenseTitle.trim(), p_amount_minor: minor, p_paid_by: payer, p_participants: selected, p_date: expenseDate });
    }
    if (result.error) setNotice(result.error.message);
    else {
      const action = editingExpenseId ? 'updated' : 'saved';
      cancelEditingExpense();
      await load();
      setNotice('Expense '+action+'.');
    }
    setBusy(false);
  }

  async function removeTraveller(id: string) {
    if (id === userId || !activeMembers.some(m => m.user_id === id && m.role === 'member')) return;
    setBusy(true); setNotice('');
    const { error } = await supabase.rpc('remove_trip_member', { p_trip: trip.id, p_member: id });
    if (error) setNotice(error.message);
    else {
      setNotice('Traveller removed from this trip. Past records are preserved.');
      setRemovalTarget(null);
      setSelected(previous => previous.filter(user => user !== id));
      if (payer === id) setPayer(userId);
      await load();
    }
    setBusy(false);
  }
  async function createInvite(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice('');
    const { data, error } = await supabase.rpc('create_trip_invite', { p_trip: trip.id, p_email: inviteEmail.trim().toLowerCase() });
    if (error) setNotice(error.message);
    else { setInviteLink(window.location.origin + '/?invite=' + data); setNotice('Invitation link created. Send it only to the email address you invited.'); }
    setBusy(false);
  }
  async function saveBudget(e: FormEvent) {
    e.preventDefault();
    const minor = budgetInput === '0' || budgetInput === '0.00' ? 0 : amountToMinor(budgetInput);
    if (minor === null) { setNotice('Enter a valid budget amount.'); return; }
    setBusy(true); setNotice('');
    const { error } = await supabase.from('budgets').upsert({ trip_id: trip.id, user_id: userId, amount_minor: minor, currency: trip.base_currency, updated_at: new Date().toISOString() }, { onConflict: 'trip_id,user_id' });
    if (error) setNotice(error.message);
    else { setBudget(minor); setNotice('Budget saved.'); }
    setBusy(false);
  }
  async function addActivity(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice('');
    const { error } = await supabase.from('itinerary_items').insert({
      trip_id: trip.id, created_by: userId, title: activityTitle.trim(), activity_date: activityDate,
      start_time: activityTime || null, location: activityLocation.trim(), notes: activityNotes.trim()
    });
    if (error) setNotice(error.message);
    else { setActivityTitle(''); setActivityTime(''); setActivityLocation(''); setActivityNotes(''); setNotice('Activity added.'); await load(); }
    setBusy(false);
  }
  async function deleteActivity(id: string) {
    setBusy(true); setNotice('');
    const { error } = await supabase.from('itinerary_items').delete().eq('id', id).eq('trip_id', trip.id);
    if (error) setNotice(error.message); else await load();
    setBusy(false);
  }
  async function addSettlement(e: FormEvent) {
    e.preventDefault(); const minor = amountToMinor(settleAmount);
    if (!minor || !settleTo || settleTo === userId) { setNotice('Choose a traveller and enter a positive settlement amount.'); return; }
    setBusy(true); setNotice('');
    const { error } = await supabase.from('settlements').insert({ trip_id: trip.id, from_user: userId, to_user: settleTo, amount_minor: minor, currency: trip.base_currency, settled_on: today() });
    if (error) setNotice(error.message); else { setSettleAmount(''); setNotice('Payment recorded.'); await load(); }
    setBusy(false);
  }
  async function saveNickname(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice('');
    const {error}=await supabase.from('trip_members').update({display_name:nickname.trim()}).eq('trip_id',trip.id).eq('user_id',userId);
    if(error) setNotice(error.message); else {setNotice('Traveller name saved.');await load();}
    setBusy(false);
  }
  async function addBooking(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice('');
    const {error}=await supabase.from('reservations').insert({trip_id:trip.id,created_by:userId,kind:bookingType,title:bookingTitle.trim(),reference:bookingRef.trim(),notes:bookingNotes.trim(),visibility:bookingVisibility});
    if(error)setNotice(error.message);else{setBookingTitle('');setBookingRef('');setBookingNotes('');setNotice('Booking saved.');await load();}
    setBusy(false);
  }
  async function addChecklistItem(e: FormEvent) {
    e.preventDefault();setBusy(true);setNotice('');
    const {error}=await supabase.from('checklist_items').insert({trip_id:trip.id,created_by:userId,label:checklistText.trim(),visibility:checklistVisibility});
    if(error)setNotice(error.message);else{setChecklistText('');setNotice('Checklist item saved.');await load();}
    setBusy(false);
  }
  async function removeChecklistItem(item: Checklist) {
    if (item.created_by!==userId || busy) return;
    setBusy(true); setNotice('');
    const {error}=await supabase.from('checklist_items').delete().eq('id',item.id).eq('trip_id',trip.id);
    if(error) setNotice(error.message); else {setNotice('Checklist item removed.');await load();}
    setBusy(false);
  }
  async function toggleChecklist(item: Checklist) {
    const {error}=await supabase.from('checklist_items').update({completed:!item.completed}).eq('id',item.id).eq('trip_id',trip.id);
    if(error)setNotice(error.message);else await load();
  }
  function exportCsv() {
    const rows = [['date','title','visibility','paid_by','currency','amount_minor'], ...expenses.map(e => [e.incurred_on,e.title,e.visibility,e.paid_by,e.currency,String(e.amount_minor)])];
    const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g,'""') + '"').join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'roamora-expenses.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  return <section className="workspace">
    <button className="text-button back" onClick={onBack}>← All trips</button>
    <div className="workspace-heading"><p className="eyebrow">ROAMORA TRIP WORKSPACE</p><h1>{trip.name}</h1>
      <p>{trip.starts_on ? dateLabel(trip.starts_on) : 'Dates to be decided'}{trip.ends_on ? ' — ' + dateLabel(trip.ends_on) : ''} · {trip.base_currency} · {activeMembers.length} traveller(s)</p></div>
    <nav className="trip-tabs" aria-label="Trip sections">
      {(['overview','expenses','members','itinerary','bookings','checklist','settlements','analytics'] as Tab[]).map(t =>
        <button type="button" key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => { setTab(t); setNotice(''); }}>{t === 'members' ? 'Friends' : t[0].toUpperCase() + t.slice(1)}</button>)}
    </nav>
    {loading && <p role="status">Loading your trip…</p>}
    {tab === 'overview' && <>
      <div className="workspace-stats">
        <div className="metric"><span>My private expenses</span><strong>{fmt(spent,trip.base_currency)}</strong></div>
        <div className="metric"><span>My shared expense share</span><strong>{fmt(myShares,trip.base_currency)}</strong></div>
        <div className="metric"><span>Group spending</span><strong>{fmt(sharedTotal,trip.base_currency)}</strong></div>
        <div className="metric"><span>My balance</span><strong>{myNet === 0 ? 'Settled' : (myNet > 0 ? 'Owed ' : 'Owe ') + fmt(Math.abs(myNet),trip.base_currency)}</strong></div>
      </div>
      <section className="panel"><h2>Personal budget</h2><p>Only you can see your budget. Your spending includes private expenses and your share of group expenses.</p>
        <form onSubmit={saveBudget}><label htmlFor="budget">Budget ({trip.base_currency})</label><input id="budget" value={budgetInput} onChange={e => setBudgetInput(e.target.value)} inputMode="decimal" placeholder="Enter your budget" required />
          <button disabled={busy}>Save budget</button></form>
        {budget !== null && <div className="budget-progress"><progress max={Math.max(budget,1)} value={Math.min(budget,spent+myShares)} />
          <p>{fmt(spent+myShares,trip.base_currency)} of {fmt(budget,trip.base_currency)} budget used</p></div>}
      </section>
      <section className="panel" style={{marginTop:18}}><h2>At a glance</h2>
        <p>{expenses.length} recorded expenses · {activities.length} planned activities · {activeMembers.length} travellers</p>
        <div className="button-row"><button onClick={() => setTab('expenses')}>Manage expenses</button><button onClick={() => setTab('itinerary')}>Plan itinerary</button></div></section>
    </>}
    {tab === 'expenses' && <>
      <section className="panel"><h2>{editingExpenseId ? 'Edit your expense' : 'Add an expense'}</h2>
        {editingExpenseId && <p>Only the creator can edit this entry. Shared changes immediately update the split calculations.</p>}
        <form onSubmit={addExpense}>
        <label htmlFor="exp-title">Description</label><input id="exp-title" required maxLength={200} placeholder="Hotel, taxi, dinner…" value={expenseTitle} onChange={e => setExpenseTitle(e.target.value)}/>
        <div className="two"><div><label htmlFor="exp-amount">Amount ({trip.base_currency})</label><input id="exp-amount" required inputMode="decimal" placeholder="0.00" value={expenseAmount} onChange={e => setExpenseAmount(e.target.value)}/></div>
          <div><label htmlFor="exp-date">Date</label><input id="exp-date" type="date" required value={expenseDate} onChange={e => setExpenseDate(e.target.value)}/></div></div>
        <label htmlFor="expense-kind">Who can see this?</label><select id="expense-kind" value={expenseType} disabled={!!editingExpenseId} onChange={e => {setExpenseType(e.target.value as 'private' | 'shared');setSelected(activeMembers.map(m=>m.user_id));}}>
          <option value="private">Private — only me</option><option value="shared">Shared — trip members</option></select>
        {expenseType === 'shared' && <><label htmlFor="paid-by">Paid by</label><select id="paid-by" value={payer} onChange={e => setPayer(e.target.value)}>
          {activeMembers.map(m => <option key={m.user_id} value={m.user_id}>{label(m.user_id)}</option>)}</select>
          <fieldset><legend>Split equally with</legend>{activeMembers.map(m => <label className="check-row" key={m.user_id}><input type="checkbox" checked={selected.includes(m.user_id)} onChange={e => setSelected(old => e.target.checked ? [...old,m.user_id] : old.filter(id=>id!==m.user_id))}/>{label(m.user_id)}</label>)}</fieldset>
          <label htmlFor="split-mode">Split method</label><select id="split-mode" value={splitMode} onChange={e=>setSplitMode(e.target.value as 'equal'|'custom')}>
            <option value="equal">Equally</option><option value="custom">Custom exact amounts</option></select>
          {splitMode==='custom' && selected.map(id=><div key={id}><label htmlFor={'share-'+id}>{label(id)} share ({trip.base_currency})</label>
            <input id={'share-'+id} inputMode="decimal" placeholder="0.00" value={customShares[id]??''} onChange={e=>setCustomShares(old=>({...old,[id]:e.target.value}))}/></div>)}
          <p className="hint">{splitMode==='equal'?'Every selected traveller receives an equal share; rounding is handled in the database.':'Custom amounts must add up to the expense total exactly.'}</p></>}
        <div className="button-row"><button disabled={busy}>{busy ? 'Saving…' : editingExpenseId ? 'Save changes' : 'Save expense'}</button>
        {editingExpenseId && <button type="button" className="compact-btn" disabled={busy} onClick={cancelEditingExpense}>Cancel edit</button>}</div>
      </form></section>
      <section className="trips"><div className="section-heading"><h2>Expense history</h2><button onClick={exportCsv} className="compact-btn">Export CSV</button></div>
        {expenses.length ? <div className="expense-list">{expenses.map(e => <div className="expense-row" key={e.id}>
          <div><strong>{e.title}</strong><small>{dateLabel(e.incurred_on)} · {e.visibility === 'private' ? 'Private' : 'Shared'} · Paid by {label(e.paid_by)}</small></div>
          <div className="expense-actions"><strong>{fmt(e.amount_minor,e.currency)}</strong>
          {e.created_by===userId && <button type="button" className="compact-btn" onClick={()=>startEditingExpense(e)}>Edit</button>}</div>
        </div>)}</div> : <p className="empty">No expenses recorded yet.</p>}</section>
    </>}
    {tab === 'members' && <>
      <section className="panel"><h2>Travellers</h2><p>Trip members can view the itinerary and shared expenses. Your personal expenses remain private.</p>
        <form onSubmit={saveNickname}><label htmlFor="traveller-nick">Your display name for this trip</label><input id="traveller-nick" maxLength={80} value={nickname} onChange={e=>setNickname(e.target.value)} placeholder="Your name"/><button disabled={busy}>Save display name</button></form>
        {activeMembers.map(m=><div className="expense-row" key={m.user_id}>
          <div><strong>{label(m.user_id)}</strong><small>{m.role}</small></div>
          {m.role==='member' && activeMembers.some(owner=>owner.user_id===userId&&owner.role==='owner') &&
            <button type="button" className="compact-btn" disabled={busy} onClick={()=>setRemovalTarget(m.user_id)}>Remove</button>}
        </div>)}
        {removalTarget && <div className="removal-confirmation" role="group" aria-label="Confirm traveller removal">
          <strong>Remove {label(removalTarget)}?</strong>
          <p>They will lose access to this trip. Existing financial records will not be deleted. They can be removed once their group balance is fully settled.</p>
          <div className="button-row"><button type="button" disabled={busy} onClick={()=>void removeTraveller(removalTarget)}>Confirm removal</button>
            <button type="button" className="compact-btn" onClick={()=>setRemovalTarget(null)}>Cancel</button></div>
        </div>}
      </section>
      {members.some(m=>m.user_id===userId&&m.role==='owner') && <section className="panel" style={{marginTop:18}}><h2>Invite a friend</h2>
        <p>Generate a seven-day invitation addressed to a specific email. Your friend must log in with that address.</p>
        <form onSubmit={createInvite}><label htmlFor="invite-email">Friend's email</label><input id="invite-email" type="email" required value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}/><button disabled={busy}>Create invitation link</button></form>
        {inviteLink && <div className="invite-result"><input aria-label="Invitation link" readOnly value={inviteLink}/><button type="button" onClick={() => void navigator.clipboard.writeText(inviteLink)}>Copy link</button></div>}
      </section>}
    </>}
    {tab === 'itinerary' && <>
      <section className="panel"><h2>Plan your day</h2><form onSubmit={addActivity}>
        <label htmlFor="act-title">Activity</label><input id="act-title" required maxLength={200} placeholder="Visit the old town…" value={activityTitle} onChange={e=>setActivityTitle(e.target.value)}/>
        <div className="two"><div><label htmlFor="act-date">Date</label><input id="act-date" type="date" required value={activityDate} onChange={e=>setActivityDate(e.target.value)}/></div>
          <div><label htmlFor="act-time">Time (optional)</label><input id="act-time" type="time" value={activityTime} onChange={e=>setActivityTime(e.target.value)}/></div></div>
        <label htmlFor="act-location">Location (optional)</label><input id="act-location" value={activityLocation} onChange={e=>setActivityLocation(e.target.value)}/>
        <label htmlFor="act-notes">Notes</label><textarea id="act-notes" rows={3} value={activityNotes} onChange={e=>setActivityNotes(e.target.value)}/>
        <button disabled={busy}>Add activity</button>
      </form></section>
      <section className="trips"><h2>Itinerary</h2>{activities.length ? <div className="expense-list">{activities.map(a=><article className="expense-row" key={a.id}>
        <div><strong>{dateLabel(a.activity_date)}{a.start_time ? ' · '+a.start_time.slice(0,5) : ''} — {a.title}</strong><small>{a.location}{a.notes ? ' · '+a.notes : ''}</small></div>
        {a.created_by===userId&&<button className="compact-btn" disabled={busy} onClick={()=>void deleteActivity(a.id)}>Remove</button>}
      </article>)}</div>:<p className="empty">Your itinerary is ready for its first activity.</p>}</section>
    </>}
    {tab === 'bookings' && <>
      <section className="panel"><h2>Travel reservations</h2><p>Record flight, hotel, transport and activity bookings. Share only what your trip members need to know.</p>
        <form onSubmit={addBooking}><label htmlFor="book-title">Booking title</label><input id="book-title" required maxLength={200} value={bookingTitle} onChange={e=>setBookingTitle(e.target.value)} placeholder="Flight to Tbilisi"/>
          <label htmlFor="book-kind">Type</label><select id="book-kind" value={bookingType} onChange={e=>setBookingType(e.target.value)}>
          {['flight','hotel','train','activity','transfer','other'].map(k=><option key={k} value={k}>{k}</option>)}</select>
          <label htmlFor="book-ref">Reservation reference (optional)</label><input id="book-ref" value={bookingRef} onChange={e=>setBookingRef(e.target.value)}/>
          <label htmlFor="book-notes">Notes</label><textarea id="book-notes" rows={2} value={bookingNotes} onChange={e=>setBookingNotes(e.target.value)}/>
          <label htmlFor="book-visibility">Visibility</label><select id="book-visibility" value={bookingVisibility} onChange={e=>setBookingVisibility(e.target.value as 'private'|'shared')}>
          <option value="shared">Shared with trip</option><option value="private">Private to me</option></select>
          <button disabled={busy}>Save booking</button></form></section>
      <section className="trips"><h2>Reservations</h2>{reservations.length?<div className="expense-list">{reservations.map(r=><div className="expense-row" key={r.id}>
        <div><strong>{r.title}</strong><small>{r.kind} · {r.visibility} {r.reference ? ' · Ref: '+r.reference : ''}</small>{r.notes&&<small>{r.notes}</small>}</div>
      </div>)}</div>:<p className="empty">No reservations saved yet.</p>}</section>
    </>}
    {tab === 'checklist' && <>
      <section className="checklist-workspace">
        <div className="checklist-heading">
          <div><p className="eyebrow">PREPARE FOR YOUR JOURNEY</p><h2>Packing checklist</h2>
            <p>Everything you need, in one simple list.</p></div>
          <div className="checklist-count" aria-label={checklist.filter(item=>item.completed).length+' of '+checklist.length+' items packed'}>
            <strong>{checklist.filter(item=>item.completed).length}<span> / {checklist.length}</span></strong>
            <small>packed</small>
          </div>
        </div>
        <form className="checklist-add" onSubmit={addChecklistItem}>
          <label htmlFor="checklist-text">Add an item</label>
          <div className="checklist-add-line">
            <input id="checklist-text" required maxLength={200} placeholder="e.g. Passport, warm jacket, charger" value={checklistText} onChange={e=>setChecklistText(e.target.value)}/>
            <button disabled={busy || !checklistText.trim()} type="submit">+ Add item</button>
          </div>
          <div className="checklist-privacy">
            <span>Who can see it?</span>
            <select aria-label="Checklist item visibility" id="checklist-visibility" value={checklistVisibility} onChange={e=>setChecklistVisibility(e.target.value as 'private'|'shared')}>
              <option value="shared">Everyone on trip</option><option value="private">Only me</option>
            </select>
          </div>
        </form>
        {checklist.length ? <>
          <div className="checklist-section-title"><h3>Still to pack</h3><span>{checklist.filter(item=>!item.completed).length} remaining</span></div>
          <div className="checklist-items">
            {checklist.filter(item=>!item.completed).map(item=><div key={item.id} className="packing-item">
              <label className="packing-item-main" htmlFor={'packing-'+item.id}>
                <input id={'packing-'+item.id} type="checkbox" disabled={item.created_by!==userId || busy} checked={item.completed} onChange={()=>void toggleChecklist(item)}/>
                <span className="packing-item-content"><strong>{item.label}</strong><small>{item.visibility==='private'?'Private · only you':'Shared with trip'}{item.created_by!==userId?' · Added by a friend':''}</small></span>
              </label>
              {item.created_by===userId&&<button className="packing-remove" disabled={busy} type="button" title="Remove item" aria-label={'Remove '+item.label} onClick={()=>void removeChecklistItem(item)}>Remove</button>}
            </div>)}
            {checklist.every(item=>item.completed) && <p className="checklist-empty">Everything is packed. You're ready to go!</p>}
          </div>
          {checklist.some(item=>item.completed) && <div className="checklist-completed">
            <div className="checklist-section-title"><h3>Packed</h3><span>{checklist.filter(item=>item.completed).length} done</span></div>
            <div className="checklist-items">
              {checklist.filter(item=>item.completed).map(item=><div key={item.id} className="packing-item is-packed">
                <label className="packing-item-main" htmlFor={'packing-'+item.id}>
                  <input id={'packing-'+item.id} type="checkbox" disabled={item.created_by!==userId || busy} checked={item.completed} onChange={()=>void toggleChecklist(item)}/>
                  <span className="packing-item-content"><strong>{item.label}</strong><small>{item.visibility==='private'?'Private · only you':'Shared with trip'}{item.created_by!==userId?' · Added by a friend':''}</small></span>
                </label>
                {item.created_by===userId&&<button className="packing-remove" disabled={busy} type="button" title="Remove item" aria-label={'Remove '+item.label} onClick={()=>void removeChecklistItem(item)}>Remove</button>}
              </div>)}
            </div>
          </div>}
        </> : <div className="checklist-empty-state"><span aria-hidden="true">✓</span><strong>Make room for the memories</strong>
          <p>Add your first item above to start packing for {trip.name}.</p></div>}
      </section>
    </>}
    {tab === 'settlements' && <>
      <section className="panel"><h2>Group balances</h2><p>Positive amounts mean the group owes that traveller. Negative amounts mean they owe the group. Only shared expenses count here.</p>
        {members.map(m => <div className="expense-row" key={m.user_id}><strong>{label(m.user_id)}</strong><strong>{net[m.user_id]===0 ? 'Settled' : (net[m.user_id]>0?'Gets back ':'Owes ')+fmt(Math.abs(net[m.user_id]||0),trip.base_currency)}</strong></div>)}
        <h3>Suggested payments</h3>
        {suggestedPayments.length ? suggestedPayments.map((p,i)=><div className="expense-row" key={i}><span>{label(p.from)} → {label(p.to)}</span><strong>{fmt(p.amount,trip.base_currency)}</strong></div>) : <p>Everyone is settled.</p>}
      </section>
      {activeMembers.length>1 && <section className="panel" style={{marginTop:18}}><h2>Record a payment</h2><p>Only record payments you actually sent to another traveller.</p>
        <form onSubmit={addSettlement}><label htmlFor="settle-to">Paid to</label><select id="settle-to" required value={settleTo} onChange={e=>setSettleTo(e.target.value)}>
          <option value="">Choose a traveller</option>{activeMembers.filter(m=>m.user_id!==userId).map(m=><option key={m.user_id} value={m.user_id}>{label(m.user_id)}</option>)}</select>
          <label htmlFor="settle-amount">Amount ({trip.base_currency})</label><input id="settle-amount" required inputMode="decimal" value={settleAmount} onChange={e=>setSettleAmount(e.target.value)}/><button disabled={busy}>Record settlement</button>
        </form></section>}
      <section className="trips"><h2>Settlement history</h2>{settlements.length?<div className="expense-list">{settlements.map(s=><div className="expense-row" key={s.id}><div><strong>{label(s.from_user)} paid {label(s.to_user)}</strong><small>{dateLabel(s.settled_on)}</small></div><strong>{fmt(s.amount_minor,trip.base_currency)}</strong></div>)}</div>:<p className="empty">No payments recorded.</p>}</section>
    </>}
    {tab === 'analytics' && <>
      <div className="workspace-stats">
        <div className="metric"><span>My private spending</span><strong>{fmt(spent,trip.base_currency)}</strong></div>
        <div className="metric"><span>My group share</span><strong>{fmt(myShares,trip.base_currency)}</strong></div>
        <div className="metric"><span>My combined trip cost</span><strong>{fmt(spent+myShares,trip.base_currency)}</strong></div>
        <div className="metric"><span>Group expense total</span><strong>{fmt(sharedTotal,trip.base_currency)}</strong></div>
      </div>
      <section className="panel"><div className="section-heading"><h2>Daily spending</h2><button className="compact-btn" type="button" onClick={exportCsv}>Export CSV</button></div>
        <p>Daily private and group expense totals in {trip.base_currency}.</p>
        {spendingByDay.length?spendingByDay.map(([day,totals])=><div className="expense-row" key={day}>
          <strong>{dateLabel(day)}</strong><div style={{textAlign:'right'}}><span>Mine: {fmt(totals.private,trip.base_currency)}</span>
          <small>Group: {fmt(totals.shared,trip.base_currency)}</small></div></div>):<p>No expense data to analyse yet.</p>}
      </section>
    </>}
    {notice && <p className="feedback" role="status">{notice}</p>}
  </section>;
}
