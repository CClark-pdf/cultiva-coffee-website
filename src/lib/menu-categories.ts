import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from './auth';
import { db } from './db';

const key = 'menu-categories';
const label = z.string().trim().min(1).max(40).regex(/^[^\u0000-\u001f]+$/);
const entry = z.object({name: label, group: z.enum(['Coffee','Meals','Other'])});
export type Category = z.infer<typeof entry>;
const initial: Category[] = [
  {name:'Coffee', group:'Coffee'}, {name:'Non-coffee', group:'Other'},
  {name:'Meals', group:'Meals'}, {name:'Pastries', group:'Other'}
];

export async function categories(tx: Prisma.TransactionClient = db) {
  const row = await tx.setting.findUnique({where:{key}});
  return row ? entry.array().parse(row.value) : initial;
}

export async function lockMenu(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(36317)`;
}

export async function editCategory(actor:string, data:unknown) {
  const change = z.discriminatedUnion('action',[
    z.object({action:z.literal('remove'), previous:entry}),
    z.object({action:z.literal('save'), previous:entry.optional(), category:entry})
  ]).parse(data);
  return db.$transaction(async tx => {
    await lockMenu(tx);
    const rows = await categories(tx);
    const at = rows.findIndex(c=>c.name===change.previous?.name && c.group===change.previous.group);
    if(change.previous && at<0) throw new HttpError(409,'The category changed. Refresh the menu.');
    let action:string, target:string;
    if(change.action==='remove'){
      if(rows.length===1) throw new HttpError(409,'Keep at least one category.');
      if(await tx.product.count({where:{category:change.previous.name}}))
        throw new HttpError(409,'Move products to another category first.');
      rows.splice(at,1);
      action='CATEGORY_REMOVED';
      target=change.previous.name;
    }else{
      const next=change.category;
      const normal=next.name.normalize('NFKC').toLowerCase();
      if(['all','favorites'].includes(normal)||rows.some((c,i)=>i!==at&&c.name.normalize('NFKC').toLowerCase()===normal))
        throw new HttpError(409,'Choose a unique category name. All and Favorites are reserved.');
      if(change.previous){
        await tx.product.updateMany({where:{category:change.previous.name},data:{category:next.name}});
        rows[at]=next;
      }else{
        if(rows.length>=50) throw new HttpError(400,'The menu supports up to 50 categories.');
        rows.push(next);
      }
      action=change.previous?'CATEGORY_UPDATED':'CATEGORY_ADDED';
      target=(change.previous?change.previous.name+' → ':'')+next.name;
    }
    await tx.setting.upsert({where:{key},create:{key,value:rows},update:{value:rows}});
    await tx.audit.create({data:{actor,action,target}});
    return {ok:true};
  });
}
