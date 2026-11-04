import {t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText} from '../extension/i18n.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { DEFAULT_SETTINGS, LANGUAGES, baseLanguage, validateSettings } from '../extension/core.js';
import { linesFromContent, viewportRect } from '../extension/pdf-text.js';
import { isTranslationInstalled } from '../extension/translation.js';

const source=(await readFile(new URL('../extension/reader.js',import.meta.url),'utf8'))
  .replace(/^import .*;\n/gm,'').replaceAll('import.meta.url',JSON.stringify(new URL('../extension/reader.js',import.meta.url).href));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function reader(options={}) {
  const elements=new Map(),calls=[],messages=[],storageListeners=[];
  class Element {
    hidden=false;disabled=false;textContent='';title='';value='';children=[];clientWidth=700;width=600;height=800;
    style={removeProperty(name){delete this[name];}};
    classList={values:new Set(),toggle(name,enabled){if(enabled)this.values.add(name);else this.values.delete(name);}};
    add(child){this.children.push(child);} append(child){this.children.push(child);} replaceChildren(...children){this.children=children;}
    setAttribute(name,value){this[name]=value;}getContext(){return{};}
  }
  const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  $('empty').hidden=true;$('error').hidden=true;
  const viewport={width:600,height:800,convertToViewportPoint(x,y){return[x,800-y];}};
  const page={getViewport(){return viewport;},render(){return{promise:Promise.resolve(),cancel(){calls.push('cancel-render');}};},async getAnnotations(){return[{subtype:'Link',url:'https://example.com',rect:[1,2,3,4]}];},getTextContent(){return options.extraction?.promise??Promise.resolve({items:[{str:options.text||'Original PDF text',transform:[1,0,0,12,20,700],width:150,height:12}]});}};
  // PDF.js 6 exposes destroy on PDFDocumentLoadingTask; the proxy has no destroy.
  const doc={numPages:options.pages?.length||1,async getPage(number){return options.pages?{...page,getTextContent(){return options.extractions?.[number]?.promise??Promise.resolve({items:options.pages[number-1]});}}:page;}};
  const task={promise:options.loading?.promise??Promise.resolve(doc),async destroy(){calls.push('destroy-loading-task');if(options.destroyError)throw options.destroyError;}};
  doc.loadingTask=task;
  let state={sourceId:'pdf-test',status:'playing',language:'ru-RU',text:'Original PDF text',spokenText:'Русский текст',completedIds:['pdf-1-0'],index:0,total:1,currentId:'pdf-1-0'};
  const context={t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText,URL,URLSearchParams,devicePixelRatio:1,Option:class{},LANGUAGES,baseLanguage,validateSettings,linesFromContent,viewportRect,isTranslationInstalled,fillVoiceOptions(){},
    document:{getElementById:$,createElement:()=>new Element()},location:{search:'?id=pdf-test',pathname:'/reader.html'},history:{replaceState(...args){calls.push(['history',...args]);}},
    speechSynthesis:{getVoices:()=>[],addEventListener(){}},ResizeObserver:class{observe(){}},pdfjs:{GlobalWorkerOptions:{},getDocument(){calls.push('load');return task;}},
    stored:async()=>({name:'test.pdf',blob:{async arrayBuffer(){return new ArrayBuffer(1);}}}),savePdf:async()=>'',
    remove:async(store,id)=>{calls.push(['remove',store,id]);if(options.removeError)throw options.removeError;},
    chrome:{tabs:{async getCurrent(){return{id:7};}},storage:{onChanged:{addListener(fn){storageListeners.push(fn);}}},runtime:{onMessage:{addListener(){}},async sendMessage(message){calls.push(['command',message.command]);messages.push(structuredClone(message));switch(message.command){case'get-settings':return{settings:{...DEFAULT_SETTINGS}};case'voice-config':return{config:{...DEFAULT_SETTINGS,languages:LANGUAGES}};case'state':{if(options.nextState){const pending=options.nextState;options.nextState=undefined;return pending.promise;}return{player:structuredClone(state)};}case'stop':state={status:'idle'};return{ok:true};default:return{ok:true};}}}}
  };
  vm.runInNewContext(source+'\nglobalThis.inspect=()=>({doc,chunks,sourceId,deleted,parsing,errorSource});globalThis.refresh=renderPlayer;',context);
  return{$,calls,messages,context,doc,storageListeners,setPlayer(patch){state={...state,...patch};},async ready(){await tick();},delete:()=>$('delete-pdf').onclick()};
}
function assertCleared(r) {
  assert.equal(r.$('stage').hidden,true);assert.equal(r.$('empty').hidden,false);assert.equal(r.$('empty-title').textContent,'PDF удалён');
  assert.equal(r.$('text-layer').children.length,0);assert.equal(r.$('link-layer').children.length,0);assert.equal(r.$('canvas').width,0);assert.equal(r.$('canvas').height,0);
  assert.equal(r.$('spoken').textContent,'');assert.equal(r.$('spoken').title,'');assert.equal(r.$('counter').textContent,'');assert.equal(r.$('percent').textContent,'0%');
  assert.equal(r.$('pdf-player').hidden,true);assert.equal(r.$('pdf-toolbar').hidden,true);assert.equal(r.$('delete-pdf').hidden,true);
  assert.equal(r.context.inspect().doc,undefined);assert.equal(r.context.inspect().sourceId,null);assert.equal(r.context.inspect().chunks.length,0);
}

test('deleting a PDF uses its loading task and clears the canvas, text, links and player',async()=>{
  const r=reader();await r.ready();assert.equal(r.$('text-layer').children.length,1);assert.equal(r.$('spoken').textContent,'Русский текст');assert.equal(typeof r.doc.destroy,'undefined');
  await Promise.all([r.delete(),r.delete()]);assertCleared(r);assert.equal(r.$('error').hidden,true);
  assert.equal(r.calls.filter(item=>item==='destroy-loading-task').length,1);assert.deepEqual(r.calls.filter(Array.isArray).filter(item=>item[0]==='remove'),[['remove','pdfs','pdf-test']]);
  assert.ok(r.calls.findIndex(item=>Array.isArray(item)&&item[1]==='stop')<r.calls.findIndex(item=>Array.isArray(item)&&item[0]==='remove'));
});
test('deletion during extraction cannot put text back or show a cancellation error',async()=>{
  const extraction=deferred(),r=reader({extraction});await r.ready();assert.equal(r.context.inspect().parsing,true);
  await r.delete();extraction.resolve({items:[{str:'Late PDF text',transform:[1,0,0,12,20,700],width:100,height:12}]});await tick();
  assertCleared(r);assert.equal(r.$('error').hidden,true);assert.equal(r.$('parse-status').textContent,'');
});
test('deletion during document loading cancels the loading task and discards a late proxy',async()=>{
  const loading=deferred(),r=reader({loading});await r.ready();assert.equal(r.$('delete-pdf').disabled,false);
  await r.delete();loading.resolve(r.doc);await tick();assertCleared(r);assert.equal(r.$('error').hidden,true);
  assert.ok(r.calls.includes('destroy-loading-task'));
});
test('late player notifications cannot restore deleted PDF text or playback',async()=>{
  const options={},r=reader(options);await r.ready();const pending=deferred();options.nextState=pending;const lateRefresh=r.context.refresh();await r.delete();
  pending.resolve({player:{sourceId:'pdf-test',status:'playing',spokenText:'Late text',index:0,total:1}});await lateRefresh;
  r.storageListeners[0]({player:{newValue:{status:'playing'}}},'session');await tick();await r.$('play').onclick();
  assertCleared(r);assert.equal(r.calls.filter(item=>Array.isArray(item)&&['pdf-read','resume'].includes(item[1])).length,0);
});
test('a failed storage deletion keeps the document visible and allows retry',async()=>{
  const options={removeError:new Error('Storage unavailable')},r=reader(options);await r.ready();await r.delete();
  assert.equal(r.$('stage').hidden,false);assert.equal(r.context.inspect().doc,r.doc);assert.equal(r.$('delete-pdf').disabled,false);assert.match(r.$('error').textContent,/Не удалось удалить PDF:/);assert.match(r.context.inspect().errorSource,/Storage unavailable/);
  assert.equal(r.calls.includes('destroy-loading-task'),false);options.removeError=undefined;await r.delete();assertCleared(r);
});
test('worker cleanup failures never leave the removed document on screen or reject the click',async()=>{
  const r=reader({destroyError:new Error('Worker cleanup failed')});await r.ready();await r.delete();assertCleared(r);
  assert.match(r.$('error').textContent,/PDF удалён.*ресурсы/);assert.match(r.context.inspect().errorSource,/Worker cleanup failed/);
});
test('resuming playback removes its old error banner without losing the PDF text',async()=>{
  const r=reader();await r.ready();r.setPlayer({status:'error',error:'The play() request was interrupted by a call to pause().',setup:null});await r.context.refresh();
  assert.equal(r.$('error').hidden,false);assert.match(r.$('status').textContent,/Чтение прервано/);
  r.setPlayer({status:'playing',error:'',setup:null});await r.context.refresh();assert.equal(r.$('error').hidden,true);assert.equal(r.$('error').textContent,'');assert.equal(r.$('text-layer').children.length,1);assert.equal(r.$('spoken').textContent,'Русский текст');
});
test('clearing a recovered playback error does not hide an unrelated PDF error',async()=>{
  const r=reader();await r.ready();r.setPlayer({status:'error',error:'Playback failed',setup:null});await r.context.refresh();
  r.$('error').textContent='Не удалось показать страницу PDF';r.setPlayer({status:'paused',error:''});await r.context.refresh();
  assert.equal(r.$('error').hidden,false);assert.equal(r.$('error').textContent,'Не удалось показать страницу PDF');
});

test('PDF shows automatic translation preparation instead of a setup error and clears it when ready',async()=>{
 const r=reader();await r.ready();r.setPlayer({status:'translating',error:'',setup:null,preparation:{engine:'nllb',progress:42,label:'Загружаем перевод · NLLB-200 · 42% · 870 МБ'}});await r.context.refresh();assert.match(r.$('status').textContent,/NLLB-200.*42%/);assert.equal(r.$('error').hidden,true);assert.equal(r.$('play')['aria-label'],'Пауза');r.setPlayer({status:'playing',preparation:null});await r.context.refresh();assert.match(r.$('status').textContent,/Сейчас звучит/);assert.equal(r.$('text-layer').children.length,1);
});

test('PDF localization changes controls while preserving the original text layer and spoken language',async tst=>{
 tst.after(()=>setLocale('ru'));const r=reader({text:'Настройки'});await r.ready();
 r.storageListeners[0]({settings:{newValue:{...DEFAULT_SETTINGS,uiLanguage:'en'}}},'local');await tick();assert.equal(r.$('ui-language').value,'en');assert.equal(r.$('language').value,'ru-RU');assert.equal(r.$('text-layer').children[0].textContent,'Настройки');assert.equal(r.$('text-layer').children[0].title,'Read from here');assert.match(r.$('status').textContent,/Now playing/);assert.equal(r.$('spoken').textContent,'Русский текст');
 r.storageListeners[0]({settings:{newValue:{...DEFAULT_SETTINGS,uiLanguage:'uz'}}},'local');await tick();assert.equal(r.$('text-layer').children[0].textContent,'Настройки');assert.equal(r.$('text-layer').children[0].title,'Shu joydan o‘qish');assert.match(r.$('status').textContent,/Hozir o‘qilmoqda/);assert.equal(r.$('language').value,'ru-RU');
});

const pdfItem=(str,y=700)=>({str,transform:[1,0,0,12,20,y],width:150,height:12});
test('page navigation and line clicks keep global PDF reading order across empty pages',async()=>{
 const r=reader({pages:[[pdfItem('A'),pdfItem('B',680)],[],[pdfItem('C'),pdfItem('D',680)],[pdfItem('E')]]});await r.ready();
 r.$('page-number').value=2;await r.$('page-number').onchange();assert.equal(r.$('text-layer').children.length,0);
 r.$('page-number').value=3;await r.$('page-number').onchange();assert.deepEqual(r.$('text-layer').children.map(button=>button.textContent),['C','D']);
 await r.$('text-layer').children[1].onclick();const request=r.messages.findLast(message=>message.command==='pdf-read');
 assert.equal(request.sourceId,'pdf-test');assert.deepEqual(request.segments.map(({id,text,page})=>({id,text,page})),[{id:'pdf-3-1',text:'D',page:3},{id:'pdf-4-0',text:'E',page:4}]);
 r.setPlayer({currentId:'pdf-3-1',completedIds:['pdf-3-0'],status:'playing'});await r.context.refresh();assert.equal(r.$('text-layer').children[0].classList.values.has('read'),true);assert.equal(r.$('text-layer').children[1].classList.values.has('current'),true);
 r.setPlayer({status:'paused',completedIds:[]});await r.context.refresh();assert.equal(r.$('text-layer').children[0].classList.values.has('read'),true);assert.equal(r.$('text-layer').children[1].classList.values.has('current'),false);
});
test('PDF progress keeps read history through replay and skips repeated document scans for unchanged marks',async()=>{
 const r=reader({pages:[[pdfItem('A')],[pdfItem('B')],[pdfItem('C')],[pdfItem('D')]]});await r.ready();assert.equal(r.$('percent').textContent,'25%');
 let idReads=0;for(const chunk of r.context.inspect().chunks){const id=chunk.id;Object.defineProperty(chunk,'id',{get(){idReads++;return id;}});}
 for(const status of ['translating','synthesizing','playing','paused']){r.setPlayer({status});await r.context.refresh();assert.equal(r.$('percent').textContent,'25%');}assert.equal(idReads,0);
 r.setPlayer({status:'playing',completedIds:['pdf-3-0','foreign-id'],currentId:'pdf-1-0'});await r.context.refresh();assert.equal(r.$('percent').textContent,'50%');assert.equal(idReads,4);
 r.setPlayer({status:'paused',completedIds:[]});await r.context.refresh();assert.equal(r.$('percent').textContent,'50%');assert.equal(idReads,4);
 r.setPlayer({sourceId:'another-document',completedIds:['pdf-4-0']});await r.context.refresh();assert.equal(r.$('percent').textContent,'50%');
 await r.delete();assertCleared(r);
});
test('PDF progress invalidates its count when later pages finish parsing',async()=>{
 const later=deferred(),r=reader({pages:[[pdfItem('A')],[pdfItem('B'),pdfItem('C',680)]],extractions:{2:later}});await r.ready();assert.equal(r.context.inspect().parsing,true);
 await r.context.refresh();assert.equal(r.$('percent').textContent,'100%');later.resolve({items:[pdfItem('B'),pdfItem('C',680)]});await r.ready();
 assert.equal(r.context.inspect().parsing,false);assert.equal(r.$('percent').textContent,'33%');
});
