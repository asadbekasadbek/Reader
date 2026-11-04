import { t, setLocale, localizePage, uiLanguages, preparationText, errorText } from './i18n.js';
import { fillVoiceOptions } from './voice-options.js';
import * as pdfjs from './vendor/pdf.mjs';
import { baseLanguage, validateSettings } from './core.js';
import { stored, savePdf, remove } from './storage.js';
import { linesFromContent, viewportRect } from './pdf-text.js';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href;
const $ = id => document.getElementById(id), send = data => chrome.runtime.sendMessage({ namespace:'reader', target:'background', ...data });
let LANGUAGES=uiLanguages();
let config, doc, loadingTask, sourceId = new URLSearchParams(location.search).get('id'), fileName='', chunks=[], pageNumber=1, pageView, renderTask, renderVersion=0, player={}, tabId, parsing=true, renderedPage=0, deleting=false, deleted=false;
const buttons=new Map(), readIds=new Set(), pageRanges=new Map();
let countedChunks=-1, countedReadIds=-1, cachedReadPercent=0;
let voiceConfig, refreshingConfig, lastPlayerError='', errorSource='';
function showError(text) { errorSource=String(text||'');$('error').textContent=errorText(errorSource);$('error').title=errorText(errorSource);$('error').hidden=!text; }
async function command(data) { const response=await send(data);if(response?.error)throw new Error(response.error);return response; }
async function applySettings() {
  config=validateSettings({...config,language:$('language').value,sourceLanguage:$('source').value,rate:Number($('rate').value)});
  await command({command:'save-settings',settings:config});renderSettings();
}
function renderSettings() {
  if(!config)return;
  setLocale(config.uiLanguage);localizePage(document);LANGUAGES=uiLanguages();$('ui-language').value=config.uiLanguage||'ru';
  $('language').replaceChildren(...LANGUAGES.map(item=>new Option(item.name,item.code)));
  $('source').replaceChildren(new Option(t('Определять автоматически'),'auto'),...LANGUAGES.map(item=>new Option(item.name,item.code)));
  if(errorSource)showError(errorSource);
  if(doc)$('file-info').textContent=t('{p0} страниц · файл на этом устройстве',{p0:doc.numPages});
  else if(deleted){$('file-title').textContent=t('PDF удалён');$('file-info').textContent=t('Файл удалён из хранилища Reader');$('empty-title').textContent=t('PDF удалён');$('empty-description').textContent=t('Откройте другой документ, чтобы продолжить чтение.');}
  else if(!sourceId)$('file-info').textContent=t('Выберите файл с устройства');
  if($('parse-status').textContent)$('parse-status').textContent=t($('parse-status').textContent);
  for(const button of buttons.values())button.title=t('Начать чтение отсюда');
  for(const link of document.querySelectorAll?.('#link-layer a')||[])link.setAttribute('aria-label',t('Открыть ссылку PDF'));
  $('language').value=config.language;$('translation-engine').value=config.translationEngine||'auto';$('source').value=config.sourceLanguage;$('rate').value=config.rate;$('rate-value').value=`${config.rate}×`;
  if(voiceConfig)fillVoiceOptions($('voice-choice'),{...voiceConfig,...config},speechSynthesis.getVoices());
  const language=LANGUAGES.find(item=>item.code===config.language);
  const installed=language.models.some(([id])=>voiceConfig?.installedVoices?.includes(id));
  $('voice-info').textContent=config.engine==='auto'?t("Автоматически · установленный локальный голос или голос устройства"):config.engine==='neural'?(voiceConfig?.installedVoices?.includes(config.voice)?t("{p0} · локальный нейронный голос",{p0:language.models.find(([id])=>id===config.voice)?.[1]}):t("Выбранный голос ещё не установлен")):installed?t("Системный голос · естественный уже установлен"):t("Системный голос · можно установить естественный");
  $('natural-voice').textContent=installed?t("Настройки голоса →"):language.models.length?t("↓ Установить и настроить голос"):t("Выбрать голос в настройках →");
}
function translationPair() {
  return {source:config.sourceLanguage==='auto'?(player.sourceId===sourceId&&player.setup?.source)||'en':config.sourceLanguage,target:config.language};
}
function refreshVoiceConfig() {
  return refreshingConfig??=command({command:'voice-config',tabId}).then(result=>{voiceConfig=result.config;config=validateSettings(result.config);renderSettings();}).catch(error=>showError(error.message)).finally(()=>{refreshingConfig=undefined;});
}
document.addEventListener?.('visibilitychange',()=>{if(config&&document.visibilityState==='visible')void refreshVoiceConfig();});
async function openFile(file) { try {const id=await savePdf(file);await command({command:'stop'});location.href=chrome.runtime.getURL(`reader.html?id=${encodeURIComponent(id)}`);}catch(error){showError(error.message);} }
$('ui-language').onchange=async()=>{try{const result=await command({command:'ui-language',language:$('ui-language').value});config=result.settings;renderSettings();await renderPlayer();}catch(error){showError(error.message);}};
$('new-pdf').onclick=()=>$('pdf-input').click();$('choose-pdf').onclick=()=>$('pdf-input').click();$('pdf-input').onchange=()=>{if($('pdf-input').files[0])void openFile($('pdf-input').files[0]);};
for(const id of ['source','rate'])$(id).onchange=()=>applySettings().catch(error=>showError(error.message));
for(const [id,key]of [['language','language'],['translation-engine','translationEngine']])$(id).onchange=async()=>{try{const result=await command({command:'player-settings',[key]:$(id).value,tabId});voiceConfig=result.config;config=validateSettings(result.config);renderSettings();}catch(error){showError(error.message);}};
$('rate').oninput=()=>{$('rate-value').value=`${$('rate').value}×`;};
$('natural-voice').onclick=()=>chrome.runtime.openOptionsPage();
$('voice-choice').onchange=async()=>{try{const result=await command({command:'player-settings',voiceChoice:$('voice-choice').value,tabId});if(result.config){voiceConfig=result.config;config=validateSettings(result.config);renderSettings();}}catch(error){showError(error.message);}};
speechSynthesis.addEventListener('voiceschanged',renderSettings);
$('translation').onclick=()=>{const {source,target}=translationPair();return chrome.tabs.create({url:chrome.runtime.getURL(`options.html?source=${source}&target=${target}#translation`)});};
$('delete-pdf').onclick=async()=>{
  if(deleting||deleted||!sourceId)return;
  deleting=true;$('delete-pdf').disabled=true;showError('');
  try {
    const {player:current}=await command({command:'state'});
    if(current.sourceId===sourceId)await command({command:'stop'});
    await remove('pdfs',sourceId);
    // PDF.js 6 releases the document through its loading task, not the proxy.
    // Invalidate pending rendering/extraction before clearing the visible page.
    deleted=true;renderVersion++;const task=loadingTask;loadingTask=undefined;doc=undefined;
    renderTask?.cancel();renderTask=undefined;pageView=undefined;renderedPage=0;parsing=false;
    chunks=[];buttons.clear();readIds.clear();pageRanges.clear();countedChunks=countedReadIds=-1;cachedReadPercent=0;player={};fileName='';sourceId=null;pageNumber=1;
    $('stage').hidden=true;$('pdf-toolbar').hidden=true;$('pdf-player').hidden=true;$('delete-pdf').hidden=true;
    $('canvas').width=0;$('canvas').height=0;$('text-layer').replaceChildren();$('link-layer').replaceChildren();
    $('paper').style.removeProperty('width');$('paper').style.removeProperty('height');
    $('spoken').textContent='';$('spoken').title='';$('counter').textContent='';$('percent').textContent='0%';
    $('status').textContent=t("Выберите PDF для чтения");$('parse-status').textContent='';$('page-count').textContent='';$('page-number').value=1;
    $('empty').hidden=false;$('empty-title').textContent=t("PDF удалён");$('empty-description').textContent=t("Откройте другой документ, чтобы продолжить чтение.");
    $('file-title').textContent=t("PDF удалён");$('file-info').textContent=t("Файл удалён из хранилища Reader");
    document.title='Reader — PDF';history.replaceState(null,'',location.pathname);
    await task?.destroy();
  }catch(error){showError(deleted?t("PDF удалён, но не удалось освободить все ресурсы: ")+error.message:t("Не удалось удалить PDF: ")+error.message);}
  finally{deleting=false;$('delete-pdf').disabled=deleted;}
};
async function startFrom(index) {
  if(!doc||deleted)return;
  if(parsing) {showError(t("Готовим текст остальных страниц. Это займёт немного времени."));return;}
  showError('');
  const currentSourceId=sourceId;
  try {await applySettings();if(deleted||sourceId!==currentSourceId)return;await command({command:'pdf-read',segments:chunks.slice(index),title:fileName,tabId,sourceId});}
  catch(error){showError(error.message);}
}
function highlight() {
  const own=player.sourceId===sourceId;
  if(own)for(const id of player.completedIds||[])readIds.add(id);
  const done=readIds;
  for(const [id,button]of buttons){button.classList.toggle('read',done.has(id));button.classList.toggle('current',own&&player.currentId===id&&player.status==='playing');}
}
async function renderPage() {
  if(!doc||deleted)return;const currentDoc=doc,version=++renderVersion,previousRender=renderTask;previousRender?.cancel();
  try {
    if(previousRender)await previousRender.promise.catch(()=>{});
    if(version!==renderVersion||doc!==currentDoc)return;
    const page=await currentDoc.getPage(pageNumber);if(version!==renderVersion)return;
    const base=page.getViewport({scale:1}),scale=Math.max(.15,Math.min(2,($('stage').clientWidth-4)/base.width));pageView=page.getViewport({scale});
    const canvas=$('canvas'),ratio=devicePixelRatio||1;
    canvas.width=Math.floor(pageView.width*ratio);canvas.height=Math.floor(pageView.height*ratio);$('paper').style.width=`${pageView.width}px`;$('paper').style.height=`${pageView.height}px`;
    const context=canvas.getContext('2d',{alpha:false});renderTask=page.render({canvas,canvasContext:context,viewport:pageView,transform:ratio===1?undefined:[ratio,0,0,ratio,0,0]});
    await renderTask.promise;if(version!==renderVersion)return;renderedPage=pageNumber;renderText();
    const links=await page.getAnnotations();if(version!==renderVersion)return;$('link-layer').replaceChildren();
    for(const link of links.filter(item=>item.subtype==='Link'&&item.url)){
      if(!/^https?:/i.test(link.url))continue;const a=document.createElement('a');a.href=link.url;a.target='_blank';a.rel='noreferrer';a.setAttribute('aria-label',t("Открыть ссылку PDF"));position(a,viewportRect(pageView,link.rect));$('link-layer').append(a);
    }
    $('page-number').value=pageNumber;$('page-count').textContent=`/ ${doc.numPages}`;$('previous-page').disabled=pageNumber===1;$('next-page').disabled=pageNumber===doc.numPages;
  }catch(error){if(version===renderVersion&&doc===currentDoc&&error.name!=='RenderingCancelledException')showError(t("Не удалось показать страницу PDF: ")+error.message);}
}
function position(el,rect) { const[x1,y1,x2,y2]=rect;Object.assign(el.style,{left:`${Math.min(x1,x2)}px`,top:`${Math.min(y1,y2)}px`,width:`${Math.max(8,Math.abs(x2-x1))}px`,height:`${Math.max(8,Math.abs(y2-y1))}px`}); }
function renderText() {
  if(!doc||deleted||!pageView||renderedPage!==pageNumber)return;$('text-layer').replaceChildren();buttons.clear();
  const [start,end]=pageRanges.get(pageNumber)||[0,0],title=t("Начать чтение отсюда");
  for(let index=start;index<end;index++){
    const chunk=chunks[index],button=document.createElement('button');button.type='button';button.setAttribute('aria-label',chunk.text);button.title=title;button.textContent=chunk.text;position(button,viewportRect(pageView,[chunk.x,chunk.y,chunk.x+chunk.width,chunk.y+chunk.height]));button.onclick=()=>startFrom(index);$('text-layer').append(button);buttons.set(chunk.id,button);
  }
  highlight();
}
function readPercent() {
  // Within a document, rows are appended and read marks only grow.
  if(countedChunks!==chunks.length||countedReadIds!==readIds.size){
    let count=0;for(const chunk of chunks)if(readIds.has(chunk.id))count++;
    countedChunks=chunks.length;countedReadIds=readIds.size;cachedReadPercent=Math.round(count/Math.max(1,chunks.length)*100);
  }
  return cachedReadPercent;
}
async function goPage(value) { if(!doc)return;pageNumber=Math.max(1,Math.min(doc.numPages,Number(value)||1));await renderPage(); }
$('previous-page').onclick=()=>goPage(pageNumber-1);$('next-page').onclick=()=>goPage(pageNumber+1);$('page-number').onchange=()=>goPage($('page-number').value);
async function renderPlayer() {
  if(deleted)return;const result=await command({command:'state'});if(deleted)return;player=result.player;const own=player.sourceId===sourceId;
  const playerError=own?player.error||'':'';
  if(playerError)showError(playerError);else if(lastPlayerError&&errorSource===lastPlayerError&&$('error').textContent===errorText(lastPlayerError))showError('');lastPlayerError=playerError;
  if(!own){$('status').textContent=t("Нажмите на нужную строку PDF");$('spoken').textContent=t("Оригинал подсвечивается даже при чтении на другом языке");$('counter').textContent='';$('percent').textContent=readPercent()+'%';highlight();return;}
  const labels={loading:t("Готовим чтение…"),translating:t("Переводим на вашем устройстве…"),synthesizing:t("Готовим естественный голос…"),playing:t("Сейчас звучит"),paused:t("На паузе"),ended:t("Прочитано"),error:player.setup?t("Нужна настройка"):t("Чтение прервано")};
  $('status').textContent=`${player.preparation?(player.status==='paused'?t("Пауза · "):'')+preparationText(player.preparation):labels[player.status]||'Reader'} · ${LANGUAGES.find(item=>item.code===player.language)?.name||''}`;$('spoken').textContent=player.spokenText||player.text;$('spoken').title=player.spokenText||player.text;
  $('counter').textContent=`${player.index+1} / ${player.total}`;for(const id of player.completedIds||[])readIds.add(id);$('percent').textContent=readPercent()+'%';
  const running=['loading','translating','synthesizing','playing'].includes(player.status);$('play').textContent=running?'Ⅱ':'▶';$('play').setAttribute('aria-label',running?t("Пауза"):t("Продолжить"));
  if(player.page&&player.page!==pageNumber&&['playing','translating','synthesizing'].includes(player.status))await goPage(player.page);else highlight();
}
$('play').onclick=async()=>{if(!doc||deleted)return;try{if(player.sourceId!==sourceId||player.status==='idle')await startFrom(Math.max(0,chunks.findIndex(chunk=>chunk.page===pageNumber)));else await command({command:['loading','translating','synthesizing','playing'].includes(player.status)?'pause':'resume'});}catch(error){showError(error.message);}};
for(const[id,data]of[['previous',{command:'skip',delta:-1}],['next',{command:'skip',delta:1}],['stop',{command:'stop'}]])$(id).onclick=()=>command(data).catch(error=>showError(error.message));
chrome.runtime.onMessage.addListener(message=>{
  if(message?.namespace!=='reader')return;
  if(message.command==='config'){voiceConfig=message.config;config=validateSettings(message.config);renderSettings();void renderPlayer();}
  if(message.command==='voice-install'){const record=message.install;$('voice-choice').disabled=record.status==='downloading';$('voice-info').textContent=record.status==='downloading'?t("Устанавливаем голос: ")+record.progress+'%':record.error?errorText(record.error):t("Голос установлен");if(record.status==='complete')void refreshVoiceConfig();}
});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='session'&&changes.player)void renderPlayer();if(area==='local'&&changes.settings){config=validateSettings(changes.settings.newValue);renderSettings();void renderPlayer();}});
new ResizeObserver(()=>{if(doc)void renderPage();}).observe($('stage'));
(async()=>{
  tabId=(await chrome.tabs.getCurrent())?.id;voiceConfig=(await command({command:'voice-config',tabId})).config;config=(await command({command:'get-settings'})).settings;renderSettings();
  const file=sourceId?await stored('pdfs',sourceId):null;if(deleted)return;if(!file){$('empty').hidden=false;$('stage').hidden=true;$('pdf-toolbar').hidden=true;$('pdf-player').hidden=true;$('delete-pdf').hidden=true;$('file-info').textContent=t("Выберите файл с устройства");return;}
  $('delete-pdf').disabled=false;
  fileName=file.name;$('file-title').textContent=fileName;document.title=`${fileName} — Reader`;
  const data=await file.blob.arrayBuffer();if(deleted)return;
  const task=loadingTask=pdfjs.getDocument({data,wasmUrl:new URL('./vendor/pdf-wasm/',import.meta.url).href,standardFontDataUrl:new URL('./vendor/pdf-fonts/',import.meta.url).href,cMapUrl:new URL('./vendor/pdf-cmaps/',import.meta.url).href,cMapPacked:true,isEvalSupported:false});
  const opened=await task.promise;if(deleted||loadingTask!==task)return;doc=opened;
  $('file-info').textContent=t("{p0} страниц · файл на этом устройстве",{p0:doc.numPages});
  await renderPage();
  for(let number=1;number<=opened.numPages;number++){
    if(deleted||doc!==opened)return;const page=await opened.getPage(number);if(deleted||doc!==opened)return;
    const content=await page.getTextContent();if(deleted||doc!==opened)return;const start=chunks.length;chunks.push(...linesFromContent(content.items,number));pageRanges.set(number,[start,chunks.length]);$('parse-status').textContent=t("Готовим текст {p0}/{p1}",{p0:number,p1:opened.numPages});if(number===pageNumber)renderText();
  }
  if(deleted||doc!==opened)return;
  parsing=false;$('parse-status').textContent=t("Нажмите строку — читать отсюда");if(!chunks.length)showError(t("В этом PDF нет текстового слоя. Для скана сначала нужно распознавание текста (OCR)."));await renderPlayer();
})().catch(error=>{if(!deleted)showError(error.message||t("Не удалось открыть PDF."));});
