import{readFile,writeFile}from'node:fs/promises';import{join}from'node:path';import{build}from'esbuild';
export async function buildI18n(root){
 const locales=['ru','en','uz'],data=Object.fromEntries(await Promise.all(locales.map(async locale=>[locale,JSON.parse(await readFile(join(root,'extension/_locales',locale,'messages.json'),'utf8'))])));
 const keys=Object.keys(data.ru).sort(),messages={},aliases={};
 for(const locale of locales)if(JSON.stringify(Object.keys(data[locale]).sort())!==JSON.stringify(keys))throw new Error('Missing translation keys: '+locale);
 for(const key of keys){const source=data.ru[key].message;aliases[key]=source;const placeholders=value=>JSON.stringify([...value.matchAll(/\{(\w+)\}/g)].map(x=>x[1]).sort());messages[source]={};for(const locale of locales){const text=data[locale][key].message;if(!text||placeholders(text)!==placeholders(source))throw new Error('Invalid translation: '+locale+'/'+key);messages[source][locale]=text;}}
 await writeFile(join(root,'extension/i18n-data.js'),'// Generated from _locales/*/messages.json by scripts/build-i18n.mjs.\nexport const MESSAGES = '+JSON.stringify(messages,null,2)+';\nexport const MESSAGE_KEYS = '+JSON.stringify(aliases,null,2)+';\n');
 await build({stdin:{contents:"import {t,setLocale,getLocale,preparationText,errorText} from './extension/i18n.js';globalThis.ReaderI18n??={t,setLocale,getLocale,preparationText,errorText};",resolveDir:root},bundle:true,format:'iife',platform:'browser',minify:true,charset:'utf8',outfile:join(root,'extension/i18n-content.js')});
}
