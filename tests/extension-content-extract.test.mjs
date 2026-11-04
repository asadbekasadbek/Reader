import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import vm from'node:vm';
import{t,setLocale,getLocale,preparationText,errorText,uiLanguages}from'../extension/i18n.js';import{DEFAULT_SETTINGS,VOICE_CATALOG}from'../extension/core.js';
const source=await readFile(new URL('../extension/content.js',import.meta.url),'utf8');
function website(){
 let receive;const styleReads=[],rectReads=[];
 class Element{
  children=[];style={};options=[];textContent='';display='block';visibility='visible';opacity='1';
  append(...items){this.children.push(...items);this.options=this.children;}replaceChildren(...items){this.children=items;this.options=items;}attachShadow(){return new Element();}setAttribute(){}addEventListener(){}contains(){return false;}
  closest(selector){if(selector.startsWith('script,'))return this.skipped?this:null;return this;}
  getClientRects(){rectReads.push(this.name);return[{}];}
 }
 class Option extends Element{constructor(text,value){super();this.textContent=text;this.value=value;}}
 const parent=(name,options={})=>Object.assign(new Element(),{name},options),first=parent('first'),hidden=parent('hidden',{display:'none'}),last=parent('last'),footer=parent('footer',{skipped:true}),article=new Element();
 const node=(parentElement,textContent)=>({parentElement,textContent}),nodes=[node(first,'First '),node(first,'paragraph.'),node(first,'  '),node(hidden,'Hidden '),node(hidden,'paragraph.'),node(footer,'Skip this navigation.'),node(last,'Next paragraph.')];
 const root=new Element();root.lang='en';
 const context={ReaderI18n:{t,setLocale,getLocale,preparationText,errorText},Option,Map,Set,WeakMap,crypto:{randomUUID:()=> 'extract-test'},setTimeout,clearTimeout,innerWidth:1280,innerHeight:720,
  CSSStyleSheet:class{replaceSync(){}},NodeFilter:{SHOW_TEXT:4,FILTER_ACCEPT:1,FILTER_REJECT:2},getComputedStyle(element){styleReads.push(element.name);return element;},
  document:{documentElement:root,body:article,createElement(){return new Element();},createElementNS(){return new Element();},addEventListener(){},querySelector(){return article;},querySelectorAll(){return[];},createTreeWalker(_root,_type,filter){let index=0;return{nextNode(){while(index<nodes.length){const candidate=nodes[index++];if(filter.acceptNode(candidate)===1)return candidate;}return null;}};}},
  window:{getSelection(){return null;}},speechSynthesis:{getVoices(){return[];},addEventListener(){}},
  chrome:{runtime:{onMessage:{addListener(fn){receive=fn;}},async sendMessage(){return{config:{...DEFAULT_SETTINGS,languages:uiLanguages(),voiceCatalog:VOICE_CATALOG,installedVoices:[]}};}}}};
 vm.runInNewContext(source,context);
 return{first,hidden,last,styleReads,rectReads,extract(){let result;receive({namespace:'reader',command:'extract',mode:'page'},{},value=>{result=structuredClone(value);});return result;}};
}
test('web text extraction retains paragraph order, source IDs and visibility while sharing layout checks',()=>{
 const page=website(),result=page.extract();assert.equal(result.error,undefined);assert.deepEqual(result.segments.map(item=>item.text),['First paragraph.','Next paragraph.']);assert.equal(result.languageHint,'en');
 assert.deepEqual(page.styleReads,['first','hidden','last']);assert.deepEqual(page.rectReads,['first','last']);assert.deepEqual(result.segments.map(item=>item.id),['reader-1','reader-2']);
});
test('visibility reuse ends after each extraction so page changes are read immediately',()=>{
 const page=website(),before=page.extract();page.hidden.display='block';const visible=page.extract();assert.deepEqual(visible.segments.map(item=>item.text),['First paragraph.','Hidden paragraph.','Next paragraph.']);
 assert.equal(visible.segments[0].id,before.segments[0].id);assert.equal(visible.segments[2].id,before.segments[1].id);assert.equal(visible.sourceId,before.sourceId);
 page.first.visibility='hidden';page.last.opacity='0';assert.deepEqual(page.extract().segments.map(item=>item.text),['Hidden paragraph.']);
});
