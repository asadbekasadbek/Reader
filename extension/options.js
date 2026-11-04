import { t, setLocale, localizePage, uiLanguages, voiceName, errorText } from './i18n.js';
import {DEFAULT_SETTINGS,VOICE_CATALOG,validateSettings,baseLanguage,findLanguage,matchesVoiceLanguage} from './core.js';
import {AI_PACKS}from'./catalog.js';
import {installVoice}from'./neural.js';
import {installTranslation,translationPlan}from'./translation.js';
import {packStates}from'./model-cache.js';
const $=id=>document.getElementById(id),send=data=>chrome.runtime.sendMessage({namespace:'reader',target:'background',...data});
const examples={ru:'Привет! Это Reader. Выберите голос, который удобно слушать.',en:'Hello! This is Reader. Choose the voice you enjoy listening to.',de:'Hallo! Wählen Sie Ihre Lieblingsstimme.',fr:'Bonjour ! Choisissez votre voix préférée.',es:'Hola. Elige la voz que prefieras.',tr:'Merhaba! Size en uygun sesi seçin.',uk:'Привіт! Виберіть голос, який вам зручно слухати.',it:'Ciao! Scegli la voce che preferisci.',uz:'Salom! Oʻzingizga yoqqan ovozni tanlang.',ar:'مرحباً! اختر الصوت الذي تفضله.',hi:'नमस्ते! अपनी पसंद की आवाज़ चुनें।',zh:'你好！请选择你喜欢的声音。'};
let LANGUAGES=uiLanguages();
let config={...DEFAULT_SETTINGS},available=[],modelIds=[],translationVersion=0,download,downloadCaption,previewLanguage;
const size=bytes=>Math.round(bytes/1024/1024)+t(" МБ");
function result(text,failure=false){$('result').className=failure?'error':'success';$('result').textContent=failure?errorText(text):t(text);$('result').title=failure?errorText(text):'';}
async function command(data){const response=await send(data);if(response?.error)throw new Error(response.error);return response;}
function values(){return validateSettings({uiLanguage:$('ui-language').value,language:$('language').value,sourceLanguage:$('source').value,translationEngine:$('translation-engine').value,voice:$('voice').value,engine:$('engine').value,systemVoice:$('system-voice').value,speaker:Number($('speaker').value),rate:Number($('rate').value),floating:$('floating').checked});}
async function save(){config=values();await command({command:'save-settings',settings:config});}
function languageOptions(){
  const selected=$('language').value||config.language;
  $('language').replaceChildren(...LANGUAGES.map(item=>new Option(item.name+(item.native&&item.native.toLocaleLowerCase()!==item.name.toLocaleLowerCase()?' · '+item.native:''),item.code)));$('language').value=selected;
}
function localeOptions(){
  const source=$('source').value||config.sourceLanguage||'auto',translationSource=$('translation-source').value||'en-US';
  setLocale(config.uiLanguage);localizePage(document);LANGUAGES=uiLanguages();$('ui-language').value=config.uiLanguage||'ru';
  $('source').replaceChildren(new Option(t('Определять автоматически'),'auto'),...LANGUAGES.map(item=>new Option(item.name,item.code)));$('source').value=source;
  $('translation-source').replaceChildren(...LANGUAGES.map(item=>new Option(item.name,item.code)));$('translation-source').value=translationSource;
  languageOptions();
  $('catalog-summary').replaceChildren(...[t('{count} вариантов языков',{count:LANGUAGES.length}),t('{count} моделей Piper',{count:Object.values(VOICE_CATALOG).filter(item=>item.provider==='piper').length}),t('{count} моделей MMS',{count:Object.values(VOICE_CATALOG).filter(item=>item.provider==='mms').length})].map(caption=>{const span=document.createElement('span');span.textContent=caption;return span;}));
  if($('result').textContent)$('result').textContent=t($('result').textContent);if($('result').title)$('result').title=errorText($('result').title);
  if(downloadCaption)$('download-label').textContent=downloadCaption()+' · '+$('download-progress').value+'%';else if($('download-label').textContent)$('download-label').textContent=t($('download-label').textContent);
  if(download)$('cancel-download').textContent=t($('cancel-download').textContent);
}
$('ui-language').onchange=async()=>{try{const response=await command({command:'ui-language',language:$('ui-language').value});config.uiLanguage=response.settings.uiLanguage;localeOptions();await refreshModels();voiceChoices();await translationInfo();}catch(error){result(error.message,true);}};

function language(){return LANGUAGES.find(item=>item.code===$('language').value)||LANGUAGES[0];}
function systemVoices(){const selected=$('system-voice').value||config.systemVoice,voices=speechSynthesis.getVoices().filter(item=>matchesVoiceLanguage(item.lang,language().code));$('system-voice').replaceChildren(new Option(t("Выбрать автоматически"),''),...voices.map(item=>new Option(item.name+(item.localService===false?t(" · онлайн"):''),item.voiceURI)));$('system-voice').value=selected;if(!$('system-voice').value)$('system-voice').value='';return voices;}
function speakerOptions(){const previous=$('speaker').value||String(config.speaker||0),count=VOICE_CATALOG[$('voice').value]?.speakers||1;$('speaker-field').hidden=count<=1;$('speaker').replaceChildren(...Array.from({length:count},(_,i)=>new Option(t("Голос ")+(i+1),String(i))));$('speaker').value=Number(previous)<count?previous:'0';}
function voiceInfo(){
  if(previewLanguage!==language().code){previewLanguage=language().code;$('preview-text').value=examples[baseLanguage(previewLanguage)]||'';}
  const id=$('voice').value,voice=VOICE_CATALOG[id],installed=available.includes(id),system=systemVoices();
  $('voice-heading').textContent=voice?(installed?t("Настройки голоса"):t("Установить другой голос")):t("Системные голоса");
  $('voice-description').textContent=voice?t("{p0} · {p1}. Можно держать несколько моделей и переключаться между ними.{p2}",{p0:voice.provider==='mms'?'MMS':'Piper',p1:language().name,p2:voice.community?t(" ONNX-конверсия сообщества."):''}):t("Для этого языка в каталоге пока нет нейронной модели. Проверьте системные голоса устройства или выберите другой язык.");
  $('installed').textContent=voice?(installed?t("✓ Установлен на этом устройстве"):t("Для установки: {p0}. После загрузки работает локально.",{p0:size(voice.bytes)})):(system.length?t("Доступно системных голосов: ")+system.length:t("Для этого языка пока нет доступного голоса на устройстве."));
  $('install').hidden=!voice;$('install').textContent=installed?t("✓ Использовать этот голос"):t("↓ Установить {p0} · {p1}",{p0:voice?.provider==='mms'?'MMS':'Piper',p1:size(voice?.bytes||0)});
  $('voice-card').hidden=!voice;if(voice){$('voice-card').href=voice.card;$('voice-card').textContent=t("Модель и лицензия")+(voice.provider==='mms'?' · CC-BY-NC 4.0':'')+' ↗';}
  const counts={piper:0,mms:0};for(const [key]of language().models)counts[VOICE_CATALOG[key].provider]++;
  $('language-support').textContent=t("Для установки: Piper {p0}, MMS {p1}. Системных голосов: {p2}. {p3}",{p0:counts.piper,p1:counts.mms,p2:system.length,p3:language().nllb?t("Перевод NLLB-200 доступен."):t("Проверяйте перевод Chrome для этой пары.")});
  const mode=$('engine').value;$('preview').disabled=Boolean(download)||(mode==='neural'?!installed:mode==='system'?!system.length:!system.some(item=>item.localService!==false)&&!language().models.some(([key])=>available.includes(key)));
  speakerOptions();
}
function voiceChoices(preferred=$('voice').value||config.voice){
  const models=language().models,providers=$('voice-provider').options;
  for(const option of providers)option.disabled=!models.some(([id])=>VOICE_CATALOG[id].provider===option.value);
  let provider=$('voice-provider').value;if(!models.some(([id])=>VOICE_CATALOG[id].provider===provider))provider=VOICE_CATALOG[preferred]?.language===language().code?VOICE_CATALOG[preferred].provider:models[0]&&VOICE_CATALOG[models[0][0]].provider;
  $('voice-provider').value=provider||'';
  const choices=models.filter(([id])=>VOICE_CATALOG[id].provider===provider).sort((a,b)=>Number(available.includes(b[0]))-Number(available.includes(a[0])));
  $('voice').replaceChildren(...choices.map(([id,name])=>new Option((available.includes(id)?'✓ ':'')+name+(available.includes(id)?'':' · '+size(VOICE_CATALOG[id].bytes)),id)));
  $('voice').value=choices.some(([id])=>id===preferred)?preferred:choices[0]?.[0]||'';
  $('voice').disabled=Boolean(download)||!choices.length;$('voice-provider').disabled=Boolean(download)||!models.length;
  $('engine').querySelector('option[value="neural"]').disabled=!models.length;if(!models.length&&$('engine').value==='neural')$('engine').value='auto';voiceInfo();
}
async function translationInfo(){
  const version=++translationVersion,source=$('translation-source').value,target=$('language').value,engine=$('translation-engine').value;
  const plan=await translationPlan(source,target,engine);if(version!==translationVersion)return;
  $('translation-license').hidden=plan.engine!=='nllb';
  $('translation-details').textContent=plan.engine==='none'?t("Языки совпадают — перевод не требуется."):plan.supported?(plan.engine==='nllb'?t("NLLB-200: одна модель для всех поддерживаемых пар · {p0}.",{p0:size(AI_PACKS.nllb.bytes)}):t("Chrome: размер языкового пакета определяет браузер. Локальное выполнение.")):plan.engine==='chrome'?t("Chrome не поддерживает эту языковую пару. Выберите переводчик NLLB-200."):t("Для этой пары нет модели у выбранного движка. Попробуйте другой движок или язык.");
  $('install-translation').disabled=Boolean(download)||plan.supported===false;
  $('install-translation').textContent=plan.supported===false?t("Перевод недоступен"):plan.installed?t("✓ Использовать этот перевод"):plan.engine==='nllb'?t("↓ Установить NLLB-200 · {p0}",{p0:size(AI_PACKS.nllb.bytes)}):t("↓ Установить и настроить перевод Chrome");
  $('translation-status').textContent=plan.installed?t("Перевод готов на этом устройстве."):plan.supported===false?t("Выберите доступную языковую пару."):t("Модель ещё не установлена. Установка запускается этой кнопкой.");
}
async function refreshModels(){
  const response=await command({command:'voice-config'});available=response.config.installedVoices;modelIds=response.config.installedModels||available;
  const partial=(await packStates()).filter(item=>!item.installed),entries=[...modelIds.map(id=>({id,installed:true})),...partial.filter(item=>!modelIds.includes(item.id))];
  $('models-list').replaceChildren();
  if(!entries.length){const p=document.createElement('p');p.className='muted';p.textContent=t("Нейронные модели ещё не установлены.");$('models-list').append(p);}
  for(const entry of entries){const meta=VOICE_CATALOG[entry.id]||AI_PACKS[entry.id];if(!meta)continue;const row=document.createElement('div');row.className='model-row';const info=document.createElement('div'),name=document.createElement('strong'),detail=document.createElement('small');name.textContent=VOICE_CATALOG[entry.id]?voiceName(entry.id):meta.name;detail.textContent=(entry.installed?t("Установлено"):t("Незавершённая загрузка"))+' · '+(VOICE_CATALOG[entry.id]?VOICE_CATALOG[entry.id].provider.toUpperCase():t("перевод"))+' · '+size(entry.installed?meta.bytes:entry.bytes);info.append(name,detail);const button=document.createElement('button');button.type='button';button.textContent=t("Удалить");button.setAttribute('aria-label',t("Удалить ")+name.textContent);button.disabled=Boolean(download);button.onclick=async()=>{button.disabled=true;try{const value=await command({command:'delete-model',id:entry.id});if(config.voice===entry.id){config=validateSettings(value.config);$('engine').value=config.engine;}if(entry.id==='nllb'&&$('translation-engine').value==='nllb')$('translation-engine').value='auto';await refreshModels();voiceChoices();await translationInfo();result(t("Модель удалена. Можно выбрать и установить другую; место чтения сохранено."));}catch(error){result(error.message,true);button.disabled=false;}};row.append(info,button);$('models-list').append(row);}
}
function busy(active){for(const id of ['language','source','translation-source','translation-engine','engine','voice-provider','voice','speaker','save','install','install-translation','preview'])$(id).disabled=active;$('download-card').hidden=!active;for(const button of document.querySelectorAll('.model-row button'))button.disabled=active;}
async function downloading(label,work){if(download)return;download=new AbortController();downloadCaption=typeof label==='function'?label:()=>t(label);busy(true);$('download-progress').value=0;$('download-label').textContent=downloadCaption()+' · 0%';$('result').textContent='';$('cancel-download').disabled=false;$('cancel-download').textContent=t("Отменить загрузку");let last=-1;try{await work(percent=>{if(last===percent)return;last=percent;$('download-progress').value=percent;$('download-label').textContent=downloadCaption()+' · '+percent+'%';},download.signal);await command({command:'models-changed'});result(t("Модель установлена. Можно слушать."));}catch(error){result(error.name==='AbortError'?t("Загрузка отменена. Установленные модели сохранены; незавершённую загрузку можно продолжить или удалить."):error.name==='QuotaExceededError'?t("Не хватает места для модели. Удалите ненужные модели в разделе «Мои модели» и повторите установку."):error.message,true);}finally{download=undefined;downloadCaption=undefined;busy(false);await refreshModels();voiceChoices();await translationInfo();}}
$('cancel-download').onclick=()=>{download?.abort();$('cancel-download').disabled=true;$('cancel-download').textContent=t("Отменяем…");};
$('language').onchange=()=>{voiceChoices();void translationInfo();};$('voice-provider').onchange=()=>{if($('engine').value==='system')$('engine').value='neural';voiceChoices('');};$('voice').onchange=()=>{if($('engine').value==='system')$('engine').value='neural';voiceInfo();};$('engine').onchange=voiceInfo;
for(const id of ['translation-source','translation-engine','source'])$(id).onchange=()=>{void translationInfo();};
$('rate').oninput=()=>{$('rate-value').value=$('rate').value+'×';};speechSynthesis.addEventListener('voiceschanged',voiceInfo);
$('install').onclick=async()=>{const id=$('voice').value;if(!id)return;if(available.includes(id)){try{$('engine').value='neural';await save();result(t("Голос выбран. Настройки сохранены."));}catch(error){result(error.message,true);}return;}await downloading(()=>t("Установка ")+voiceName(id),async(progress,signal)=>{await installVoice(id,progress,signal);$('engine').value='neural';await save();});};
$('install-translation').onclick=async()=>{const source=$('translation-source').value,target=$('language').value,engine=$('translation-engine').value,plan=await translationPlan(source,target,engine);if(plan.installed){try{await save();result(t("Перевод выбран. Настройки сохранены."));}catch(error){result(error.message,true);}return;}await downloading(()=>t("Установка ")+(plan.engine==='nllb'?'NLLB-200':t("перевода Chrome")),async(progress,signal)=>{await installTranslation(source,target,progress,engine,signal);await save();});};
$('refresh-models').onclick=()=>{void refreshModels().then(()=>{voiceChoices();return translationInfo();}).catch(error=>result(error.message,true));};
$('preview').onclick=async()=>{try{const text=$('preview-text').value.trim();if(!text){result(t("Введите короткую фразу на выбранном языке для проверки голоса."),true);return;}await save();await command({command:'preview',text});result(t("Готовим пробное чтение…"));}catch(error){result(error.message,true);}};
$('form').onsubmit=async event=>{event.preventDefault();try{if($('floating').checked&&!await chrome.permissions.request({origins:['http://*/*','https://*/*']})){$('floating').checked=false;result(t("Доступ к сайтам не выдан. Остальные настройки можно сохранить."),true);return;}await save();if(!config.floating)await chrome.permissions.remove({origins:['http://*/*','https://*/*']});result(t("Язык, голос и движок перевода сохранены."));}catch(error){result(error.message,true);}};
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.settings?.newValue){const languageChanged=config.uiLanguage!==changes.settings.newValue.uiLanguage;config.uiLanguage=changes.settings.newValue.uiLanguage;if(languageChanged){localeOptions();void refreshModels().then(()=>{voiceChoices();return translationInfo();});}config.floating=changes.settings.newValue.floating===true;$('floating').checked=config.floating;}const player=changes.player?.newValue;if(area==='session'&&(player?.preview||player?.title===t("Проверка голоса")))result(player.status==='error'?player.error:player.status==='playing'?t("Голос звучит. Настройки сохранены."):player.status==='ended'?t("Проба голоса завершена. Выбранный голос готов."):player.status==='paused'?t("Проба голоса на паузе."):t("Готовим голос…"),player.status==='error');});
(async()=>{config=(await command({command:'get-settings'})).settings||{...DEFAULT_SETTINGS};const query=new URLSearchParams(location.search),target=query.get('target');if(target)config.language=findLanguage(target)?.code||config.language;localeOptions();$('source').value=config.sourceLanguage;$('translation-engine').value=config.translationEngine||'auto';$('translation-source').value=findLanguage(query.get('source')||(config.sourceLanguage==='auto'?'en':config.sourceLanguage))?.code||'en-US';$('engine').value=config.engine;$('rate').value=config.rate;$('rate-value').value=config.rate+'×';$('floating').checked=config.floating;await refreshModels();$('voice-provider').value=VOICE_CATALOG[config.voice]?.provider||'piper';voiceChoices(config.voice);await translationInfo();})().catch(error=>result(error.message,true));
