import {shopContent} from '@/lib/operations';
import Cultiva from './ui';
import {sitePhotos} from '@/lib/site-images';

export const dynamic='force-dynamic';
export default async function Page(){
  const photos=await sitePhotos().catch(()=>({}));
  return <Cultiva photos={photos} initial={await shopContent().catch(()=>undefined)}/>;
}
