import { t } from './i18n.js';
import { AI_PACKS } from './catalog.js';
export const MODEL_CACHE='reader-ai-models-v1';
const readyUrl=id=>`https://reader.invalid/installed/v1/${id}`;
export const modelUrl=(pack,file)=>`https://huggingface.co/${pack.repo}/resolve/${pack.revision}/${file.path}`;
export function modelPack(id){if(!Object.hasOwn(AI_PACKS,id))throw new Error(t("Неизвестная модель."));return AI_PACKS[id];}
export async function packStates(){
  if(typeof caches==='undefined')return[];
  const cache=await caches.open(MODEL_CACHE),urls=new Set((await cache.keys()).map(request=>request.url)),states=[];
  for(const [id,pack]of Object.entries(AI_PACKS)){const files=pack.files.filter(file=>urls.has(modelUrl(pack,file)));if(files.length||urls.has(readyUrl(id)))states.push({id,bytes:files.reduce((sum,file)=>sum+file.size,0),installed:files.length===pack.files.length&&urls.has(readyUrl(id))});}
  return states;
}
export async function installedPacks(){return(await packStates()).filter(item=>item.installed).map(item=>item.id);}
export async function hasPack(id){return (await installedPacks()).includes(id);}
export async function installPack(id,progress=()=>{},signal){
  if(globalThis.navigator?.locks)return navigator.locks.request('reader-install-'+id,{signal},()=>installLocked(id,progress,signal));
  return installLocked(id,progress,signal);
}
async function installLocked(id,progress,signal){
  const pack=modelPack(id),cache=await caches.open(MODEL_CACHE);
  if((await packStates()).some(item=>item.id===id&&item.installed)){progress(100);return;}
  await cache.delete(readyUrl(id));
  let loaded=0;
  try{
    for(const file of pack.files){
      signal?.throwIfAborted();const url=modelUrl(pack,file),existing=await cache.match(url);
      if(existing){loaded+=file.size;progress(Math.min(99,Math.floor(loaded/pack.bytes*100)));continue;}
      const response=await fetch(url,{signal});
      if(!response.ok||!response.body)throw new Error(t("Не удалось скачать модель. Проверьте интернет и повторите установку."));
      const reader=response.body.getReader();let received=0;
      const stream=new ReadableStream({async pull(controller){try{const{done,value}=await reader.read();if(done){if(received!==file.size)throw new Error(t("Модель загружена не полностью. Повторите установку."));controller.close();return;}received+=value.byteLength;loaded+=value.byteLength;progress(Math.min(99,Math.floor(loaded/pack.bytes*100)));controller.enqueue(value);}catch(error){controller.error(error);}},cancel(reason){return reader.cancel(reason);}});
      await cache.put(url,new Response(stream,{headers:{'Content-Type':file.path.endsWith('.json')?'application/json':'application/octet-stream','Content-Length':String(file.size)}}));
    }
    signal?.throwIfAborted();await cache.put(readyUrl(id),new Response(JSON.stringify({id,revision:pack.revision,bytes:pack.bytes,installed:Date.now()}),{headers:{'Content-Type':'application/json'}}));progress(100);
  }catch(error){await cache.delete(readyUrl(id));throw error;}
}
export async function removePack(id){
  const work=async()=>{const pack=modelPack(id),cache=await caches.open(MODEL_CACHE);await cache.delete(readyUrl(id));const prefix=`https://huggingface.co/${pack.repo}/resolve/`;for(const request of await cache.keys())if(request.url.startsWith(prefix))await cache.delete(request);};
  if(globalThis.navigator?.locks)return navigator.locks.request('reader-install-'+id,work);return work();
}
