import {t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText} from '../extension/i18n.js';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import vm from'node:vm';
import{findLanguage,LANGUAGES,baseLanguage}from'../extension/core.js';import{AI_PACKS}from'../extension/catalog.js';import{translationChunks,detectSource}from'../extension/translation.js';
const source=(await readFile(new URL('../extension/translation.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace(/export /g,'')+'\nglobalThis.api={LocalTranslation,translationPlan,createTranslator,installTranslation};';
function translatorTest({installed=true,chrome}={}){const calls=[],context={t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText,AbortController,baseLanguage,findLanguage,LANGUAGES,AI_PACKS,Map,Error,Array,Boolean,hasPack:async()=>installed,Translator:chrome,aiRequest:async(command,data)=>{calls.push({command,...data});return{text:'Солнце светит.'};}};vm.runInNewContext(source,context);return{calls,...context.api};}
test('an installed NLLB model translates when Chrome does not support the language pair',async()=>{const t=translatorTest(),local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU'});await local.initialize('The sun is shining.');assert.equal(local.provider,'nllb');assert.equal(await local.translate('The sun is shining.'),'Солнце светит.');assert.equal(t.calls[0].source,'eng_Latn');assert.equal(t.calls[0].target,'rus_Cyrl');await local.translate('The sun is shining.');assert.equal(t.calls.length,1);});
test('automatic translation recovers from a Chrome translation failure using installed NLLB',async()=>{let destroyed=false;const t=translatorTest({chrome:{async availability(){return'available';},async create(){return{async translate(){throw new Error('Chrome failure');},destroy(){destroyed=true;}};}}});const local=new t.LocalTranslation({sourceLanguage:'en',language:'ru-RU',translationEngine:'auto'});await local.initialize('The sun is shining.');assert.equal(await local.translate('The sun is shining.'),'Солнце светит.');assert.equal(local.provider,'nllb');assert.equal(destroyed,true);});
test('explicit Chrome translation never silently changes engines or returns untranslated text',async()=>{const t=translatorTest({chrome:{async availability(){return'available';},async create(){return{async translate(){throw new Error('Chrome failure');},destroy(){}};}}});const local=new t.LocalTranslation({sourceLanguage:'en',language:'ru-RU',translationEngine:'chrome'});await local.initialize('The sun is shining.');await assert.rejects(local.translate('The sun is shining.'),/Перевод Chrome прерван/);assert.equal(t.calls.length,0);});
test('a missing NLLB package gives setup instructions without starting a network download',async()=>{const t=translatorTest({installed:false}),local=new t.LocalTranslation({sourceLanguage:'en',language:'ru-RU',translationEngine:'nllb'});await assert.rejects(local.initialize('The sun is shining.'),error=>error.name==='SetupRequired'&&/Установите NLLB-200/.test(error.message));assert.equal(t.calls.length,0);});
test('NLLB text splitting preserves all source characters and Unicode boundaries',()=>{const text=('你好 🌻. This is a long sentence without lost text. ').repeat(100),chunks=translationChunks(text);assert.equal(chunks.join(''),text);assert.ok(chunks.every(item=>Array.from(item).length<=220&&!/[\uD800-\uDBFF]$/.test(item)));});
test('local language detection works without a Chrome language model',async()=>{const previous=globalThis.LanguageDetector;delete globalThis.LanguageDetector;try{assert.equal(await detectSource('Это длинный текст на русском языке. Мы читаем книгу и выбираем удобный голос для чтения.','en'),'ru-RU');}finally{if(previous)globalThis.LanguageDetector=previous;}});
test('a failed Chrome detector falls back to local language detection',async()=>{const previous=globalThis.LanguageDetector;let destroyed=false;globalThis.LanguageDetector={async availability(){return'available';},async create(){return{async detect(){throw new Error('unavailable');},destroy(){destroyed=true;}};}};try{assert.equal(await detectSource('Это длинный текст на русском языке. Мы читаем книгу и выбираем удобный голос для чтения.','en'),'ru-RU');assert.equal(destroyed,true);}finally{if(previous)globalThis.LanguageDetector=previous;else delete globalThis.LanguageDetector;}});
test('different Chinese scripts require NLLB when Chrome does not support the pair',async()=>{const t=translatorTest({chrome:{async availability(){return'unavailable';}}});const plan=await t.translationPlan('zh-CN','zh-TW');assert.equal(plan.engine,'nllb');assert.equal(plan.installed,true);const local=new t.LocalTranslation({sourceLanguage:'zh-CN',language:'zh-TW'});await local.initialize('原文');await local.translate('原文');assert.equal(t.calls[0].source,'zho_Hans');assert.equal(t.calls[0].target,'zho_Hant');});

test('the Uzbek voice converts Latin letters for speech without changing the displayed text',async()=>{const{uzbekCyrillic,speechChunks}=await import('../extension/voice-text.js');const original='O‘zbekiston — yangi yo‘l, G‘ijduvon, ma’no.';assert.equal(uzbekCyrillic(original),'ўзбекистон — янги йўл, ғиждувон, маъно.');assert.equal(original,'O‘zbekiston — yangi yo‘l, G‘ijduvon, ma’no.');const text=('Это текст для долгого чтения 🌻. ').repeat(100),parts=speechChunks(text);assert.equal(parts.join(''),text);assert.ok(parts.every(part=>Array.from(part).length<=160&&!/[\uD800-\uDBFF]$/.test(part)));});

test('unsupported Chrome languages are never probed and automatic reading uses installed NLLB',async()=>{
 let probes=0;const t=translatorTest({chrome:{async availability(){probes++;throw new Error('The requested language options are not supported.');}}});
 const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'uz',translationEngine:'auto'});await local.initialize('The sun is shining.');
 assert.equal(local.provider,'nllb');await local.translate('The sun is shining.');assert.equal(t.calls[0].target,'uzn_Latn');assert.equal(probes,0);
 const plan=await t.translationPlan('uz','ru-RU','chrome');assert.equal(plan.supported,false);assert.equal(probes,0);
 await assert.rejects(t.createTranslator('uz','ru-RU'),error=>error.name==='SetupRequired'&&/NLLB-200/.test(error.message)&&!error.message.includes('requested language'));assert.equal(probes,0);
});
test('explicit NLLB never checks the Chrome API, even for Chrome-supported languages',async()=>{
 let probes=0;const t=translatorTest({chrome:{async availability(){probes++;return'available';}}});const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU',translationEngine:'nllb'});await local.initialize('English text');assert.equal(local.provider,'nllb');assert.equal(probes,0);
});
test('automatic reading recovers when Chrome rejects translator creation after advertising availability',async()=>{
 const t=translatorTest({chrome:{async availability(){return'available';},async create(){throw Object.assign(new Error('The requested language options are not supported.'),{name:'NotSupportedError'});}}});
 const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU'});await local.initialize('English text');assert.equal(local.provider,'nllb');assert.equal(await local.translate('English text'),'Солнце светит.');assert.equal(t.calls.length,1);
});
test('automatic reading recovers if Chrome availability changes during initialization',async()=>{
 let probes=0;const t=translatorTest({chrome:{async availability(){if(++probes===1)return'available';throw new Error('The requested language options are not supported.');},async create(){assert.fail('do not create an unsupported pair');}}});
 const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU'});await local.initialize('English text');assert.equal(local.provider,'nllb');assert.equal(probes,2);
});
test('a creation failure without NLLB produces actionable setup details instead of the raw Chrome exception',async()=>{
 const t=translatorTest({installed:false,chrome:{async availability(){return'available';},async create(){throw new Error('The requested language options are not supported.');}}});const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU'});
 await assert.rejects(local.initialize('English text'),error=>error.name==='SetupRequired'&&error.source==='en-US'&&error.target==='ru-RU'&&/NLLB-200/.test(error.message)&&!error.message.includes('requested language'));assert.equal(t.calls.length,0);
});
test('explicit Chrome keeps the selected engine and gives setup guidance on creation failure',async()=>{
 const t=translatorTest({chrome:{async availability(){return'available';},async create(){throw new Error('The requested language options are not supported.');}}});const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU',translationEngine:'chrome'});
 await assert.rejects(local.initialize('English text'),error=>error.name==='SetupRequired'&&/NLLB-200/.test(error.message));assert.equal(t.calls.length,0);
});
test('cancelled Chrome initialization never starts another translation engine',async()=>{
 const error=Object.assign(new Error('cancelled'),{name:'AbortError'}),t=translatorTest({chrome:{async availability(){return'available';},async create(){throw error;}}});const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU'});
 await assert.rejects(local.initialize('English text'),value=>value===error);assert.equal(t.calls.length,0);
});
test('Chrome receives documented Norwegian and traditional Chinese language tags',async()=>{
 const seen=[],t=translatorTest({chrome:{async availability(options){seen.push(options);return'available';},async create(options){seen.push(options);return{destroy(){}};}}});
 await t.createTranslator('nb','ru-RU');assert.equal(seen.at(-1).sourceLanguage,'no');assert.equal(seen.at(-1).targetLanguage,'ru');
 await t.createTranslator('en-US','zh-TW');assert.equal(seen.at(-1).targetLanguage,'zh-Hant');
});
test('Chrome translation installation succeeds independently of the optional language detector',async()=>{
 let released=false;const previous=globalThis.Translator,detector=globalThis.LanguageDetector;
 globalThis.Translator={async availability(){return'available';},async create(){return{destroy(){released=true;}};}};globalThis.LanguageDetector={async availability(){assert.fail('translation installation must not initialize the detector');}};
 try{const{installTranslation}=await import('../extension/translation.js');await installTranslation('en-US','ru-RU',()=>{},'chrome');assert.equal(released,true);}finally{globalThis.Translator=previous;globalThis.LanguageDetector=detector;}
});

test('unsupported languages without NLLB keep their source and target in the installation hint',async()=>{
 const t=translatorTest({installed:false,chrome:{async availability(){assert.fail('do not probe unsupported languages');}}});const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'uz'});
 await assert.rejects(local.initialize('English text'),error=>error.name==='SetupRequired'&&error.source==='en-US'&&error.target==='uz'&&/Установите NLLB-200/.test(error.message));assert.equal(t.calls.length,0);
});
test('an indeterminate Chrome availability result never starts translator creation',async()=>{
 const t=translatorTest({chrome:{async availability(){return null;},async create(){assert.fail('unknown availability is not supported');}}});const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU'});await local.initialize('English text');assert.equal(local.provider,'nllb');
});
test('a broken Chrome cleanup cannot prevent automatic fallback to installed NLLB',async()=>{
 const t=translatorTest({chrome:{async availability(){return'available';},async create(){return{async translate(){throw new Error('unsupported language');},destroy(){throw new Error('session already destroyed');}};}}});const local=new t.LocalTranslation({sourceLanguage:'en-US',language:'ru-RU'});await local.initialize('English text');assert.equal(await local.translate('English text'),'Солнце светит.');assert.equal(local.provider,'nllb');local.destroy();
});
