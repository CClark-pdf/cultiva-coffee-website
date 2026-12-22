'use client';
import {useEffect,useRef,useState} from 'react';
import {Coffee,ImagePlus,RotateCcw} from 'lucide-react';

type Photo={src:string,alt?:string,phone?:string};
export type Photos=Record<string,Photo>;
const sections=[
 ['logo','Website logo','A square image works best in the header and footer.'],
 ['hero','Main banner','The first photo visitors see on Home. Keep the subject near the center.'],
 ['cart','Coffee cart','Shown beside the event rental invitation on Home. A landscape photo works best.'],
 ['story','Our story','Shown on the Our story page. Try a portrait of your team or café.']
];
export function SiteEditor({packages=[],payments=false,openMenu}:{packages?:{id:string,name:string}[],payments?:boolean,openMenu:()=>void}){
 const [saved,setSaved]=useState<Photos|null>(null);
 const [error,setError]=useState('');
 const path=payments?'recipient':'photos';
 async function load(){
  setError('');
  try{
   const r=await fetch('/api/site-media/'+path,{cache:'no-store'});
   const d=await r.json();
   if(!r.ok)throw new Error(d.error);
   setSaved(payments?(d.src?{gcash:d}:{}):d);
  }catch(e){setError((e as Error).message)}
 }
 useEffect(()=>{void load()},[path]);
 const fields=payments?[['gcash','GCash for pickup','Save the owner’s number and matching QR together to offer GCash at checkout. Verify transfers in GCash before recording payment.']]:[...sections,...packages.map(p=>['package-'+p.id,p.name,'Shown during coffee cart package selection.'])];
 return <section className="site-editor">
  {!payments&&<div className="site-intro"><p>Preview a photo before publishing. Visitors see the change on their next page load.</p><a href="/" target="_blank" rel="noopener" className="under-link">View website ↗</a></div>}
  {error&&<p className="notice error" role="alert">{error} <button onClick={load}>Retry</button></p>}
  {!saved&&!error&&<p>Loading settings…</p>}
  {saved&&fields.map(([slot,title,hint])=><ImageEditor key={slot} slot={slot} title={title} hint={hint} current={saved[slot]} reload={load}/>)}
  {!payments&&<div className="site-intro"><p>To change the featured food and drinks, edit a menu item and select “Feature on homepage”.</p><button className="under-link" onClick={openMenu}>Edit menu photos</button></div>}
 </section>
}
function ImageEditor({slot,title,hint,current,reload}:{slot:string,title:string,hint:string,current?:Photo,reload:()=>Promise<void>}){
 const qr=slot==='gcash';
 const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[busy,setBusy]=useState(false);
 const [status,setStatus]=useState(''),[error,setError]=useState(''),[description,setDescription]=useState('');
 const [phone,setPhone]=useState(current?.phone||'');
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!file){setPreview('');return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 const src=preview||current?.src||(['hero','story'].includes(slot)?'/images/hero.jpg':'');
 function clear(){setFile(null);setDescription('');if(input.current)input.current.value=''}
 async function save(remove=false){
  if(remove&&!window.confirm(qr?'Remove the QR and number and turn off GCash for pickup?':'Restore the original artwork for '+title+'?'))return;
  setBusy(true);setError('');setStatus('');
  try{
   const data=new FormData();
   if(remove)data.set('remove','yes');
   else{
    if(!file)throw new Error('Choose an image first.');
    data.set('photo',file);data.set('phone',phone);data.set('alt',description);
   }
   const res=await fetch('/api/site-media/'+slot,{method:'POST',body:data});
   const d=await res.json();
   if(!res.ok)throw new Error(d.error||'Unable to save changes.');
   await reload();clear();if(remove)setPhone('');
   setStatus(qr?(remove?'GCash is off.':'GCash is available at checkout.'):(remove?'Original restored.':'Photo published.'));
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <form className={'photo-editor '+slot+'-editor'} onSubmit={e=>{e.preventDefault();void save()}}>
  <div className="photo-frame">{src?<img src={src} alt={preview?'Upload preview':current?.alt||title}/>:<div><Coffee size={38}/>{qr?'No QR uploaded':slot==='cart'?'Original cart illustration':'Use original design'}</div>}</div>
  <div className="photo-controls">
   <span className="eyebrow">{file?'Unsaved preview':current?'Live':qr?'Cash only':'Original'}</span>
   <h3>{title}</h3><p>{hint}</p>
   {qr&&<label className="field">Owner’s GCash number<input type="tel" required inputMode="numeric" pattern="09[0-9]{9}" maxLength={11} placeholder="09XXXXXXXXX" value={phone} disabled={busy} onChange={e=>setPhone(e.target.value)}/></label>}
   <label className="field">{qr?'Matching QR image':'Choose photo'}<input type="file" ref={input} accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{
    const f=e.target.files?.[0];setStatus('');setError('');if(!f)return;
    if(f.size>8000000||!['image/jpeg','image/png','image/webp'].includes(f.type)){clear();setError('Choose a JPEG, PNG or WebP up to 8 MB.');return}setFile(f)
   }}/></label><small>JPEG, PNG or WebP · Up to 8 MB</small>
   {file&&!qr&&<label className="field">Photo description for screen readers<input maxLength={160} value={description} onChange={e=>setDescription(e.target.value)} placeholder="What’s in the photo?"/></label>}
   <div className="actions"><button disabled={!file||busy} className="btn small primary"><ImagePlus size={16}/>{busy?'Saving…':qr?'Save GCash details':'Publish photo'}</button>
   {file?<button type="button" className="under-link" disabled={busy} onClick={()=>{clear();setError('');setPhone(current?.phone||'')}}>Discard</button>:current&&<button type="button" className="btn small outline" disabled={busy} onClick={()=>save(true)}><RotateCcw size={15}/>{qr?'Turn off GCash':'Restore original'}</button>}</div>
   {status&&<p role="status">{status}</p>}{error&&<p className="notice error" role="alert">{error}</p>}
  </div>
 </form>
}
