import {z} from 'zod';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db } from './db';
import { currentSession, HttpError, rateLimit, requireUser } from './auth';
import { hash } from './security';

const role=z.enum(['CUSTOMER','STAFF','ADMIN']);
const currentPassword=z.string().min(1).max(128);

export async function changeRole(body:unknown){
  const admin=await requireUser(['ADMIN']);
  const d=z.object({
    id:z.string().min(1).max(100), from:role, role, currentPassword,
    initialPassword:z.string().min(8).max(128).optional()
  }).parse(body);
  if(admin.id===d.id) throw new HttpError(400,'You cannot change your own role.');
  if(d.from===d.role) throw new HttpError(400,'Choose a different role.');
  if(d.from==='CUSTOMER'&&!d.initialPassword) throw new HttpError(400,'Set a new team password.');
  await rateLimit('change-role:'+admin.id,12);
  if(!await bcrypt.compare(d.currentPassword,admin.passwordHash)) throw new HttpError(403,'Your Admin password is incorrect.');
  const session=await currentSession();
  const passwordHash=d.from==='CUSTOMER'?await bcrypt.hash(d.initialPassword!,12):undefined;
  return db.$transaction(async tx=>{
    // Serialize team changes, including simultaneous attempts to demote each other.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(36318)`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${d.id}))`;
    const stillAdmin=session && await tx.session.findFirst({where:{
      id:session.id,userId:admin.id,verified:true,expiresAt:{gt:new Date()},
      user:{active:true,role:'ADMIN',totpEnabled:true,passwordHash:admin.passwordHash}
    }});
    if(!stillAdmin) throw new HttpError(403,'Sign in again as Admin.');
    const target=await tx.user.findUnique({where:{id:d.id}});
    if(!target?.active||target.role!==d.from) throw new HttpError(409,'Account access changed. Refresh User access.');
    if(passwordHash && (d.initialPassword===d.currentPassword || await bcrypt.compare(d.initialPassword!,target.passwordHash)))
      throw new HttpError(400,'Choose a different initial team password.');
    const reset=d.from==='CUSTOMER'||d.role==='CUSTOMER';
    await tx.user.update({where:{id:d.id,role:d.from,active:true},data:{
      role:d.role,passwordHash,
      ...(reset?{totpSecret:null,totpEnabled:false,lastTotpStep:0n,recoveryHashes:[]}:{}),
    }});
    await tx.session.deleteMany({where:{userId:d.id}});
    await tx.passwordResetToken.deleteMany({where:{userId:d.id}});
    await tx.audit.create({data:{actor:admin.id,action:'ROLE_'+d.from+'_TO_'+d.role,target:d.id}});
    return {ok:true};
  });
}

export async function issueCustomerCode(body:unknown){
  const user=await requireUser(['CUSTOMER']);
  const d=z.object({currentPassword}).parse(body);
  await rateLimit('save-code:'+user.id,5);
  if(!await bcrypt.compare(d.currentPassword,user.passwordHash)) throw new HttpError(403,'Current password is incorrect.');
  const code=crypto.randomBytes(16).toString('hex');
  await db.$transaction(async tx=>{
    const result=await tx.user.updateMany({where:{id:user.id,active:true,role:'CUSTOMER',passwordHash:user.passwordHash},
      data:{recoveryHashes:[hash('customer:'+code)]}});
    if(!result.count) throw new HttpError(409,'Sign in again.');
    await tx.audit.create({data:{actor:user.id,action:'CUSTOMER_CODE_CREATED',target:user.id}});
  });
  return {code:code.match(/.{4}/g)!.join('-')};
}

export async function redeemCustomerCode(email:string,code:string,password:string){
  await rateLimit('redeem-code:'+email,6);
  const passwordHash=await bcrypt.hash(password,12);
  const digest=hash('customer:'+code.toLowerCase().replace(/[-\s]/g,''));
  await db.$transaction(async tx=>{
    const user=await tx.user.findUnique({where:{email},select:{id:true}});
    const result=user && await tx.user.updateMany({where:{
      id:user.id,role:'CUSTOMER',active:true,recoveryHashes:{has:digest}
    },data:{passwordHash,recoveryHashes:[]}});
    if(!user||!result?.count) throw new HttpError(400,'The email or recovery code is incorrect or expired.');
    await tx.session.deleteMany({where:{userId:user.id}});
    await tx.passwordResetToken.deleteMany({where:{userId:user.id}});
    await tx.audit.create({data:{actor:user.id,action:'CUSTOMER_CODE_REDEEMED',target:user.id}});
  });
  return {ok:true};
}
