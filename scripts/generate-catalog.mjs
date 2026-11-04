import{readFile,writeFile}from'node:fs/promises';import{iso6393}from'iso-639-3';
const load=async name=>JSON.parse(await readFile(new URL('./catalog-data/'+name,import.meta.url),'utf8'));
const [piper,mms,tags,files]=await Promise.all(['piper.json','mms.json','nllb-languages.json','nllb-files.json'].map(load));
const configs=await load('piper-configs.json');
const aliases={arb:'ar',azj:'az',pes:'fa',khk:'mn',nob:'nb',npi:'ne',ory:'or',swh:'sw',uzn:'uz',zsm:'ms',zho:'zh',als:'sq'};
const legacy={rus_Cyrl:'ru-RU',eng_Latn:'en-US',deu_Latn:'de-DE',fra_Latn:'fr-FR',spa_Latn:'es-ES',tur_Latn:'tr-TR',ukr_Cyrl:'uk-UA',ita_Latn:'it-IT'};
const display=new Intl.DisplayNames(['ru'],{type:'language'}), languages=[],voices={};
function canonical(id){return aliases[id]||new Intl.Locale(id).language;}
for(const tag of tags.additional_special_tokens){const [iso,script]=tag.split('_');let code=legacy[tag]||canonical(iso);if(iso==='zho')code=script==='Hans'?'zh-CN':'zh-TW';else if(tags.additional_special_tokens.filter(x=>x.startsWith(iso+'_')).length>1)code+='-'+script;if(languages.some(item=>item.code===code)){if(iso!==code&&!languages.some(item=>item.code===iso))code=iso;else{const existing=languages.find(item=>item.code===code);existing.code=existing.iso3;}}const english=iso6393.find(x=>x.iso6393===iso)?.name||iso;let name=display.of(code);if(name===code||name.startsWith(iso))name=english+(tag.endsWith('Arab')?' (арабское письмо)':'');name=name.charAt(0).toUpperCase()+name.slice(1);let native=name;try{native=new Intl.DisplayNames([canonical(iso)],{type:'language'}).of(canonical(iso));}catch{}languages.push({code,name,native,english,nllb:tag,iso3:iso,models:[]});}
mms.push(...await load('mms-community.json'));
const oldNames={'ru_RU-irina-medium':'Ирина','ru_RU-ruslan-medium':'Руслан','uk_UA-lada-x_low':'Лада'};
function languageFor(locale){const canonicalLocale=Intl.getCanonicalLocales(locale.replace('_','-'))[0],base=canonicalLocale.split('-')[0]==='no'?'nb':canonicalLocale.split('-')[0];return languages.find(x=>x.code===canonicalLocale)||languages.find(x=>x.code.split('-')[0]===base);}
for(const item of Object.values(piper)){
 // These models need language-specific phonemizers that are not in Piper WASM.
 const config=configs[item.key];if(config?.error||!config?.espeak?.voice||config.phoneme_type&&config.phoneme_type!=='espeak')continue;
 let language=languageFor(item.language.code);if(!language){const code=item.language.code.replace('_','-');language={code,name:display.of(code)||item.language.name_native,iso3:'',nllb:null,models:[]};languages.push(language);}
 const id=item.key,modelFile=Object.keys(item.files).find(x=>x.endsWith('.onnx'));
 const qualities={x_low:'компактный',low:'лёгкий',medium:'стандарт',high:'высокое качество'};
 const name=(oldNames[id]||item.name.replaceAll('_',' '))+(Object.values(piper).filter(x=>x.name===item.name&&x.language.code===item.language.code).length>1?' · '+qualities[item.quality]:'');
 voices[id]={provider:'piper',name,language:language.code,locale:item.language.code.replace('_','-'),bytes:item.files[modelFile].size_bytes,speakers:item.num_speakers,path:modelFile,license:'См. карточку модели',card:'https://huggingface.co/rhasspy/piper-voices/blob/main/'+modelFile.replace(id+'.onnx','MODEL_CARD')};language.models.push([id,name]);
}
const legacyNames={'ru-RU':'Русский','en-US':'English','de-DE':'Deutsch','fr-FR':'Français','es-ES':'Español','tr-TR':'Türkçe','uk-UA':'Українська','it-IT':'Italiano'};for(const language of languages)if(legacyNames[language.code])language.name=legacyNames[language.code];
const packs={};
for(const model of mms.filter(x=>!x.uroman)){
 const iso=model.iso3||model.repo.split('-').at(-1),language=languages.find(x=>x.iso3===iso)||languages.find(x=>x.code.split('-')[0]===canonical(iso));if(!language)continue;
 const id=model.id||'mms-'+iso,name=model.name||'MMS · '+language.name,bytes=model.files.reduce((sum,file)=>sum+file.size,0);
 packs[id]={...model,kind:'voice',id,name,bytes,language:language.code};voices[id]={provider:'mms',name,language:language.code,bytes,speakers:1,license:'CC-BY-NC 4.0',card:model.card||'https://huggingface.co/'+model.repo,community:Boolean(model.community)};language.models.push([id,name]);
}
const required=new Set(['config.json','generation_config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx']);
const nllbFiles=files.filter(x=>required.has(x.path)).map(x=>({path:x.path,size:x.size}));
packs.nllb={id:'nllb',kind:'translation',name:'NLLB-200',repo:'Xenova/nllb-200-distilled-600M',revision:'261c31d1a5732c67cdd16d80e8d6088507c7ccea',files:nllbFiles,bytes:nllbFiles.reduce((sum,x)=>sum+x.size,0),license:'CC-BY-NC 4.0'};
const preferred=['ru-RU','en-US','de-DE','fr-FR','es-ES','tr-TR','uk-UA','it-IT'];languages.sort((a,b)=>{let ai=preferred.indexOf(a.code),bi=preferred.indexOf(b.code);return(ai<0?1000:ai)-(bi<0?1000:bi)||a.name.localeCompare(b.name,'ru');});
const names=new Map();for(const language of languages)names.set(language.name,(names.get(language.name)||0)+1);for(const language of languages)if(names.get(language.name)>1){const siblings=languages.filter(item=>item.english===language.english),script=language.nllb?.split('_')[1];language.name+=' · '+(siblings.length>1?({Latn:'латиница',Tfng:'тифинаг',Arab:'арабица',Cyrl:'кириллица'}[script]||script||language.code):(language.english||language.code));}
if(new Set(languages.map(item=>item.code)).size!==languages.length)throw new Error('Duplicate language codes');
const first=['ru_RU-irina-medium','ru_RU-ruslan-medium','en_US-lessac-medium','en_US-joe-medium','de_DE-thorsten-medium','fr_FR-siwis-medium','es_ES-davefx-medium','tr_TR-dfki-medium','uk_UA-lada-x_low','it_IT-riccardo-x_low'];
for(const language of languages)language.models.sort((a,b)=>{let ai=first.indexOf(a[0]),bi=first.indexOf(b[0]);return(ai<0?1000:ai)-(bi<0?1000:bi)||(voices[a[0]].provider==='piper'?0:1)-(voices[b[0]].provider==='piper'?0:1)||a[1].localeCompare(b[1]);});
await writeFile(new URL('../extension/catalog.js',import.meta.url),'// Model metadata from Hugging Face; snapshots and generator: scripts/catalog-data/.\nexport const LANGUAGE_CATALOG = '+JSON.stringify(languages,null,2)+';\nexport const VOICE_CATALOG = '+JSON.stringify(voices,null,2)+';\nexport const AI_PACKS = '+JSON.stringify(packs,null,2)+';\n');
console.log({languages:languages.length,piper:Object.values(voices).filter(x=>x.provider==='piper').length,mms:Object.keys(packs).length-1,nllbBytes:packs.nllb.bytes});
