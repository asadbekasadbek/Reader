import {t,setLocale,getLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText} from '../extension/i18n.js';
import { findLanguage,matchesVoiceLanguage } from '../extension/core.js';
import {test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import vm from'node:vm';
const source=(await readFile(new URL('../extension/offscreen.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'');
function player(options={}){const messages=[],requests=[],revoked=[],playRequests=[];const utterances=[];let receiver,instance,counter=0;
class Audio{constructor(){instance=this;this.src='';this.ended=false;this.plays=0;}addEventListener(){}pause(){}load(){this.ended=false;}removeAttribute(){this.src='';}getAttribute(){return this.src;}play(){this.plays++;this.ended=false;if(!options.deferPlay)return Promise.resolve();return new Promise((resolve,reject)=>playRequests.push({resolve,reject}));}}
class LocalTranslation{async initialize(){}async translate(text){return`Русский перевод: ${text}`;}destroy(){}}
const context={t,setLocale,getLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText,Audio,LocalTranslation:options.Translation||LocalTranslation,findLanguage,matchesVoiceLanguage,disposeAI(){},installedVoices:async()=>options.installed||[],SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},baseLanguage:value=>value.split('-')[0],setTimeout,clearTimeout,speechSynthesis:{getVoices(){return options.native||[];},speak(value){utterances.push(value);},cancel(){},pause(){},resume(){}},URL:{createObjectURL(){return`blob:${++counter}`;},revokeObjectURL(url){revoked.push(url);}},chrome:{runtime:{id:'test',onMessage:{addListener(fn){receiver=fn;}},async sendMessage(message){messages.push(structuredClone(message));return{ok:true};}}},synthesizeLocal(text,voice,speaker){return new Promise((resolve,reject)=>requests.push({text,voice,speaker,resolve,reject}));}};
vm.runInNewContext(source,context);return{messages,requests,revoked,playRequests,utterances,audio:instance,send:(command,data={})=>new Promise(resolve=>receiver({namespace:'reader',target:'offscreen',command,...data},{id:'test'},resolve))};}
const tick=()=>new Promise(resolve=>setImmediate(resolve)),job=id=>({id,index:0,queue:[{text:'Original English',id:'p1'},{text:'Next English',id:'p2'}],settings:{engine:'neural',voice:'ru_RU-irina-medium',language:'ru-RU',rate:1.2}});
test('neural voice receives translated text, while progress retains original IDs',async()=>{const p=player();await p.send('start',{job:job('a')});await tick();assert.equal(p.requests[0].text,'Русский перевод: Original English');p.requests[0].resolve(new Blob(['audio']));await tick();assert.equal(p.audio.plays,1);assert.equal(p.messages.at(-1).spokenText,'Русский перевод: Original English');await p.send('stop');});
test('pause during local synthesis prevents audio from starting',async()=>{const p=player();await p.send('start',{job:job('a')});await tick();await p.send('pause');p.requests[0].resolve(new Blob(['audio']));await tick();assert.equal(p.audio.plays,0);await p.send('resume');assert.equal(p.audio.plays,1);await p.send('stop');});
test('stop discards a late local inference result',async()=>{const p=player();await p.send('start',{job:job('a')});await tick();await p.send('stop');p.requests[0].resolve(new Blob(['late']));await tick();assert.equal(p.audio.plays,0);});
test('only finished fragments are marked read before advancing',async()=>{const p=player();await p.send('start',{job:job('a')});await tick();p.requests[0].resolve(new Blob(['first']));await tick();p.audio.ended=true;p.audio.onended();await tick();assert.ok(p.messages.some(message=>message.completedIndex===0));assert.equal(p.requests[1].text,'Русский перевод: Next English');p.requests[1].resolve(new Blob(['second']));await tick();p.audio.ended=true;p.audio.onended();await tick();assert.equal(p.messages.at(-1).status,'ended');assert.equal(p.messages.at(-1).completedIndex,1);await p.send('stop');});

test('reading advances through every paragraph until the user pauses it',async()=>{
 const p=player(),book=job('continuous');book.queue=Array.from({length:4},(_,index)=>({id:'p'+index,text:'Paragraph '+index}));
 await p.send('start',{job:book});await tick();
 for(let index=0;index<4;index++){
  assert.equal(p.requests[index].text,'Русский перевод: Paragraph '+index);p.requests[index].resolve(new Blob(['voice']));await tick();
  assert.equal(p.audio.plays,index+1);p.audio.ended=true;p.audio.onended();await tick();
 }
 assert.deepEqual(p.messages.filter(item=>Number.isInteger(item.completedIndex)).map(item=>item.completedIndex),[0,1,2,3]);assert.equal(p.messages.at(-1).status,'ended');await p.send('stop');
});
test('changing settings on a paused job cannot start speaking by itself',async()=>{
 const p=player(),book=job('paused-setting');book.startPaused=true;
 await p.send('start',{job:book});await tick();assert.equal(p.requests.length,0);assert.equal(p.messages.at(-1).status,'paused');
 await p.send('resume');await tick();p.requests[0].resolve(new Blob(['voice']));await tick();assert.equal(p.audio.plays,1);await p.send('stop');
});

const interruptedPlay=()=>Object.assign(new Error('The play() request was interrupted by a call to pause().'),{name:'AbortError'});
async function startingAudio(t){const p=player({deferPlay:true});t.after(()=>p.send('stop'));await p.send('start',{job:job('pending-audio')});await tick();p.requests[0].resolve(new Blob(['voice']));await tick();assert.equal(p.playRequests.length,1);return p;}
test('pausing a pending play request remains paused and resumes through the next paragraph',async t=>{
 const p=await startingAudio(t);await p.send('pause');p.playRequests[0].reject(interruptedPlay());await tick();
 assert.equal(p.messages.at(-1).status,'paused');assert.ok(!p.messages.some(message=>message.status==='error'));
 const resume=p.send('resume');p.playRequests[1].resolve();await resume;await tick();assert.equal(p.messages.at(-1).status,'playing');
 p.audio.ended=true;p.audio.onended();await tick();assert.equal(p.requests[1].text,'Русский перевод: Next English');assert.equal(p.messages.filter(message=>message.completedIndex===0).length,1);
});
test('a late rejection from before pause cannot overwrite newer resumed playback',async t=>{
 const p=await startingAudio(t);await p.send('pause');const resume=p.send('resume');p.playRequests[1].resolve();await resume;await tick();
 p.playRequests[0].reject(interruptedPlay());await tick();assert.equal(p.messages.at(-1).status,'playing');assert.ok(!p.messages.some(message=>message.status==='error'));
});
test('resume acknowledges immediately so pause stays responsive while audio is loading',async t=>{
 const p=await startingAudio(t);p.playRequests[0].resolve();await tick();await p.send('pause');let acknowledged=false;
 const resume=p.send('resume').then(()=>{acknowledged=true;});await tick();const immediate=acknowledged;
 await p.send('pause');p.playRequests[1].reject(interruptedPlay());await resume;await tick();
 assert.equal(immediate,true);assert.equal(p.messages.at(-1).status,'paused');assert.ok(!p.messages.some(message=>message.status==='error'));
});
test('changing the fragment discards the old pending play request',async t=>{
 const p=await startingAudio(t);await p.send('skip',{delta:1});await tick();p.requests[1].resolve(new Blob(['next voice']));await tick();
 p.playRequests[1].resolve();await tick();p.playRequests[0].reject(interruptedPlay());await tick();
 assert.equal(p.messages.at(-1).status,'playing');assert.equal(p.messages.at(-1).index,1);assert.ok(!p.messages.some(message=>message.status==='error'||message.completedIndex===0));
});
test('real browser playback failures are reported clearly and remain resumable',async t=>{
 const p=await startingAudio(t);p.playRequests[0].reject(Object.assign(new Error('play() failed because the user did not interact'),{name:'NotAllowedError'}));await tick();
 assert.equal(p.messages.at(-1).status,'error');assert.match(p.messages.at(-1).error,/Нажмите «Продолжить»/);
 const resume=p.send('resume');p.playRequests[1].resolve();await resume;await tick();assert.equal(p.messages.at(-1).status,'playing');
});
test('a late successful play promise cannot take the player out of pause',async t=>{
 const p=await startingAudio(t);await p.send('pause');p.playRequests[0].resolve();await tick();assert.equal(p.messages.at(-1).status,'paused');
});
test('a current browser media abort is recoverable as pause without a setup error',async t=>{
 const p=await startingAudio(t);p.playRequests[0].reject(interruptedPlay());await tick();assert.equal(p.messages.at(-1).status,'paused');assert.ok(!p.messages.some(message=>message.status==='error'));
 const resume=p.send('resume');p.playRequests[1].resolve();await resume;await tick();assert.equal(p.messages.at(-1).status,'playing');
});

test('automatic speech falls back from a failed installed Piper voice to installed MMS',async t=>{
 const p=player({installed:['ru_RU-irina-medium','mms-rus']});t.after(()=>p.send('stop'));const j=job('auto-voices');j.settings.engine='auto';await p.send('start',{job:j});await tick();assert.equal(p.requests[0].voice,'ru_RU-irina-medium');p.requests[0].reject(new Error('Model failed'));await tick();assert.equal(p.requests[1].voice,'mms-rus');p.requests[1].resolve(new Blob(['mms audio']));await tick();assert.equal(p.audio.plays,1);assert.ok(!p.messages.some(message=>message.status==='error'));
});
test('automatic speech tries only installed models and falls back to a local system voice',async t=>{
 const p=player({installed:['mms-rus'],native:[{name:'Милена',voiceURI:'local-ru',lang:'ru-RU',localService:true}]});t.after(()=>p.send('stop'));const j=job('auto-local');j.settings.engine='auto';await p.send('start',{job:j});await tick();assert.equal(p.requests.length,1);assert.equal(p.requests[0].voice,'mms-rus');p.requests[0].reject(new Error('MMS failed'));await tick();assert.equal(p.utterances.length,1);assert.equal(p.utterances[0].voice.voiceURI,'local-ru');assert.equal(p.messages.at(-1).status,'playing');
});
test('automatic speech does not silently choose a system online voice',async t=>{
 const p=player({native:[{name:'Online',voiceURI:'cloud-ru',lang:'ru-RU',localService:false}]});t.after(()=>p.send('stop'));const j=job('auto-no-cloud');j.settings.engine='auto';await p.send('start',{job:j});await tick();assert.equal(p.utterances.length,0);assert.equal(p.messages.at(-1).status,'error');assert.match(p.messages.at(-1).error,/нет установленного голоса/);
});

function preparingPlayer(){
 const instances=[];let ready=false;
 class Translation{
  constructor(config,hint,report,options){this.report=report;this.options=options;instances.push(this);}
  initialize(){if(ready)return Promise.resolve();this.preparing=true;this.report(0,{engine:'nllb',bytes:100});return new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject;});}
  complete(){ready=true;this.preparing=false;this.report(100,{engine:'nllb',bytes:100});this.resolve();}
  async translate(text){return'Подготовленный перевод: '+text;}
  destroy(){if(this.preparing){this.aborted=true;this.preparing=false;this.reject(Object.assign(new Error('cancelled'),{name:'AbortError'}));}}
 }
 return{...player({Translation}),instances};
}
test('automatic preparation is visible and reading starts at the same fragment after the model is ready',async()=>{
 const p=preparingPlayer(),book=job('prepare');book.index=1;await p.send('start',{job:book});await tick();assert.equal(p.instances[0].options.allowDownload,true);assert.equal(p.requests.length,0);
 p.instances[0].report(35,{engine:'nllb',bytes:100});await tick();assert.equal(p.messages.at(-1).preparation.progress,35);assert.equal(p.messages.at(-1).index,1);
 p.instances[0].complete();await tick();assert.equal(p.requests[0].text,'Подготовленный перевод: Next English');assert.equal(p.messages.at(-1).status,'synthesizing');assert.equal(p.messages.filter(m=>Number.isInteger(m.completedIndex)).length,0);p.requests[0].resolve(new Blob(['voice']));await tick();assert.equal(p.audio.plays,1);await p.send('stop');
});
test('pause and resume during automatic preparation reuse the download without starting audio early',async()=>{
 const p=preparingPlayer();await p.send('start',{job:job('prepare-pause')});await tick();await p.send('pause');p.instances[0].report(40,{engine:'nllb',bytes:100});await tick();assert.equal(p.messages.at(-1).status,'paused');assert.equal(p.audio.plays,0);
 await p.send('resume');await tick();assert.equal(p.instances.length,1);assert.equal(p.requests.length,0);p.instances[0].complete();await tick();assert.equal(p.requests.length,1);p.requests[0].resolve(new Blob(['voice']));await tick();assert.equal(p.audio.plays,1);await p.send('stop');
});
test('finishing a download while paused cannot start speaking until resume',async()=>{
 const p=preparingPlayer();await p.send('start',{job:job('prepare-paused')});await tick();await p.send('pause');p.instances[0].complete();await tick();assert.equal(p.requests.length,0);assert.equal(p.audio.plays,0);assert.equal(p.messages.at(-1).status,'paused');await p.send('resume');await tick();assert.equal(p.requests.length,1);await p.send('stop');
});
test('stopping automatic preparation aborts it and discards late progress without a playback error',async()=>{
 const p=preparingPlayer();await p.send('start',{job:job('prepare-stop')});await tick();await p.send('stop');const count=p.messages.length;assert.equal(p.instances[0].aborted,true);p.instances[0].report(90,{engine:'nllb',bytes:100});await tick();assert.equal(p.messages.length,count);assert.equal(p.requests.length,0);assert.ok(!p.messages.some(m=>m.status==='error'));
});

test('updating interface locale during speech changes no voice, audio or reading position',async tst=>{
 tst.after(()=>setLocale('ru'));const p=player(),book=job('locale-playing');book.index=1;await p.send('start',{job:book});await tick();p.requests[0].resolve(new Blob(['voice']));await tick();assert.equal(p.audio.plays,1);await p.send('locale',{locale:'uz'});assert.equal(getLocale(),'uz');assert.equal(book.settings.uiLanguage,'uz');assert.equal(book.settings.language,'ru-RU');assert.equal(book.index,1);assert.equal(p.audio.plays,1);assert.equal(p.requests.length,1);assert.ok(!p.messages.some(message=>message.status==='error'));await p.send('stop');
});
