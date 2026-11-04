import { t, getLocale } from './i18n.js';
let worker,serial=0;const pending=new Map();
export function aiRequest(command,data={}){
  if(!worker){worker=new Worker(new URL('./ai-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data:message})=>{const task=pending.get(message.id);if(!task)return;pending.delete(message.id);if(message.error)task.reject(new Error(message.error));else task.resolve(message.result);};worker.onerror=()=>{disposeAI(t("Не удалось запустить локальную модель. Выберите другой движок и повторите."));};}
  return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});worker.postMessage({id,command,locale:getLocale(),...data});});
}
export function disposeAI(reason=t("Локальный движок остановлен.")) {worker?.terminate();worker=undefined;for(const task of pending.values())task.reject(new Error(reason));pending.clear();}
