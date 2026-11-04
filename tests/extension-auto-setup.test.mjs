import {t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText} from '../extension/i18n.js';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import vm from'node:vm';
import{findLanguage,LANGUAGES,baseLanguage}from'../extension/core.js';import{AI_PACKS}from'../extension/catalog.js';
const source=(await readFile(new URL('../extension/translation.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace(/export /g,'')+'\nglobalThis.api={LocalTranslation,translationPlan};';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};},tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup({chrome,installed=false,defer=false,error}={}){
 const downloads=[],requests=[],progress=[],pending=deferred();let ready=installed,failure=error;
 const context={t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText,AbortController,findLanguage,LANGUAGES,baseLanguage,AI_PACKS,Translator:chrome,hasPack:async()=>ready,
  installPack:async(id,report,signal)=>{signal.throwIfAborted();downloads.push({id,signal});report(25);if(defer)await Promise.race([pending.promise,new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))]);if(failure)throw failure;signal.throwIfAborted();ready=true;report(100);},
  aiRequest:async(command,data)=>{requests.push({command,...data});return{text:'Traducere în română.'};}};
 vm.runInNewContext(source,context);
 return{...context.api,downloads,requests,progress,pending,clearFailure(){failure=undefined;},reader(settings={}){return new context.api.LocalTranslation({sourceLanguage:'en-US',language:'ro',...settings},'',(percent,details)=>progress.push({percent,...details}),{allowDownload:true});}};
}
test('reading automatically prepares a downloadable Chrome language pair and immediately translates',async()=>{
 let creates=0;const t=setup({chrome:{async availability(){return'downloadable';},async create({monitor,signal}){creates++;assert.equal(signal.aborted,false);monitor({addEventListener(_,fn){fn({loaded:.5});}});return{async translate(){return'Traducere în română.';},destroy(){}};}}}),reader=t.reader();
 await reader.initialize('English text');assert.equal(reader.provider,'chrome');assert.equal(await reader.translate('English text'),'Traducere în română.');assert.equal(creates,1);assert.equal(t.downloads.length,0);assert.ok(t.progress.some(p=>p.engine==='chrome'&&p.percent===50));reader.destroy();
});
test('reading installs missing NLLB for an unsupported Chrome language and reuses it next time',async()=>{
 const t=setup(),reader=t.reader({language:'uz'});await reader.initialize('English text');assert.equal(reader.provider,'nllb');assert.equal(t.downloads.length,1);assert.equal(t.progress[0].bytes,AI_PACKS.nllb.bytes);assert.equal(t.progress.at(-1).percent,100);await reader.translate('English text');assert.equal(t.requests[0].target,'uzn_Latn');reader.destroy();
 const next=t.reader({language:'ru-RU'});await next.initialize('English text');assert.equal(t.downloads.length,1);next.destroy();
});
test('Chrome activation or model creation failures automatically prepare NLLB during reading',async()=>{
 const t=setup({chrome:{async availability(){return'downloadable';},async create(){throw Object.assign(new Error('user activation required'),{name:'NotAllowedError'});}}}),reader=t.reader();await reader.initialize('English text');assert.equal(reader.provider,'nllb');assert.equal(t.downloads.length,1);assert.equal(await reader.translate('English text'),'Traducere în română.');reader.destroy();
});
test('a failed Chrome translation automatically downloads its missing replacement and retries the fragment',async()=>{
 const t=setup({chrome:{async availability(){return'available';},async create(){return{async translate(){throw new Error('translation interrupted');},destroy(){}};}}}),reader=t.reader();await reader.initialize('English text');assert.equal(t.downloads.length,0);assert.equal(await reader.translate('English text'),'Traducere în română.');assert.equal(t.downloads.length,1);assert.equal(reader.provider,'nllb');reader.destroy();
});
test('destroying the reader aborts a pending model download and suppresses late progress',async()=>{
 const t=setup({defer:true}),reader=t.reader();const reading=reader.initialize('English text'),outcome=assert.rejects(reading,e=>e.name==='AbortError');await tick();assert.equal(t.downloads.length,1);assert.equal(reader.preparing,true);reader.destroy();await outcome;assert.equal(t.downloads[0].signal.aborted,true);assert.equal(reader.preparing,false);const count=t.progress.length;assert.doesNotThrow(()=>reader.progress('nllb',100));assert.equal(t.progress.length,count);assert.equal(t.requests.length,0);
});
test('a failed automatic download can be retried without sending the user to settings',async()=>{
 const t=setup({error:new Error('offline')}),reader=t.reader();await assert.rejects(reader.initialize('English text'),e=>e.name!=='SetupRequired'&&/интернет.*Продолжить/.test(e.message));assert.equal(reader.preparing,false);reader.destroy();t.clearFailure();const retry=t.reader();await retry.initialize('English text');assert.equal(retry.provider,'nllb');assert.equal(t.downloads.length,2);retry.destroy();
});
test('read-only availability checks and same-language speech never trigger downloads',async()=>{
 const t=setup();const plan=await t.translationPlan('en-US','ro');assert.equal(plan.installed,false);assert.equal(t.downloads.length,0);const reader=t.reader({sourceLanguage:'ro'});await reader.initialize('Text în română');assert.equal(await reader.translate('Text în română'),'Text în română');assert.equal(t.downloads.length,0);reader.destroy();
});
test('a late Chrome session is released if reading stops during its creation',async()=>{
 const creation=deferred();let released=false,notify;const t=setup({chrome:{async availability(){return'downloadable';},async create({monitor}){monitor({addEventListener(_,fn){notify=fn;}});return creation.promise;}}}),reader=t.reader();const reading=reader.initialize('English text'),outcome=assert.rejects(reading,e=>e.name==='AbortError');await tick();reader.destroy();const count=t.progress.length;assert.doesNotThrow(()=>notify({loaded:.8}));assert.equal(t.progress.length,count);creation.resolve({destroy(){released=true;}});await outcome;assert.equal(released,true);assert.equal(t.downloads.length,0);
});
