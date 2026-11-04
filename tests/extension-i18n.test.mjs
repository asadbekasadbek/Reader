import{test}from'node:test';import assert from'node:assert/strict';import{readFile,readdir}from'node:fs/promises';import ts from'typescript';import vm from'node:vm';
import{MESSAGES,MESSAGE_KEYS}from'../extension/i18n-data.js';
import{t,setLocale,getLocale,normalizeLocale,detectLocale,languageName,voiceName,uiLanguages,preparationText,localizePage,errorText}from'../extension/i18n.js';
import{validateSettings}from'../extension/core.js';
import{LANGUAGE_CATALOG}from'../extension/catalog.js';
const extension=new URL('../extension/',import.meta.url),placeholders=text=>[...text.matchAll(/\{(\w+)\}/g)].map(x=>x[1]).sort();
test('all three locale catalogues are complete and preserve interpolation placeholders',async()=>{
 const data=Object.fromEntries(await Promise.all(['ru','en','uz'].map(async locale=>[locale,JSON.parse(await readFile(new URL('_locales/'+locale+'/messages.json',extension),'utf8'))])));
 assert.ok(Object.keys(data.ru).length>330);
 for(const locale of ['en','uz']){assert.deepEqual(Object.keys(data[locale]).sort(),Object.keys(data.ru).sort());for(const key of Object.keys(data.ru)){assert.ok(data[locale][key].message.trim(),locale+': '+key);assert.deepEqual(placeholders(data[locale][key].message),placeholders(data.ru[key].message),key);assert.ok(!/[А-Яа-яЁё]/u.test(data[locale][key].message),locale+': '+key);}}
 const manifest=JSON.parse(await readFile(new URL('manifest.json',extension),'utf8'));assert.equal(manifest.default_locale,'en');for(const value of [manifest.description,manifest.action.default_title,manifest.commands['read-selection'].description]){const key=/^__MSG_(.+)__$/.exec(value)?.[1];assert.ok(key&&data.en[key]);}for(const locale of ['en','ru','uz'])assert.ok(data[locale].extensionDescription.message.length<=132);
});
test('every UI string referenced by JavaScript and HTML has a translation',async()=>{
 for(const file of await readdir(extension)){
  if(file.endsWith('.js')&&!['catalog.js','voice-text.js','i18n.js','i18n-data.js','i18n-content.js'].includes(file)){
   const text=await readFile(new URL(file,extension),'utf8'),ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
   function visit(node){
    if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='examples')return;
    if(ts.isCallExpression(node)&&node.expression.getText(ast)==='t'&&ts.isStringLiteral(node.arguments[0]))assert.ok(Object.hasOwn(MESSAGES,node.arguments[0].text)||Object.hasOwn(MESSAGE_KEYS,node.arguments[0].text),file+': missing '+node.arguments[0].text);
    if(ts.isStringLiteral(node)&&/[А-Яа-яЁё]/u.test(node.text))assert.ok(ts.isCallExpression(node.parent)&&node.parent.expression.getText(ast)==='t'&&node.parent.arguments[0]===node,file+': untranslated '+node.text);
    ts.forEachChild(node,visit);
   }visit(ast);
  }
  if(file.endsWith('.html')){const text=await readFile(new URL(file,extension),'utf8');
   const unmarked=text.replace(/<span\b[^>]*\bdata-i18n="[^"]+"[^>]*>[\s\S]*?<\/span>/g,'').replace(/<(title|option)\b[^>]*\bdata-i18n="[^"]+"[^>]*>[\s\S]*?<\/\1>/g,'').replace(/<select\b[^>]*id="ui-language"[^>]*>[\s\S]*?<\/select>/g,'').replace(/<[^>]+>/g,'');assert.ok(!/[А-Яа-яЁё]/u.test(unmarked),file+': unmarked static text');
   for(const[tag]of text.matchAll(/<[^>]+>/g))for(const[,attr]of tag.matchAll(/(aria-label|title|placeholder)="[^"]*[А-Яа-яЁё][^"]*"/g))assert.ok(tag.includes('data-i18n-'+attr+'='),file+': untranslated '+attr);
for(const[,key]of text.matchAll(/data-i18n(?:-aria-label|-placeholder|-title)?="([^"]+)"/g)){const decoded=key.replaceAll('&quot;','"').replaceAll('&#x27;',"'").replaceAll('&amp;','&');assert.ok(Object.hasOwn(MESSAGES,decoded),file+': '+decoded);}}
 }
});
test('interface locale is independent of reading language, voice, rate and model preferences',()=>{
 const before=validateSettings({language:'ru-RU',sourceLanguage:'en-US',voice:'ru_RU-ruslan-medium',engine:'neural',rate:1.4,translationEngine:'nllb',floating:true});
 for(const locale of ['en','ru','uz'])assert.deepEqual(validateSettings({...before,uiLanguage:locale}),{...before,uiLanguage:locale});assert.equal(normalizeLocale('uz-UZ'),'uz');assert.equal(normalizeLocale('unknown'),'ru');
});
test('localized language lists retain all 202 IDs with distinct names and translate voice descriptors',()=>{
 for(const locale of ['en','ru','uz']){const list=uiLanguages(locale);assert.equal(list.length,202);assert.equal(new Set(list.map(item=>item.name)).size,202);assert.equal(list.find(item=>item.code==='uz').code,'uz');}
 assert.equal(languageName('ru-RU','en'),'Russian');assert.equal(languageName('ru-RU','uz'),'Ruscha');assert.equal(voiceName('ru_RU-irina-medium','en'),'Irina');assert.equal(voiceName('mms-rus','uz'),'MMS · Ruscha');
});
test('download and error messages can be re-localized after the interface language changes',()=>{
 for(const locale of ['en','ru','uz']){const progress=preparationText({engine:'nllb',progress:42,bytes:911962632},locale);assert.match(progress,/NLLB-200.*42%.*870/);assert.ok(!/\{\w+\}/.test(progress));}
 const english=t('Готовим текст {p0}/{p1}',{p0:2,p1:5},'en');assert.equal(t(english,{},'uz'),'Matn tayyorlanmoqda 2/5');
 assert.equal(errorText('Failed to fetch','uz'),'Internetga ulanishni tekshirib, qayta urinib ko‘ring.');assert.equal(errorText('Unknown native exception','en'),'This action could not be completed. Try again.');
 assert.match(errorText('Не удалось удалить PDF: Storage unavailable','en'),/^The PDF could not be deleted:/);
});
test('DOM localization only changes marked UI nodes and leaves document text and control values untouched',tst=>{
 tst.after(()=>setLocale('ru'));const ui={textContent:'Настройки',getAttribute:()=> 'Настройки'},original={textContent:'Настройки'},control={value:'ru-RU'},attribute={value:'Язык озвучки',getAttribute:()=> 'Язык озвучки',setAttribute(_,value){this.value=value;}};
 const doc={documentElement:{lang:'ru'},querySelectorAll(selector){return selector==='[data-i18n]'?[ui]:selector==='[data-i18n-aria-label]'?[attribute]:[];},getElementById(){return null;}};
 setLocale('uz');localizePage(doc);assert.equal(ui.textContent,'Sozlamalar');assert.equal(attribute.value,'Tinglash tili');assert.equal(doc.documentElement.lang,'uz');assert.equal(original.textContent,'Настройки');assert.equal(control.value,'ru-RU');
});
test('the classic in-page localization bundle is available before the content script and respects saved locale',async()=>{
 const runtime=await readFile(new URL('i18n-content.js',extension),'utf8'),context={Intl,Map,Set,Object,String,Number,Math};vm.runInNewContext(runtime,context);context.ReaderI18n.setLocale('uz');assert.equal(context.ReaderI18n.t('Голос'),'Ovoz');
 const background=await readFile(new URL('background.js',extension),'utf8');assert.match(background,/files:\s*\['i18n-content\.js','content\.js'\]/);assert.match(background,/js:\s*\['i18n-content\.js','content\.js'\]/);
 const content=await readFile(new URL('content.js',extension),'utf8');assert.ok(!/document\.documentElement\.lang\s*=/.test(content),'never change the source website language');
});

test('new installations recognize English, Russian and Uzbek browser locales',()=>{const previous=globalThis.chrome;try{for(const[raw,wanted]of[['en-US','en'],['ru-RU','ru'],['uz-UZ','uz'],['fr-FR','en']]){globalThis.chrome={i18n:{getUILanguage:()=>raw}};assert.equal(detectLocale(),wanted);}}finally{if(previous)globalThis.chrome=previous;else delete globalThis.chrome;}});

test('cached catalogue labels keep fresh editable lists and preserve all language and voice mappings',()=>{
 for(const locale of ['en','ru','uz']){
  const expected=LANGUAGE_CATALOG.map(item=>({...item,name:languageName(item,locale),models:item.models.map(([id])=>[id,voiceName(id,locale)])}));
  const first=uiLanguages(locale);assert.deepEqual(first,expected);first[0].name='Changed';first[0].models[0][1]='Changed voice';first.pop();
  assert.deepEqual(uiLanguages(locale),expected);assert.deepEqual(uiLanguages(locale+'-XX'),expected);
 }
});
test('UTF-8 classic runtime preserves every message and interpolation in all interface locales',async()=>{
 const runtime=await readFile(new URL('i18n-content.js',extension),'utf8'),context={Intl,Map,Set,Object,String,Number,Math};vm.runInNewContext(runtime,context);
 const params={p0:2,p1:8,p2:' · 870 MB',count:202,engine:'NLLB-200',progress:45,size:870};
 for(const locale of ['en','ru','uz']){
  context.ReaderI18n.setLocale(locale);
  for(const key of [...Object.keys(MESSAGES),...Object.keys(MESSAGE_KEYS)])assert.equal(context.ReaderI18n.t(key,params),t(key,params,locale));
  for(const error of ['Failed to fetch','QuotaExceededError','Не удалось удалить PDF: Storage unavailable'])assert.equal(context.ReaderI18n.errorText(error),errorText(error,locale));
 }
});
