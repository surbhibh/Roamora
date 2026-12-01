import { FormEvent, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

export type TravelTrip = {
  id: string;
  name: string;
  base_currency: string;
  starts_on: string | null;
  ends_on: string | null;
  created_at: string;
};

type Expense = {
  id: string;
  title: string;
  amount_minor: number;
  currency: string;
  incurred_on: string;
  visibility: 'private' | 'shared';
  created_by: string;
};

function formatMoney(amountMinor: number, currency: string) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amountMinor / 100);
}

export default function TripWorkspace({ trip, userId, onBack }: { trip: TravelTrip; userId: string; onBack: () => void }) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [budget, setBudget] = useState('');

  useEffect(() => {
    let live = true;
    setLoading(true);
    setExpenses([]);
    supabase.from('expenses')
      .select('id,title,amount_minor,currency,incurred_on,visibility,created_by')
      .eq('trip_id', trip.id)
      .order('incurred_on', { ascending: false })
      .then(({ data, error }) => {
        if (!live) return;
        if (error) setMessage(error.message);
        else setExpenses(data ?? []);
        setLoading(false);
      });
    return () => { live = false; };
  }, [trip.id]);

  async function addExpense(e: FormEvent) {
    e.preventDefault();
    setMessage('');
    if (!title.trim() || !/^\d+(\.\d{1,2})?$/.test(amount)) {
      setMessage('Enter a valid description and a positive amount with up to 2 decimals.');
      return;
    }
    const minor = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(minor) || minor <= 0) {
      setMessage('Expense amount must be greater than zero.');
      return;
    }
    setSaving(true);
    const { data, error } = await supabase.from('expenses').insert({
      trip_id: trip.id,
      created_by: userId,
      paid_by: userId,
      title: title.trim(),
      amount_minor: minor,
      currency: trip.base_currency,
      incurred_on: date,
      visibility: 'private'
    }).select('id,title,amount_minor,currency,incurred_on,visibility,created_by').single();
    if (error) setMessage(error.message);
    else if (data) {
      setExpenses(old => [data, ...old].sort((a, b) => b.incurred_on.localeCompare(a.incurred_on)));
      setTitle('');
      setAmount('');
      setMessage('Private expense saved.');
    }
    setSaving(false);
  }

  const privateExpenses = expenses.filter(e => e.visibility === 'private' && e.created_by === userId);
  const totalMinor = privateExpenses.reduce((sum, expense) => sum + expense.amount_minor, 0);
  const budgetMinor = budget && /^\d+(\.\d{1,2})?$/.test(budget) ? Math.round(Number(budget) * 100) : null;

  return <section className="workspace">
    <button className="text-button back" type="button" onClick={onBack}>← All trips</button>
    <div className="workspace-heading"><span className="eyebrow">YOUR TRIP WORKSPACE</span><h1>{trip.name}</h1>
      <p>{trip.starts_on || 'Dates to be decided'}{trip.ends_on ? ' — ' + trip.ends_on : ''} · {trip.base_currency}</p>
    </div>
    <div className="workspace-stats">
      <div className="metric"><span>My recorded expenses</span><strong>{formatMoney(totalMinor, trip.base_currency)}</strong></div>
      <div className="metric"><span>Personal expense entries</span><strong>{privateExpenses.length}</strong></div>
    </div>
    <section className="panel">
      <div className="section-heading"><h2>Personal expenses</h2><span>Only you can see these</span></div>
      <p>Your first expense tracker. Shared splitting and multi-currency conversion will be added separately.</p>
      <form onSubmit={addExpense}>
        <label htmlFor="expense-title">What did you spend on?</label>
        <input id="expense-title" maxLength={200} required placeholder="Hotel booking, taxi, coffee…" value={title} onChange={e => setTitle(e.target.value)}/>
        <div className="two"><div><label htmlFor="expense-amount">Amount ({trip.base_currency})</label>
          <input id="expense-amount" inputMode="decimal" type="text" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" required/></div>
          <div><label htmlFor="expense-date">Date</label>
            <input id="expense-date" type="date" required value={date} onChange={e => setDate(e.target.value)}/></div></div>
        <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save private expense'}</button>
      </form>
    </section>
    <section className="trips">
      <div className="section-heading"><h2>My expense history</h2><span>{privateExpenses.length} entries</span></div>
      {loading ? <p>Loading expenses…</p> : privateExpenses.length ?
        <div className="expense-list">{privateExpenses.map(expense => <div className="expense-row" key={expense.id}>
          <div><strong>{expense.title}</strong><small>{expense.incurred_on} · Private</small></div>
          <strong>{formatMoney(expense.amount_minor, expense.currency)}</strong>
        </div>)}</div> : <p className="empty">No expenses yet. Add your first expense above.</p>}
    </section>
    {message && <p className="feedback" role="status">{message}</p>}
    <p className="workspace-footnote">Your data is stored in Supabase. Trip budgets, group expenses and settlements are coming next.</p>
  </section>;
}
