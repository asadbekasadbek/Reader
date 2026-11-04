import { t, setLocale } from './i18n.js';
import { env,pipeline,AutoTokenizer,VitsModel } from './vendor/transformers/runtime.js';
import { MODEL_CACHE,hasPack } from './model-cache.js';
import { AI_PACKS } from './catalog.js';
import { uzbekCyrillic, speechChunks } from './voice-text.js';
env.allowLocalModels=true;env.allowRemoteModels=false;env.useBrowserCache=false;env.useFS=false;env.useFSCache=false;env.useCustomCache=true;
env.localModelPath=new URL('./missing-models/',import.meta.url).href;
env.customCache={async match(key){if(!/^https:\/\/huggingface\.co\//.test(String(key)))return undefined;return(await caches.open(MODEL_CACHE)).match(key);},async put(){throw new Error(t("Сначала установите модель в настройках Reader."));}};
env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;env.backends.onnx.wasm.wasmPaths=new URL('./vendor/transformers/',import.meta.url).href;
let translation,speech,speechId,serial=Promise.resolve();
async function load(id,task){if(!await hasPack(id))throw new Error(t("Сначала установите выбранную модель в настройках Reader."));const model=AI_PACKS[id];return pipeline(task,model.repo,{revision:model.revision,dtype:'q8',device:'wasm',local_files_only:true});}
async function loadSpeech(id){
  if(!await hasPack(id))throw new Error(t("Сначала установите выбранную модель в настройках Reader."));
  const pack=AI_PACKS[id],options={revision:pack.revision,dtype:pack.dtype||'q8',device:'wasm',local_files_only:true};
  const [tokenizer,model]=await Promise.all([AutoTokenizer.from_pretrained(pack.repo,options),VitsModel.from_pretrained(pack.repo,options)]);
  return{tokenizer,model,dispose:()=>model.dispose()};
}
async function handle(message){setLocale(message.locale);
  if(message.command==='translate'){
    translation??=load('nllb','translation').catch(error=>{translation=undefined;throw error;});const translator=await translation;
    const result=await translator(message.text,{src_lang:message.source,tgt_lang:message.target,max_new_tokens:512,num_beams:1,do_sample:false});
    const text=result[0]?.translation_text;if(!text?.trim())throw new Error(t("Модель вернула пустой перевод. Попробуйте другой движок."));return{text};
  }
  if(message.command==='speak'){
    if(speechId!==message.voice){if(speech)await(await speech).dispose();speechId=message.voice;speech=loadSpeech(message.voice).catch(error=>{speechId=undefined;speech=undefined;throw error;});}
    const engine=await speech,text=AI_PACKS[message.voice].transliterate==='uz-cyrl'?uzbekCyrillic(message.text):message.text,parts=[];
    for(const chunk of speechChunks(text)){const output=await engine.model(engine.tokenizer(chunk));parts.push(new Float32Array(output.waveform.data));}
    const audio=new Float32Array(parts.reduce((sum,part)=>sum+part.length,0));let offset=0;for(const part of parts){audio.set(part,offset);offset+=part.length;}return{audio,sampleRate:engine.model.config.sampling_rate};
  }
  throw new Error(t("Неизвестная команда локального движка."));
}
self.onmessage=({data:message})=>{serial=serial.catch(()=>{}).then(()=>handle(message)).then(result=>self.postMessage({id:message.id,result},result.audio?[result.audio.buffer]:[])).catch(error=>self.postMessage({id:message.id,error:error.message||t("Не удалось выполнить локальную модель.")}));};
