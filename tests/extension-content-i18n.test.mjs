import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import vm from'node:vm';
import{t,setLocale,getLocale,preparationText,errorText,uiLanguages}from'../extension/i18n.js';import{DEFAULT_SETTINGS,VOICE_CATALOG}from'../extension/core.js';
const source=await readFile(new URL('../extension/content.js',import.meta.url),'utf8'),tick=()=>new Promise(resolve=>setImmediate(resolve));
test('in-page player and selection button localize live without changing the source website or speech target',async tst=>{
 tst.after(()=>setLocale('ru'));const ids=new Map();let receive;
 class Element{children=[];style={};attributes={};_id='';textContent='';options=[];set id(value){this._id=value;ids.set(value,this);}get id(){return this._id;}append(...values){this.children.push(...values);this.options=this.children;}replaceChildren(...values){this.children=values;this.options=values;}attachShadow(){return new Element();}setAttribute(name,value){this.attributes[name]=value;}addEventListener(){}contains(){return false;}}
 class Option extends Element{constructor(text,value){super();this.textContent=text;this.value=value;}}
 const root=new Element();root.lang='en';const original=new Element();original.textContent='Настройки';root.append(original);
 const makeConfig=uiLanguage=>({...DEFAULT_SETTINGS,uiLanguage,languages:uiLanguages(uiLanguage),voiceCatalog:VOICE_CATALOG,installedVoices:['ru_RU-irina-medium']});
 const context={ReaderI18n:{t,setLocale,getLocale,preparationText,errorText},Option,Map,Set,WeakMap,crypto:{randomUUID:()=> 'test-key'},setTimeout,clearTimeout,innerWidth:1280,innerHeight:720,
  CSSStyleSheet:class{replaceSync(){}},document:{documentElement:root,createElement(){return new Element();},createElementNS(){return new Element();},addEventListener(){}},window:{getSelection(){return null;}},speechSynthesis:{getVoices(){return[];},addEventListener(){}},
  chrome:{runtime:{onMessage:{addListener(fn){receive=fn;}},async sendMessage(){return{config:makeConfig('en')};}}}};
 vm.runInNewContext(source,context);await tick();assert.equal(ids.get('selection').children[0].textContent,'▶ Read');assert.equal(ids.get('selection').attributes['aria-label'],'Reader: read the selected text');assert.equal(root.lang,'en');assert.equal(original.textContent,'Настройки');
 const send=message=>receive({namespace:'reader',...message},{},()=>{});send({command:'player-state',player:{status:'playing',text:'Настройки',spokenText:'Русский текст',currentId:'p1',completedIds:[]}});assert.equal(ids.get('reader-status').textContent,'Reading onward');
 send({command:'config',config:makeConfig('uz')});assert.equal(ids.get('selection').children[0].textContent,'▶ O‘qish');assert.equal(ids.get('reader-status').textContent,'O‘qish davom etmoqda');assert.equal(ids.get('reader-extension-ui').lang,'uz');assert.equal(root.lang,'en');assert.equal(original.textContent,'Настройки');
 send({command:'player-state',player:{status:'translating',text:'Настройки',completedIds:[],preparation:{engine:'nllb',progress:35,bytes:911962632}}});assert.match(ids.get('reader-install-status').textContent,/Tarjima yuklab olinmoqda.*35%/);
});
