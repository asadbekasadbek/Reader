import { MESSAGES, MESSAGE_KEYS } from './i18n-data.js';
import { LANGUAGE_CATALOG, VOICE_CATALOG } from './catalog.js';
export const UI_LANGUAGES=[['en','English'],['ru','Русский'],['uz','O‘zbekcha']];
let locale='ru';
export function normalizeLocale(value,fallback='ru'){const code=String(value||'').replaceAll('_','-').split('-')[0].toLowerCase();return UI_LANGUAGES.some(([id])=>id===code)?code:fallback;}
export function detectLocale(){return normalizeLocale(globalThis.chrome?.i18n?.getUILanguage?.()||globalThis.navigator?.language,'en');}
export function getLocale(){return locale;}
export function setLocale(value){locale=normalizeLocale(value);return locale;}
const reverse=new Map(),patterns=[],prefixes=[];
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
for(const [key,translations]of Object.entries(MESSAGES)){
 for(const text of new Set(Object.values(translations))){
  if(!reverse.has(text))reverse.set(text,key);
  const names=[...text.matchAll(/\{(\w+)\}/g)].map(match=>match[1]);
  if(names.length){const parts=text.split(/\{\w+\}/);patterns.push({key,names,regex:new RegExp('^'+parts.map(escape).join('([\\s\\S]*?)')+'$')});}
  else if(key.endsWith(' ')&&key.trim().length>2&&text)prefixes.push({key,text});
 }
}
prefixes.sort((a,b)=>b.text.length-a.text.length);
function format(template,params){return template.replace(/\{(\w+)\}/g,(match,key)=>Object.hasOwn(params,key)?String(params[key]):match);}
export function t(message,params={},language=locale){
 const text=String(message??''),target=normalizeLocale(language),key=Object.hasOwn(MESSAGE_KEYS,text)?MESSAGE_KEYS[text]:Object.hasOwn(MESSAGES,text)?text:reverse.get(text);
 if(key)return format(MESSAGES[key][target],params);
 for(const pattern of patterns){const match=pattern.regex.exec(text);if(match){const values=Object.fromEntries(pattern.names.map((name,index)=>[name,match[index+1]]));return format(MESSAGES[pattern.key][target],values);}}
 for(const prefix of prefixes)if(text.startsWith(prefix.text))return MESSAGES[prefix.key][target]+t(text.slice(prefix.text.length),{},target);
 return text;
}
export function errorText(error,language=locale){
 const text=String(error?.message??error??'');if(!text)return'';
 if(Object.hasOwn(MESSAGE_KEYS,text)||Object.hasOwn(MESSAGES,text)||reverse.has(text)||patterns.some(pattern=>pattern.regex.test(text)))return t(text,{},language);
 for(const prefix of prefixes)if(text.startsWith(prefix.text))return t(prefix.key,{},language)+errorText(text.slice(prefix.text.length),language);
 const key=/fetch|network|offline|internet|connection/i.test(text)?'errorNetwork':/quota|disk|space/i.test(text)?'errorStorage':/password/i.test(text)?'errorPdfPassword':/invalid pdf|invalidpdf|missingpdf|corrupt/i.test(text)?'errorPdfFormat':/permission|notallowed|user gesture|access denied/i.test(text)?'errorPermission':'errorGeneric';
 return t(key,{},language);
}
const displayNames=new Map();
export function languageName(value,language=locale){
 const selected=normalizeLocale(language),item=typeof value==='object'?value:LANGUAGE_CATALOG.find(item=>item.code===value||item.nllb===value||item.iso3===value),code=item?.code||String(value||'');
 if(!code)return'';
 const script=code==='zh-CN'?'Hans':code==='zh-TW'?'Hant':/-(Latn|Arab|Tfng|Deva|Cyrl)$/.exec(code)?.[1];
 const tag=code.replace(/-(?:[A-Z][a-z]{3}|[A-Z]{2})$/,''),override='language_'+tag;
 let name;
 if(Object.hasOwn(MESSAGE_KEYS,override))name=t(override,{},selected);
 else try{if(!displayNames.has(selected))displayNames.set(selected,new Intl.DisplayNames([selected],{type:'language',fallback:'none'}));name=displayNames.get(selected).of(tag);}catch{}
 name=name||(selected==='ru'?item?.name:item?.english)||code;
 if(script)name+=' ('+t('script_'+script,{},selected)+')';
 return name.charAt(0).toLocaleUpperCase(selected)+name.slice(1);
}
export function voiceName(value,language=locale){
 const selected=normalizeLocale(language),meta=VOICE_CATALOG[value];
 if(meta?.provider==='mms')return'MMS · '+languageName(meta.language,selected);
 let name=meta?.name||String(value||'');
 if(selected!=='ru')name=name.replace(/Ирина/g,'Irina').replace(/Руслан/g,'Ruslan').replace(/Лада/g,'Lada');
 return name.replace(/стандарт|компактный|лёгкий|высокое качество/g,key=>t(key,{},selected));
}
const catalogLabels=new Map();
export function uiLanguages(language=locale){
 const selected=normalizeLocale(language);
 let labels=catalogLabels.get(selected);
 if(!labels){
  labels=LANGUAGE_CATALOG.map(item=>({name:languageName(item,selected),models:item.models.map(([id])=>voiceName(id,selected))}));
  catalogLabels.set(selected,labels);
 }
 // Cache only labels; callers still receive independent, editable lists.
 return LANGUAGE_CATALOG.map((item,index)=>({...item,name:labels[index].name,models:item.models.map(([id],model)=>[id,labels[index].models[model]])}));
}
export function preparationText(record,language=locale){
 if(!record)return'';
 const params={engine:record.engine==='nllb'?'NLLB-200':'Chrome',progress:Math.max(0,Math.min(100,Number(record.progress)||0)),size:Math.round(Number(record.bytes)/1024/1024)};
 return t(record.bytes?'Загружаем перевод · {engine} · {progress}% · {size} МБ':'Загружаем перевод · {engine} · {progress}%',params,language);
}
export function localizePage(root=globalThis.document){
 if(!root?.querySelectorAll)return;
 if(root.documentElement)root.documentElement.lang=locale;
 for(const element of root.querySelectorAll('[data-i18n]'))element.textContent=t(element.getAttribute('data-i18n'));
 for(const attr of ['aria-label','title','placeholder'])for(const element of root.querySelectorAll('[data-i18n-'+attr+']'))element.setAttribute(attr,t(element.getAttribute('data-i18n-'+attr)));
 const control=root.getElementById?.('ui-language');if(control)control.value=locale;
}
