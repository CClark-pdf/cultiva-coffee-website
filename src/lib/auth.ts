import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { db } from './db';
import { hash } from './security';
import { isOperations } from './rules';
export class HttpError extends Error {constructor(public status:number,message:string){super(message);}}
export async function currentSession() {const token=(await cookies()).get('cultiva_session')?.value;if(!token)return null;const session=await db.session.findUnique({where:{id:hash(token)},include:{user:true}});if(!session||session.expiresAt<new Date()||!session.user.active)return null;return session;}
export async function requireUser(roles?:string[]) {const s=await currentSession();if(!s)throw new HttpError(401,'Please sign in to continue.');if(!s.verified||(isOperations(s.user.role)&&!s.user.totpEnabled))throw new HttpError(403,'Complete Google Authenticator verification first.');if(roles&&!roles.includes(s.user.role))throw new HttpError(403,'Your role does not have access to this action.');return s.user;}
export async function newSession(userId:string,verified:boolean,expected?:{role:string,passwordHash:string}) {const jar=await cookies();const previous=jar.get('cultiva_session')?.value;if(previous)await db.session.deleteMany({where:{id:hash(previous)}});const token=crypto.randomBytes(32).toString('base64url');const expiresAt=new Date(Date.now()+(verified?8*60*60:10*60)*1000);await db.$transaction(async tx=>{
  const [current]=await tx.$queryRaw<{role:string,passwordHash:string,active:boolean}[]>`SELECT role,"passwordHash",active FROM "User" WHERE id=${userId} FOR UPDATE`;
  if(!current?.active||expected&&(current.role!==expected.role||current.passwordHash!==expected.passwordHash))throw new HttpError(401,'Access changed. Sign in again.');
  await tx.session.create({data:{id:hash(token),userId,verified,expiresAt}});
 });jar.set('cultiva_session',token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',expires:expiresAt});}
export async function rateLimit(key:string,limit=10,seconds=900) {await db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;let row=await tx.attempt.findUnique({where:{key}});if(row&&row.expiresAt<new Date()){await tx.attempt.delete({where:{key}});row=null;}if(row&&row.count>=limit)throw new HttpError(429,'Too many attempts. Try again in '+Math.max(1,Math.ceil((row.expiresAt.getTime()-Date.now())/1000))+' seconds.');await tx.attempt.upsert({where:{key},create:{key,count:1,expiresAt:new Date(Date.now()+seconds*1000)},update:{count:{increment:1}}});});}
export async function guardOrigin(contentType='application/json') {const h=await headers();const origin=h.get('origin');const configured=process.env.APP_URL;const host=h.get('x-forwarded-host')||h.get('host');if(!origin||!(origin===configured||new URL(origin).host===host))throw new HttpError(403,'Invalid request origin.');if(!(h.get('content-type')||'').includes(contentType))throw new HttpError(415,'Invalid request content type.');}
export const safeUser=(u:{id:string,name:string,email:string,role:string})=>({id:u.id,name:u.name,email:u.email,role:u.role});
