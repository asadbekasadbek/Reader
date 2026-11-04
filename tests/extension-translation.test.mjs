import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTranslator,LocalTranslation,SetupRequired} from '../extension/translation.js';
test('same-language speech uses original text without translation API',async()=>{assert.equal(await createTranslator('ru-RU','ru',()=>{},false,null),null);});
test('unavailable language pair is never silently read in the wrong language',async()=>{await assert.rejects(createTranslator('uz','ru',()=>{},false,{async availability(){return 'unavailable';}}),/не поддерживает/);});
test('a model download requires visible one-time setup, not a cloud API key',async()=>{let created=false;await assert.rejects(createTranslator('en','ru',()=>{},false,{async availability(){return 'downloadable';},create(){created=true;}}),error=>error instanceof SetupRequired&&error.source==='en'&&error.target==='ru');assert.equal(created,false);});
test('translated speech remains aligned with the original queue item',async()=>{
  const previous=globalThis.Translator;let count=0;globalThis.Translator={async availability(){return 'available';},async create(){return{async translate(text){count++;return text==='The first paragraph.'?'Первый абзац.':'Второй абзац.';},destroy(){}};}};
  try{const local=new LocalTranslation({sourceLanguage:'en',language:'ru-RU'});await local.initialize('The first paragraph.');const source={id:'english-p1',text:'The first paragraph.'};const spoken=await local.translate(source.text);assert.equal(spoken,'Первый абзац.');assert.equal(source.text,'The first paragraph.');assert.equal(source.id,'english-p1');await local.translate(source.text);assert.equal(count,1);local.destroy();}finally{globalThis.Translator=previous;}
});
test('automatic detection prefers the actual text over the page language',async()=>{
  const oldT=globalThis.Translator,oldD=globalThis.LanguageDetector;let pair;
  globalThis.LanguageDetector={async availability(){return'available';},async create(){return{async detect(){return[{detectedLanguage:'en',confidence:.98}];},destroy(){}};}};
  globalThis.Translator={async availability(options){pair=options;return'available';},async create(){return{translate:async()=>'',destroy(){}};}};
  try{const local=new LocalTranslation({sourceLanguage:'auto',language:'ru-RU'},'ru');await local.initialize('English content');assert.deepEqual(pair,{sourceLanguage:'en',targetLanguage:'ru'});local.destroy();}finally{globalThis.Translator=oldT;globalThis.LanguageDetector=oldD;}
});
