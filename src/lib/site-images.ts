import {db} from './db';

export async function sitePhotos(){
  const rows=await db.siteImage.findMany({
    where:{slot:{in:['hero','cart','story']}},
    select:{slot:true,alt:true,version:true}
  });
  return Object.fromEntries(rows.map(({slot,alt,version})=>[slot,{alt,src:'/api/site-media/'+slot+'?v='+version}]));
}
