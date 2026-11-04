import {test} from 'node:test';import assert from 'node:assert/strict';import{DEFAULT_SETTINGS}from'../extension/core.js';
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);}}),local={settings:{...DEFAULT_SETTINGS,apiKey:'old-key'}},session={},calls=[],registered=[];let offscreen=false,granted=false;
const area=values=>({async setAccessLevel(){},async get(key){return{[key]:structuredClone(values[key])};},async set(next){Object.assign(values,structuredClone(next));},async remove(key){delete values[key];}});
globalThis.chrome={storage:{local:area(local),session:area(session)},runtime:{id:'test',getURL:path=>`chrome-extension://test/${path}`,onInstalled:event(),onStartup:event(),onMessage:event(),async getContexts(){return offscreen?[{}]:[];},async openOptionsPage(){},async sendMessage(message){calls.push([message.target==='offscreen'?'engine':'runtime',structuredClone(message)]);return{ok:true};}},tabs:{async query(){return[{id:7,title:'English article',url:'https://example.com/'}];},async create(options){calls.push(['tab',options]);},async sendMessage(id,message){calls.push(['page',id,message]);if(message.mode==='inspect')return{selected:false};return{segments:[{id:'p1',text:'First paragraph.'}],languageHint:'en'};}},action:{async setBadgeText(){},async setTitle(value){calls.push(['action-title',value]);}},offscreen:{async createDocument(){offscreen=true;},async closeDocument(){offscreen=false;}},scripting:{async executeScript(options){calls.push(['inject',structuredClone(options)]);},async getRegisteredContentScripts(){return registered;},async registerContentScripts(scripts){registered.push(...scripts);},async unregisterContentScripts(){registered.length=0;}},permissions:{onRemoved:event(),async contains(){return granted;}},contextMenus:{onClicked:event(),async removeAll(){},create(value){calls.push(['menu',value]);}},commands:{onCommand:event()}};
await import('../extension/background.js');const ui={id:'test',url:'chrome-extension://test/popup.html'},content={id:'test',url:'https://example.com',tab:{id:7,title:'English article'}},audio={id:'test',url:'chrome-extension://test/offscreen.html'};
const send=(command,data={},sender=ui)=>new Promise(resolve=>chrome.runtime.onMessage.listeners[0]({namespace:'reader',target:'background',command,...data},sender,resolve));
test('cloud credentials are removed and page scripts cannot read settings',async()=>{await send('state');assert.equal(local.settings.apiKey,undefined);assert.match((await send('get-settings',{},content)).error,/Недоступная/);});
test('reading starts without a key and preserves source IDs for translated speech',async()=>{const result=await send('read',{segments:[{text:'English one.',id:'p1'},{text:'English two.',id:'p2'}],languageHint:'en'},content);assert.equal(result.ok,true);assert.equal(session.job.languageHint,'en');assert.equal(session.job.settings.language,'ru-RU');assert.equal(session.player.currentId,'p1');assert.equal(calls.find(call=>call[0]==='engine')[1].command,'start');});
test('current and completed original text stay separate from Russian speech',async()=>{await send('progress',{jobId:session.job.id,index:1,completedIndex:0,status:'playing',spokenText:'Второй английский абзац.'},audio);assert.equal(session.player.text,'English two.');assert.equal(session.player.spokenText,'Второй английский абзац.');assert.equal(session.player.currentId,'p2');assert.deepEqual(session.player.completedIds,['p1']);});
test('a stale audio job cannot overwrite the current highlight',async()=>{await send('progress',{jobId:'old',index:0,status:'playing'},audio);assert.equal(session.player.currentId,'p2');});
test('PDF queue preserves document identity and page through the shared player',async()=>{await send('pdf-read',{segments:[{text:'Original PDF line',id:'pdf-3-8',page:3}],sourceId:'local-pdf-id',title:'book.pdf',tabId:12});assert.equal(session.job.sourceId,'local-pdf-id');assert.equal(session.job.queue[0].page,3);assert.equal(session.player.tabId,12);});
test('another website cannot control the PDF session',async()=>{assert.match((await send('stop',{},content)).error,/этой вкладке/);});
test('a reclaimed audio document resumes from the saved fragment',async()=>{offscreen=false;calls.length=0;await send('resume');assert.equal(calls.find(call=>call[0]==='engine')[1].command,'start');});
test('stop closes audio and removes session text',async()=>{await send('stop');assert.equal(session.job,undefined);assert.equal(session.player.status,'idle');assert.equal(offscreen,false);});
test('the primary site button starts a picker when no text is selected',async()=>{calls.length=0;await send('page',{mode:'smart'});assert.ok(calls.some(call=>call[0]==='page'&&call[2].mode==='pick'));assert.equal(session.job,undefined);});
test('floating button only registers with optional access',async()=>{granted=true;await send('save-settings',{settings:{...DEFAULT_SETTINGS,floating:true}});assert.equal(registered.length,1);granted=false;await chrome.permissions.onRemoved.listeners[0]();assert.equal(registered.length,0);});

test('re-reading keeps previous green paragraphs and does not import history from another page',async()=>{
  const segments=[{id:'p1',text:'First paragraph.'},{id:'p2',text:'Second paragraph.'},{id:'p3',text:'Third paragraph.'}];
  await send('read',{segments,sourceId:'web-history-a'},content);
  await send('progress',{jobId:session.job.id,index:1,completedIndex:0,status:'playing'},audio);
  await send('progress',{jobId:session.job.id,index:2,completedIndex:1,status:'playing'},audio);
  await send('read',{segments,sourceId:'web-history-a'},content);
  assert.deepEqual(session.player.completedIds,['p1','p2']);
  await send('progress',{jobId:session.job.id,index:0,status:'playing'},audio);
  assert.equal(session.player.currentId,'p1');assert.deepEqual(session.player.completedIds,['p1','p2']);
  await send('read',{segments,sourceId:'web-history-b'},content);assert.deepEqual(session.player.completedIds,[]);
  await send('read',{segments,sourceId:'web-history-a'},content);assert.deepEqual(session.player.completedIds,['p1','p2']);
});

test('model changes invalidate popup voice data without touching playback and tolerate a closed popup',async()=>{
 const job=structuredClone(session.job),player=structuredClone(session.player);calls.length=0;
 assert.equal((await send('models-changed')).ok,true);
 assert.ok(calls.some(call=>call[0]==='runtime'&&call[1].namespace==='reader'&&call[1].target==='popup'&&call[1].command==='config-updated'));
 assert.deepEqual(session.job,job);assert.deepEqual(session.player,player);assert.ok(!calls.some(call=>call[0]==='engine'));
 const original=chrome.runtime.sendMessage;
 try{chrome.runtime.sendMessage=async message=>{if(message.target==='popup')throw new Error('No popup receiver');return original(message);};assert.equal((await send('models-changed')).ok,true);}
 finally{chrome.runtime.sendMessage=original;}
 assert.deepEqual(session.job,job);assert.deepEqual(session.player,player);
});
test('language and voice controls preserve the current position, history and explicit pause',async()=>{
  await send('progress',{jobId:session.job.id,index:1,status:'paused'},audio);
  const oldId=session.job.id;
  const result=await send('player-settings',{language:'en-US'},content);
  assert.equal(result.ok,true);assert.equal(local.settings.language,'en-US');assert.equal(session.job.index,1);assert.equal(session.job.startPaused,true);assert.notEqual(session.job.id,oldId);assert.deepEqual(session.player.completedIds,['p1','p2']);
  assert.equal(result.config.languages.find(item=>item.code==='ru-RU').name,'Русский');
  await send('player-settings',{voiceChoice:'system:voice-uri'},content);assert.equal(local.settings.systemVoice,'voice-uri');assert.equal(session.job.index,1);
});
test('another page cannot change the active reader voice',async()=>{
  const result=await send('player-settings',{language:'fr-FR'},{...content,tab:{id:99}});assert.match(result.error,/этой вкладке/);assert.equal(local.settings.language,'en-US');
});
test('installing from the voice menu leaves pause responsive and selects the downloaded model',async()=>{
  await send('player-settings',{language:'ru-RU'},content);
  calls.length=0;
  const install=await send('player-settings',{voiceChoice:'install:ru_RU-irina-medium'},content);
  assert.equal(install.installing,true);assert.ok(calls.some(call=>call[0]==='engine'&&call[1].command==='install-voice'));
  await send('pause',{},content);assert.ok(calls.some(call=>call[0]==='engine'&&call[1].command==='pause'));
  const installId=session.voiceInstall.id;
  await send('voice-progress',{installId,status:'downloading',progress:35},audio);assert.equal(session.voiceInstall.progress,35);
  await send('progress',{jobId:session.job.id,index:1,status:'paused'},audio);
  await send('voice-progress',{installId,status:'complete',progress:100},audio);
  assert.equal(local.settings.engine,'neural');assert.equal(local.settings.voice,'ru_RU-irina-medium');assert.equal(session.job.startPaused,true);assert.deepEqual(session.player.completedIds,['p1','p2']);
  offscreen=false;calls.length=0;await send('resume',{},content);assert.equal(calls.find(call=>call[0]==='engine'&&call[1].command==='start')[1].job.startPaused,false);
  await send('stop');assert.deepEqual(session.histories['web-history-a'].ids,['p1','p2']);
});

test('changing translation engines from settings preserves the paused position and completed marks',async()=>{
 const segments=[{id:'one',text:'First paragraph.'},{id:'two',text:'Second paragraph.'}];
 await send('read',{segments,sourceId:'web-engine-switch'},content);await send('progress',{jobId:session.job.id,index:1,completedIndex:0,status:'paused'},audio);
 const oldId=session.job.id;await send('save-settings',{settings:{...local.settings,translationEngine:'nllb'}});
 assert.notEqual(session.job.id,oldId);assert.equal(session.job.index,1);assert.equal(session.job.startPaused,true);assert.equal(session.job.sourceId,'web-engine-switch');assert.deepEqual(session.player.completedIds,['one']);assert.equal(session.job.settings.translationEngine,'nllb');
 await send('stop');
});
test('deleting an active translation model pauses reading and keeps its position for resume',async t=>{
 const {AI_PACKS}=await import('../extension/catalog.js'),pack=AI_PACKS.nllb,previous=globalThis.caches;
 const urls=new Set(['https://reader.invalid/installed/v1/nllb',...pack.files.map(file=>`https://huggingface.co/${pack.repo}/resolve/${pack.revision}/${file.path}`)]);
 globalThis.caches={async open(){return{async keys(){return[...urls].map(url=>({url}));},async delete(request){return urls.delete(typeof request==='string'?request:request.url);}};}};
 t.after(async()=>{await send('stop');if(previous)globalThis.caches=previous;else delete globalThis.caches;});
 await send('save-settings',{settings:{...local.settings,translationEngine:'nllb'}});
 await send('read',{segments:[{id:'one',text:'First paragraph.'},{id:'two',text:'Second paragraph.'}],sourceId:'web-delete-model'},content);
 await send('progress',{jobId:session.job.id,index:1,completedIndex:0,status:'paused'},audio);
 const blocked=await send('delete-model',{id:'nllb'},content);assert.match(blocked.error,/Недоступная/);assert.ok(urls.size>0);
 await send('delete-model',{id:'nllb'});assert.equal(urls.size,0);assert.equal(session.player.status,'paused');assert.equal(session.job.index,1);assert.equal(session.job.sourceId,'web-delete-model');assert.deepEqual(session.player.completedIds,['one']);assert.equal(session.job.settings.translationEngine,'auto');assert.equal(offscreen,false);
 calls.length=0;await send('resume');const resume=calls.find(call=>call[0]==='engine'&&call[1].command==='start');assert.equal(resume[1].job.index,1);assert.equal(resume[1].job.startPaused,false);
});

test('listening to a voice sample restores the original reading position on pause',async()=>{
 await send('read',{segments:[{id:'one',text:'First paragraph.'},{id:'two',text:'Second paragraph.'}],sourceId:'web-before-preview'},content);
 await send('progress',{jobId:session.job.id,index:1,completedIndex:0,status:'playing'},audio);
 await send('preview',{text:'Проверка нового голоса.'});assert.equal(session.job.preview,true);assert.equal(session.previewReturn.job.index,1);
 await send('progress',{jobId:session.job.id,index:0,completedIndex:0,status:'ended'},audio);
 assert.equal(session.job.sourceId,'web-before-preview');assert.equal(session.job.index,1);assert.equal(session.job.startPaused,true);assert.equal(session.player.status,'paused');assert.deepEqual(session.player.completedIds,['one']);assert.equal(session.previewReturn,undefined);assert.equal(offscreen,false);
 await send('stop');
});

test('automatic download progress preserves the source, position and read marks and clears when playback starts',async()=>{
 await send('read',{segments:[{id:'one',text:'First original.'},{id:'two',text:'Second original.'}],sourceId:'web-automatic-setup'},content);
 const id=session.job.id;await send('progress',{jobId:id,index:1,completedIndex:0,status:'playing'},audio);
 await send('progress',{jobId:id,index:1,status:'translating',preparation:{engine:'nllb',progress:38,bytes:1,label:'untrusted label'}},audio);
 assert.equal(session.player.preparation.progress,38);assert.match(session.player.preparation.label,/NLLB-200.*38%.*870 МБ/);assert.ok(session.player.preparation.bytes>900000000);assert.equal(session.player.index,1);assert.equal(session.player.currentId,'two');assert.equal(session.player.text,'Second original.');assert.deepEqual(session.player.completedIds,['one']);assert.equal(session.player.error,'');assert.equal(session.player.setup,null);
 await send('progress',{jobId:'stale',index:0,status:'translating',preparation:{engine:'chrome',progress:99}},audio);assert.equal(session.player.preparation.progress,38);
 await send('progress',{jobId:id,index:1,status:'playing',spokenText:'Перевод'},audio);assert.equal(session.player.preparation,null);assert.deepEqual(session.player.completedIds,['one']);await send('stop');assert.equal(session.player.preparation,null);
});

test('the floating switch requires optional access and cannot be changed by a website',async()=>{
 granted=false;await send('set-floating',{enabled:false});const before=structuredClone(local.settings);
 const denied=await send('set-floating',{enabled:true});assert.match(denied.error,/доступ к сайтам/);assert.deepEqual(local.settings,before);assert.equal(registered.length,0);
 assert.match((await send('set-floating',{enabled:true},content)).error,/Недоступная/);
 assert.match((await send('set-floating',{enabled:true},audio)).error,/только в окне/);
 assert.match((await send('set-floating',{enabled:'true'})).error,/Укажите/);
});
test('the floating switch activates open websites and keeps reading settings, position and pause intact',async t=>{
 const query=chrome.tabs.query;chrome.tabs.query=async()=>[{id:7,url:'https://example.com/'},{id:8,url:'http://example.org/'},{id:9,url:'chrome://extensions'},{id:10,url:'chrome-extension://test/reader.html'}];
 t.after(async()=>{chrome.tabs.query=query;await send('set-floating',{enabled:false});granted=false;await send('stop');});
 granted=true;await send('read',{segments:[{id:'one',text:'First'},{id:'two',text:'Second'}],sourceId:'web-floating-switch'},content);await send('progress',{jobId:session.job.id,index:1,completedIndex:0,status:'paused'},audio);
 const before=structuredClone(local.settings),id=session.job.id;calls.length=0;const enabled=await send('set-floating',{enabled:true});assert.equal(enabled.config.floating,true);assert.deepEqual(local.settings,{...before,floating:true});assert.equal(registered.length,1);
 assert.deepEqual(calls.filter(call=>call[0]==='inject').map(call=>call[1].target.tabId),[7,8]);assert.equal(session.job.id,id);assert.equal(session.job.index,1);assert.equal(session.player.status,'paused');assert.deepEqual(session.player.completedIds,['one']);assert.ok(!calls.some(call=>call[0]==='engine'));
 const disabled=await send('set-floating',{enabled:false});assert.equal(disabled.config.floating,false);assert.equal(registered.length,0);assert.ok(calls.some(call=>call[0]==='page'&&call[2].command==='config'&&call[2].config.floating===false));assert.equal(session.job.id,id);assert.equal(session.job.index,1);
 calls.length=0;await send('save-settings',{settings:{...local.settings,floating:true}});assert.equal(session.job.id,id);assert.ok(!calls.some(call=>call[0]==='engine'));
});

test('changing interface language updates browser labels and page players without restarting or changing speech',async t=>{
 t.after(async()=>{await send('ui-language',{language:'ru'});await send('stop');});
 await send('read',{segments:[{id:'one',text:'First original.'},{id:'two',text:'Second original.'}],sourceId:'web-locale'},content);await send('progress',{jobId:session.job.id,index:1,completedIndex:0,status:'paused'},audio);
 const before=structuredClone(local.settings),id=session.job.id;calls.length=0;
 const changed=await send('ui-language',{language:'en'});assert.equal(changed.settings.uiLanguage,'en');assert.deepEqual(local.settings,{...before,uiLanguage:'en'});assert.equal(session.job.id,id);assert.equal(session.job.index,1);assert.deepEqual(session.player.completedIds,['one']);assert.equal(session.player.status,'paused');assert.equal(session.player.text,'Second original.');
 assert.ok(calls.some(call=>call[0]==='menu'&&/Start from/.test(call[1].title)));assert.ok(calls.some(call=>call[0]==='engine'&&call[1].command==='locale'&&call[1].locale==='en'));assert.ok(!calls.some(call=>call[0]==='engine'&&['start','stop'].includes(call[1].command)));
 const config=(await send('voice-config')).config;assert.equal(config.languages.find(item=>item.code==='ru-RU').name,'Russian');assert.equal(config.voiceCatalog['ru_RU-irina-medium'].name,'Irina');
 const blocked=await send('ui-language',{language:'uz'},content);assert.ok(blocked.error);assert.equal(local.settings.uiLanguage,'en');
 offscreen=false;calls.length=0;await send('resume');const resumed=calls.find(call=>call[0]==='engine'&&call[1].command==='start');assert.equal(resumed[1].job.settings.uiLanguage,'en');assert.equal(resumed[1].job.settings.language,before.language);assert.equal(resumed[1].job.index,1);
 await send('ui-language',{language:'uz'});const uz=(await send('voice-config')).config;assert.equal(uz.uiLanguage,'uz');assert.equal(uz.languages.find(item=>item.code==='ru-RU').name,'Ruscha');assert.equal(session.job.id,id);
});
