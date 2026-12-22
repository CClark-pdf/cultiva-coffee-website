import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {db} from '@/lib/db';
import {guardOrigin,HttpError,requireUser} from '@/lib/auth';
import {requireWebsiteEditing} from '@/lib/website-editing';
import {sitePhotos} from '@/lib/site-images';

type Context={params:Promise<{slot:string}>};
const valid=(slot:string)=>['hero','cart','story','logo','gcash'].includes(slot)||/^package-[a-z0-9-]{1,90}$/.test(slot);
const error=(message:string,status=400)=>Response.json({error:message},{status});
const privateHeaders={'Cache-Control':'private, no-store'};
function failure(e:unknown){
  if(e instanceof HttpError)return error(e.message,e.status);
  console.error('Site media request failed',e instanceof Error?e.name:'Unknown error');
  return error('Could not load or save this image. Please try again.',500);
}

export async function GET(req:Request,{params}:Context){
 try{
  const {slot}=await params;
  if(slot==='photos')return Response.json(await sitePhotos(),{headers:privateHeaders});
  if(slot==='options'){
    const row=await db.siteImage.findUnique({where:{slot:'gcash'},select:{version:true}});
    return Response.json({gcash:!!row},{headers:privateHeaders});
  }
  if(slot==='recipient'){
    await requireUser(['ADMIN','CUSTOMER']);
    const row=await db.siteImage.findUnique({where:{slot:'gcash'},select:{phone:true,version:true}});
    return Response.json(row?{phone:row.phone,src:'/api/site-media/gcash?v='+row.version}:{phone:'',src:''},{headers:privateHeaders});
  }
  if(!valid(slot))return error('Unknown image.',404);
  if(slot==='gcash')await requireUser(['ADMIN','CUSTOMER']);
  const image=await db.siteImage.findUnique({where:{slot}});
  if(!image||new URL(req.url).searchParams.get('v')!==image.version)return error('Image unavailable.',404);
  return new Response(new Uint8Array(image.bytes),{headers:{'Content-Type':slot==='gcash'?'image/png':'image/webp',
    'Cache-Control':slot==='gcash'?'private, no-store':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});
 }catch(e){return failure(e)}
}

export async function POST(req:Request,{params}:Context){
 try{
  await guardOrigin('multipart/form-data');
  const admin=await requireUser(['ADMIN']);
  const {slot}=await params;
  if(!valid(slot))return error('Unknown image.',404);
  const qr=slot==='gcash';
  if(Number(req.headers.get('content-length')||0)>8_500_000)return error('Choose a photo up to 8 MB.',413);
  const form=await req.formData();
  const remove=form.get('remove')==='yes';
  const phone=qr?String(form.get('phone')||'').trim():null;
  const alt=qr?'Shop GCash QR code':String(form.get('alt')||'').trim();
  let bytes:Uint8Array<ArrayBuffer>|undefined;
  if(!remove){
    if(qr&&!/^09\d{9}$/.test(phone!))return error('Enter an 11-digit GCash number starting with 09.');
    if(alt.length>160)return error('Keep the description under 161 characters.');
    const file=form.get('photo');
    if(!(file instanceof File)||!file.size||file.size>8_000_000)return error('Choose a JPEG, PNG or WebP image up to 8 MB.');
    try{
      const image=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:55_000_000,failOn:'error'});
      const meta=await image.metadata();
      if(!['jpeg','png','webp'].includes(meta.format||'')||!meta.width||!meta.height)return error('Choose a JPEG, PNG or WebP image.');
      const size=qr?1500:2000;
      const resized=image.rotate().resize(size,size,{fit:'inside',withoutEnlargement:true});
      bytes=new Uint8Array(await (qr?resized.png():resized.webp({quality:86})).toBuffer());
    }catch{return error('Unable to read the image. Choose a valid JPEG, PNG or WebP file.')}
  }
  await db.$transaction(async tx=>{
    if(!qr)await requireWebsiteEditing(tx);
    if(remove)await tx.siteImage.deleteMany({where:{slot}});
    else{
      const data={alt,phone,bytes:bytes!,version:randomUUID()};
      await tx.siteImage.upsert({where:{slot},create:{slot,...data},update:data});
    }
    await tx.audit.create({data:{actor:admin.id,action:remove?'SITE_IMAGE_RESET':'SITE_IMAGE_SAVED',target:slot}});
  });
  return Response.json({ok:true});
 }catch(e){return failure(e)}
}
