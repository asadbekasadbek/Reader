import {t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText} from '../extension/i18n.js';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import vm from'node:vm';
import{DEFAULT_SETTINGS,LANGUAGES,validateSettings}from'../extension/core.js';
const source=(await readFile(new URL('../extension/popup.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function popup(options={}){
 const elements=new Map(),calls=[],listeners=[],messages=[],permissionListeners=[];let settings={...DEFAULT_SETTINGS,...options.settings},granted=Boolean(options.granted),closed=false;
 class Element{value='';checked=false;disabled=true;hidden=false;textContent='';style={};parentElement={setAttribute(){}};add(){}replaceChildren(...items){this.children=items;}setAttribute(name,value){this[name]=value;}click(){}}
 const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 const player={status:'idle',index:0,total:0,completedCount:0,error:'',setup:null};
 const context={t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText,LANGUAGES,validateSettings,Option:class{constructor(text,value){this.textContent=text;this.value=value;}},document:{getElementById:$},window:{close(){closed=true;}},
  chrome:{permissions:{onAdded:{addListener(fn){permissionListeners.push(fn);}},onRemoved:{addListener(fn){permissionListeners.push(fn);}},async request(data){calls.push(['request',data]);const accepted=options.permissionPromise?await options.permissionPromise:options.accept!==false;if(accepted)granted=true;return accepted;},async remove(data){calls.push(['remove',data]);granted=false;return true;}},
   storage:{onChanged:{addListener(fn){listeners.push(fn);}}},tabs:{async create(){}},runtime:{onMessage:{addListener(fn){messages.push(fn);}},async openOptionsPage(){},async sendMessage(message){calls.push(['message',structuredClone(message)]);switch(message.command){case'state':return{settings:{...settings},player:{...player}};case'voice-config':if(options.voicePromise)await options.voicePromise;return{config:{...settings,floating:settings.floating&&granted,languages:LANGUAGES,installedVoices:[...(options.installedVoices||[])]}};case'ui-language':settings={...settings,uiLanguage:message.language};return{ok:true,settings};case'set-floating':if(options.saveError)return{error:options.saveError};settings={...settings,floating:message.enabled};return{ok:true,settings,config:{...settings,floating:settings.floating&&granted}};default:return{ok:true};}}}}};
 vm.runInNewContext(source,context);
 return{$,calls,settings:()=>settings,closed:()=>closed,ready:tick,change(enabled){$('floating').checked=enabled;return $('floating').onchange();},external(patch){settings={...settings,...patch};listeners.forEach(fn=>fn({settings:{newValue:settings}},'local'));},progress(patch){Object.assign(player,patch);listeners.forEach(fn=>fn({player:{newValue:{...player}}},'session'));},session(changes){listeners.forEach(fn=>fn(changes,'session'));},broadcast(){messages.forEach(fn=>fn({namespace:'reader',target:'popup',command:'config-updated'}));},access(value){granted=value;permissionListeners.forEach(fn=>fn());}};
}
test('popup shows the saved floating preference only when site access is available and never requests access on open',async()=>{
 const on=popup({settings:{floating:true},granted:true});await on.ready();assert.equal(on.$('floating').checked,true);assert.equal(on.$('floating-state').textContent,'включена');assert.equal(on.$('floating').disabled,false);assert.ok(!on.calls.some(call=>call[0]==='request'));
 const revoked=popup({settings:{floating:true},granted:false});await revoked.ready();assert.equal(revoked.$('floating').checked,false);assert.ok(!revoked.calls.some(call=>call[0]==='request'));
 on.external({floating:false});await on.ready();assert.equal(on.$('floating').checked,false);
});
test('popup switch requests access from its gesture, saves immediately and can turn the selection button off',async()=>{
 const p=popup({settings:{language:'fr-FR',rate:1.4}});await p.ready();p.calls.length=0;const before=p.settings();const changing=p.change(true);assert.equal(p.calls[0][0],'request');assert.equal(p.$('floating').disabled,true);await changing;
 assert.equal(p.$('floating').checked,true);assert.deepEqual(p.settings(),{...before,floating:true});assert.equal(p.closed(),false);assert.ok(p.calls.some(call=>call[0]==='message'&&call[1].command==='set-floating'&&call[1].enabled===true));
 p.calls.length=0;await p.change(false);assert.equal(p.$('floating').checked,false);assert.equal(p.$('floating-state').textContent,'выключена');assert.ok(p.calls.some(call=>call[0]==='remove'));assert.ok(!p.calls.some(call=>call[0]==='request'));assert.equal(p.settings().floating,false);
});
test('a denied access request leaves the switch off without saving an enabled preference',async()=>{
 const p=popup({accept:false});await p.ready();await p.change(true);assert.equal(p.settings().floating,false);assert.equal(p.$('floating').checked,false);assert.equal(p.$('floating').disabled,false);assert.match(p.$('error').textContent,/не предоставил доступ/);assert.ok(!p.calls.some(call=>call[0]==='message'&&call[1].command==='set-floating'));
});
test('a failed background save restores the actual preference and leaves the control usable',async()=>{
 const p=popup({saveError:'Не удалось сохранить настройку.'});await p.ready();await p.change(true);assert.equal(p.$('floating').checked,false);assert.equal(p.$('floating').disabled,false);assert.equal(p.$('error').textContent,errorText('Не удалось сохранить настройку.'));
});
test('pending access requests cannot be duplicated or overwritten by a settings refresh',async()=>{
 let approve;const permissionPromise=new Promise(resolve=>{approve=resolve;}),p=popup({permissionPromise});await p.ready();const pending=p.change(true);p.external({floating:false});await p.ready();assert.equal(p.$('floating').checked,true);assert.equal(p.$('floating').disabled,true);await p.$('floating').onchange();assert.equal(p.calls.filter(call=>call[0]==='request').length,1);approve(true);await pending;assert.equal(p.$('floating').checked,true);assert.equal(p.$('floating').disabled,false);
});

test('popup language selector persists the UI locale independently of the listening language and voice',async tst=>{
 tst.after(()=>setLocale('ru'));const p=popup({settings:{language:'ru-RU',engine:'neural',voice:'ru_RU-ruslan-medium',rate:1.3}});await p.ready();const before={...p.settings()};
 p.$('ui-language').value='en';await p.$('ui-language').onchange();assert.deepEqual(p.settings(),{...before,uiLanguage:'en'});assert.equal(p.$('language').value,'ru-RU');assert.equal(p.$('language').children[0].textContent,'Russian');assert.equal(p.$('floating-state').textContent,'off');
 p.$('ui-language').value='uz';await p.$('ui-language').onchange();assert.equal(p.$('floating-state').textContent,'o‘chirilgan');assert.equal(p.$('language').value,'ru-RU');assert.equal(p.$('language').children[0].textContent,'Ruscha');assert.equal(p.settings().voice,'ru_RU-ruslan-medium');
 const reopened=popup({settings:p.settings()});await reopened.ready();assert.equal(reopened.$('ui-language').value,'uz');assert.equal(reopened.$('language').value,'ru-RU');
});

test('playback progress updates reuse language options and voice data while retaining state checks and error recovery',async()=>{
 const p=popup();await p.ready();const choices=p.$('language').children;p.calls.length=0;
 p.progress({status:'playing',text:'Source text',spokenText:'Перевод',total:4,index:1,completedCount:1});await p.ready();
 assert.equal(p.$('language').children,choices);assert.equal(p.$('play-status').textContent,'Сейчас звучит');assert.equal(p.$('current-text').textContent,'Source text');assert.equal(p.$('spoken-text').textContent,'Перевод');assert.equal(p.$('progress').style.width,'25%');assert.equal(p.$('counter').textContent,'2 / 4');
 p.progress({status:'error',error:'Failed to fetch'});await p.ready();assert.equal(p.$('error').hidden,false);
 p.progress({status:'paused',error:''});await p.ready();assert.equal(p.$('error').hidden,true);assert.equal(p.$('toggle')['aria-label'],'Продолжить');
 assert.equal(p.calls.filter(call=>call[0]==='message'&&call[1].command==='state').length,3);assert.equal(p.calls.filter(call=>call[0]==='message'&&call[1].command==='voice-config').length,0);assert.equal(p.$('language').children,choices);
});
test('voice installs, model broadcasts and permission changes invalidate the popup cache',async()=>{
 const options={settings:{floating:true},granted:true,installedVoices:[]},p=popup(options);await p.ready();assert.equal(p.$('floating').checked,true);
 options.installedVoices.push('ru_RU-irina-medium');p.session({voiceInstall:{newValue:{status:'complete'}}});await p.ready();assert.equal(p.$('install-voice').textContent,'Настройки голоса →');
 options.installedVoices.length=0;p.broadcast();await p.ready();assert.equal(p.$('install-voice').textContent,'↓ Установить и настроить голос');
 p.access(false);await p.ready();assert.equal(p.$('floating').checked,false);assert.equal(p.settings().floating,true);
 p.access(true);await p.ready();assert.equal(p.$('floating').checked,true);
});
test('overlapping player updates cannot discard pending voice or locale changes',async tst=>{
 tst.after(()=>setLocale('ru'));const options={installedVoices:[]},p=popup(options);await p.ready();let release;options.voicePromise=new Promise(resolve=>{release=resolve;});
 options.installedVoices.push('ru_RU-irina-medium');p.external({uiLanguage:'uz'});await p.ready();p.progress({status:'playing',text:'Original',index:2,total:5,completedCount:2});await p.ready();release();await p.ready();
 assert.equal(p.$('ui-language').value,'uz');assert.equal(p.$('language').children[0].textContent,'Ruscha');assert.equal(p.$('install-voice').textContent,'Ovoz sozlamalari →');assert.equal(p.$('current-text').textContent,'Original');assert.equal(p.$('counter').textContent,'3 / 5');
});
