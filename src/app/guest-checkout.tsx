'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Copy, ShieldCheck, Smartphone } from 'lucide-react';
import { peso } from '@/lib/rules';
import { request } from './business';

type Options = { available: boolean; allowCash: boolean; maxPesos: number; holdMinutes: number };
type Settings = Options & { enabled: boolean; gcash: boolean; sms: boolean };
type Notify = (message: string) => void;
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Please try again.';

export function OrderSettings({notify, payments}: {notify: Notify; payments: () => void}) {
  const [config, set] = useState<Settings>();
  const [busy, saving] = useState(false);
  const [error, show] = useState('');
  useEffect(() => { request<Settings>('guest/settings').then(set).catch(e => show(errorText(e))); }, []);
  if (!config) return <p role="status">{error || 'Loading order settings…'}</p>;
  const ready = config.sms && config.gcash;
  return <form className="guest-panel guest-settings" onSubmit={async e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    saving(true); show('');
    try {
      set(await request<Settings>('guest/settings', {
        enabled: ready && data.has('enabled'), allowCash: data.has('cash'),
        maxPesos: Number(data.get('limit')), holdMinutes: Number(data.get('minutes')),
      }));
      notify('Order settings saved.');
    } catch (e) { show(errorText(e)); } finally { saving(false); }
  }}>
    <div className="guest-title"><h2>Guest pickup</h2><strong>{config.available ? 'On' : 'Off'}</strong></div>
    <p>Customers with an account can continue ordering as usual. Guest orders require a verified mobile number.</p>
    <div className="guest-checks">
      <div><Smartphone size={18}/>SMS verification <b>{config.sms ? 'Key configured' : 'Not configured'}</b></div>
      <div><ShieldCheck size={18}/>GCash QR & number <button type="button" className="under-link" onClick={payments}>{config.gcash ? 'Manage' : 'Set up'}</button></div>
    </div>
    {!ready && <p className="notice">Guest checkout stays off until SMS and GCash are set up.{!config.sms && ' The Semaphore API key belongs in Railway, never in this form.'}</p>}
    <label className="guest-choice"><input name="enabled" type="checkbox" disabled={!ready} defaultChecked={config.available}/>Enable guest checkout</label>
    <label className="guest-choice"><input name="cash" type="checkbox" defaultChecked={config.allowCash}/>Allow cash on pickup for guests</label>
    <small>Leave cash off to require verified GCash payment before preparation.</small>
    <div className="guest-limits">
      <label className="field">Maximum guest order (₱)<input name="limit" type="number" required min="1" max="100000" defaultValue={config.maxPesos}/></label>
      <label className="field">Time to submit reference (min)<input name="minutes" type="number" required min="5" max="60" defaultValue={config.holdMinutes}/></label>
    </div>
    <small>Unpaid GCash orders expire without a reference. A submitted reference pauses expiration during review. Changes apply to new orders.</small>
    {error && <p role="alert" className="notice error">{error}</p>}
    <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
  </form>;
}

type CheckoutProps = {
  options: Options; total: number; blocked: boolean; order: Record<string,unknown>;
  recheck: () => void; signIn: () => void; done: (tracking: string) => void;
};
export function GuestCheckout({options,total,blocked,order,signIn,done,recheck}: CheckoutProps) {
  const [open, toggle] = useState(false);
  const [customerName, name] = useState('');
  const [phone, mobile] = useState('');
  const [code, enter] = useState('');
  const [challenge, sent] = useState('');
  const [grant, verified] = useState('');
  const [tracking, track] = useState('');
  const [cash, chooseCash] = useState(false);
  const [busy, working] = useState(false);
  const [error, show] = useState('');
  const [wait, countdown] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => countdown(wait-1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const eligible = total > 0 && total <= options.maxPesos*100;
  async function submit(resend=false) {
    if (busy || blocked || !eligible) return;
    working(true); show('');
    try {
      if (grant) {
        await request('guest/create', { ...order, customerName, phone, grant, tracking,
          paymentChoice: cash && options.allowCash ? 'Cash' : 'GCash', expected: total });
        done(tracking);
      } else if (!challenge || resend) {
        const data = await request<{challenge:string}>('guest/send', { phone });
        sent(data.challenge); enter(''); countdown(60);
      } else {
        const data = await request<{grant:string}>('guest/verify', { phone, challenge, code });
        verified(data.grant); track(crypto.randomUUID()); enter('');
      }
    } catch (e) {
      if (grant) recheck();
      // If the response was lost after commit, recover the existing order without resubmitting it.
      if (grant && await request('guest/track',{tracking}).catch(()=>null)) { done(tracking); return; }
      show(errorText(e));
    } finally { working(false); }
  }
  if (!open) return <div className="guest-start">
    <button className="btn primary full" onClick={signIn}>Sign in to order <ArrowRight size={17}/></button>
    {eligible ? <button className="btn outline full" disabled={blocked} onClick={() => toggle(true)}>Continue as guest</button>
      : <small>Guest checkout is available for paid orders up to {peso(options.maxPesos*100)}.</small>}
    {eligible && <small>Mobile verification · {options.allowCash ? 'Cash or GCash' : 'GCash in advance'}</small>}
  </div>;
  return <form className="guest-panel" onSubmit={e => {e.preventDefault(); void submit();}}>
    <div className="guest-title"><h3>Guest pickup</h3><button className="under-link" type="button" disabled={busy} onClick={signIn}>Sign in</button></div>
    <label className="field">Name for pickup<input autoComplete="name" required minLength={2} maxLength={100} value={customerName} onChange={e=>name(e.target.value)}/></label>
    <label className="field">Mobile number<input type="tel" autoComplete="tel-national" required pattern="09[0-9]{9}" placeholder="09XXXXXXXXX" maxLength={11} readOnly={!!challenge || busy} value={phone} onChange={e=>mobile(e.target.value)}/></label>
    {challenge && <button type="button" className="under-link" disabled={busy} onClick={()=>{sent(''); verified(''); enter(''); show('');}}>Change number or start over</button>}
    {!challenge && <small>We’ll send a six-digit code to verify your number for this pickup. One active guest order per number.</small>}
    {challenge && !grant && <>
      <label className="field">SMS code · valid for 5 minutes<input autoFocus required inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={code} onChange={e=>enter(e.target.value)}/></label>
      <button type="button" className="under-link" disabled={wait>0||busy} onClick={()=>submit(true)}>{wait ? 'Resend in '+wait+'s' : 'Resend code'}</button>
    </>}
    {grant && <>
      <strong className="guest-choice"><CheckCircle2 size={17}/>Mobile verified</strong>
      {options.allowCash && <label className="field">Payment method<select value={cash?'Cash':'GCash'} onChange={e=>chooseCash(e.target.value==='Cash')}><option>GCash</option><option value="Cash">Cash on pickup</option></select></label>}
      <p>{cash && options.allowCash ? 'Pay at the counter on pickup.' : 'After ordering, submit your GCash reference within '+options.holdMinutes+' minutes. Preparation starts after payment verification.'}</p>
    </>}
    {!eligible && <p className="notice">Guest limit · {peso(options.maxPesos*100)}. Update your bag or sign in.</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button disabled={busy||blocked||!eligible} className="btn primary full">{busy?'Please wait…':grant?'Place order · '+peso(total):challenge?'Verify code':'Send SMS code'}</button>
  </form>;
}

type Receipt = {
  id:string; status:string; paymentChoice:string; submitted:boolean; paid:number; total:number;
  pickupDate:string; pickupTime:string; guestDeadline:string|null; returnReason:string|null;
  items:{name:string; qty:number; details:string}[]; code:string|null; qr:string|null;
};
function GuestPayment({order, tracking, refresh}:{order:Receipt; tracking:string; refresh:()=>void}) {
  const [recipient, set] = useState<{phone:string;src:string}>();
  const [error, show] = useState('');
  const [busy, working] = useState(false);
  useEffect(()=>{
    request<{phone:string;src:string}>('guest/recipient',{tracking}).then(set).catch(e=>show(errorText(e)));
  },[tracking]);
  return <form className="gcash-transfer guest-payment" onSubmit={async e=>{
    e.preventDefault(); working(true); show('');
    const reference = new FormData(e.currentTarget).get('reference');
    try { await request('guest/reference',{id:order.id,tracking,reference});refresh(); }
    catch(e){show(errorText(e));}finally{working(false);}
  }}>
    {order.returnReason && <p role="alert">Reference returned · {order.returnReason}</p>}
    {order.guestDeadline && <strong>Submit by {new Date(order.guestDeadline).toLocaleTimeString('en-PH',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit',second:'2-digit'})} Philippine time</strong>}
    {recipient && <><img src={recipient.src} alt="Shop GCash QR code"/><span>{recipient.phone} · <a className="under-link" href={recipient.src} download="Cultiva-GCash.png">Save QR</a></span></>}
    <p>Check the recipient before transferring {peso(order.total)}. Already paid? Submit the existing reference. Do not send money twice.</p>
    <label className="field">GCash reference<input name="reference" required inputMode="numeric" pattern="[0-9]{8,20}" maxLength={20} placeholder="8–20 digits"/></label>
    {error && <p className="notice error" role="alert">{error}</p>}
    <button disabled={busy} className="btn primary">Submit reference</button>
  </form>;
}

export function GuestTracking({tracking,notify}:{tracking:string;notify:Notify}) {
  const [order, set] = useState<Receipt>();
  const [error, show] = useState('');
  const [revision, reload] = useState(0);
  const done = order?.status==='CANCELLED'||order?.status==='COMPLETED';
  useEffect(()=>{
    let active=true, busy=false;
    async function load(){
      if (busy) return;
      busy=true;
      try {const row=await request<Receipt>('guest/track',{tracking});if(active){set(row);show('');}}
      catch(e){if(active)show(errorText(e));}finally{busy=false;}
    }
    void load();
    const timer=done?undefined:setInterval(()=>{if(!document.hidden)void load();},5000);
    return ()=>{active=false;clearInterval(timer);};
  },[tracking,revision,done]);
  return <section className="wrap section guest-track">
    <span className="eyebrow">GUEST PICKUP</span>
    <h1 className="smaller">Track your order</h1>
    {error && <p className="notice error" role="alert">{error} <button onClick={()=>reload(x=>x+1)}>Retry</button></p>}
    {!order && !error && <p role="status">Checking your order…</p>}
    {order && <div className="guest-panel">
      <div className="guest-title"><h2>#{order.id.slice(-6).toUpperCase()}</h2><strong aria-live="polite">{order.status.toLowerCase()}</strong></div>
      <p>{order.pickupDate} · {order.pickupTime} Philippine time</p>
      <small>Save this private link to return within 30 days. Anyone with the link can view this order and its pickup code.</small>
      <button className="under-link" onClick={async()=>{try{await navigator.clipboard.writeText(location.href);notify('Private link copied.');}catch{notify('Copy the address from your browser.');}}}><Copy size={15}/>Copy tracking link</button>
      <div className="order-items">{order.items.map((item,i)=><div key={i}><span>{item.qty} × {item.name} {item.details}</span></div>)}</div>
      <div className="guest-title"><strong>Total {peso(order.total)}</strong><span>{order.paid>=order.total?'Paid':order.paymentChoice}</span></div>
      {order.status==='CANCELLED' ? <p className="notice">Order cancelled. If you already sent money, contact the shop with your reference.</p>
        : !done && order.paymentChoice==='GCash' && order.paid<order.total &&
          (order.submitted ? <p className="notice">Waiting for the shop to verify your payment. Please don’t pay again.</p>
           : order.guestDeadline ? <GuestPayment order={order} tracking={tracking} refresh={()=>reload(x=>x+1)}/> : <p>Contact the shop to check your payment.</p>)}
      {order.qr && <div className="guest-payment"><strong>Show this code at pickup</strong><img alt="Guest pickup QR code" src={order.qr}/><b>{order.code}</b></div>}
    </div>}
  </section>;
}
