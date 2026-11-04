import { t, setLocale, detectLocale, uiLanguages, voiceName, preparationText } from './i18n.js';
import { keys, remove } from './storage.js';
import { DEFAULT_SETTINGS, LANGUAGES, VOICE_CATALOG, makeQueue, validateSettings, completedIds } from './core.js';
import { installedPacks, removePack } from './model-cache.js';
import { AI_PACKS } from './catalog.js';
let creating, serial = Promise.resolve();
const idle = { status: 'idle', index: 0, total: 0, title: '', text: '', spokenText: '', error: '', tabId: null, sourceId: '', currentId: '', completedIds: [], completedCount: 0, setup: null, preparation: null, preview:false };
function preparationState(value) {
  if(!value||!['chrome','nllb'].includes(value.engine))return null;
  const progress=Math.max(0,Math.min(100,Math.round(Number(value.progress)||0))),bytes=value.engine==='nllb'?AI_PACKS.nllb.bytes:null;
  return {engine:value.engine,progress,bytes,label:t("Загружаем перевод · {p0} · {p1}%{p2}",{p0:value.engine==='nllb'?'NLLB-200':'Chrome',p1:progress,p2:bytes?' · '+Math.round(bytes/1024/1024)+t(" МБ"):''})};
}
const ready = (async () => {
  await Promise.all([chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }), chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })]);
  const { settings } = await chrome.storage.local.get('settings');
  // Migration removes all obsolete cloud credentials from previous versions.
  const value=validateSettings(settings??{...DEFAULT_SETTINGS,uiLanguage:chrome.i18n?.getUILanguage?detectLocale():'ru'});
  setLocale(value.uiLanguage);await chrome.storage.local.set({settings:value});
})();
async function settings() { await ready; return validateSettings((await chrome.storage.local.get('settings')).settings); }
async function state() { return (await chrome.storage.session.get('player')).player ?? idle; }
async function sendPage(tabId, payload) { if (Number.isInteger(tabId)) await chrome.tabs.sendMessage(tabId, { namespace: 'reader', ...payload }).catch(() => {}); }
async function setState(patch) {
  const value = { ...(await state()), ...patch };
  await chrome.storage.session.set({ player: value });
  await chrome.action.setBadgeText({ text: value.status === 'playing' ? '▶' : value.status === 'paused' ? 'Ⅱ' : '' });
  await sendPage(value.tabId, { command: 'player-state', player: value });
  return value;
}
async function hasOffscreen() { return (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [chrome.runtime.getURL('offscreen.html')] })).length > 0; }
async function engine(command, payload = {}) {
  if(command==='start'&&payload.job)payload={...payload,job:{...payload.job,settings:{...payload.job.settings,uiLanguage:(await settings()).uiLanguage}}};
  if (!(await hasOffscreen())) {
    creating ??= chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['BLOBS'], justification:t('offscreenReason') }).finally(() => { creating = undefined; });
    await creating;
  }
  const response = await chrome.runtime.sendMessage({ namespace: 'reader', target: 'offscreen', command, ...payload });
  if (response?.error) throw new Error(response.error);
  return response;
}
async function inject(tabId) {
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ['i18n-content.js','content.js'] }); }
  catch { throw new Error(t("Chrome запрещает доступ к этой странице. Для PDF используйте кнопку «Загрузить PDF» в Reader.")); }
}
async function voiceConfig() {
  const config=await settings();
  const allowed=await chrome.permissions.contains({origins:['http://*/*','https://*/*']});
  const packs=await installedPacks(),piper=await keys('voices').catch(()=>[]);
  return {...config,floating:config.floating&&allowed,languages:uiLanguages(config.uiLanguage),voiceCatalog:Object.fromEntries(Object.entries(VOICE_CATALOG).map(([id,meta])=>[id,{...meta,name:voiceName(id,config.uiLanguage)}])),installedModels:[...piper,...packs],installedVoices:[...piper,...packs.filter(id=>id.startsWith('mms-'))]};
}
async function saveHistory(job, ids) {
  if(!job.historyKey)return;
  const histories=(await chrome.storage.session.get('histories')).histories??{};
  histories[job.historyKey]={ids,updated:Date.now()};
  const sorted=Object.keys(histories).sort((a,b)=>histories[b].updated-histories[a].updated);
  for(const key of sorted.slice(20))delete histories[key];
  await chrome.storage.session.set({histories});
}
async function start(segments, title, tabId, languageHint = '', sourceId = '', preview = false) {
  const config = await settings(), queue = makeQueue(segments);
  if(!preview)await chrome.storage.session.remove('previewReturn');
  const previous = await state(); await sendPage(previous.tabId, { command: 'clear', preserveRead:true });
  const historyKey=preview?'':sourceId?sourceId:Number.isInteger(tabId)?'tab:'+tabId:'';
  const histories=(await chrome.storage.session.get('histories')).histories??{};
  const readIds=histories[historyKey]?.ids??[];
  const job = { id: crypto.randomUUID(), queue, title: String(title || 'Reader').slice(0, 200), tabId: tabId ?? null, sourceId, historyKey, readIds, languageHint, index: 0, done: [], settings: config, preview };
  await chrome.storage.session.set({ job });
  await setState({ ...idle, status: 'loading', title: job.title, tabId: job.tabId, sourceId, total: queue.length, text: queue[0].text, currentId: queue[0].id, language: config.language, completedIds:readIds,preview });
  await engine('start', { job }); return { ok: true };
}
async function applyPlayerSettings(message, ownerTab, justInstalled=false) {
  const current=await settings();
  if(message.language&&!LANGUAGES.some(item=>item.code===message.language))throw new Error(t("Этот язык пока не поддерживается."));
  if(message.translationEngine&&!['auto','chrome','nllb'].includes(message.translationEngine))throw new Error(t("Неизвестный движок перевода."));
  let value=validateSettings({...current,language:message.language||current.language,translationEngine:message.translationEngine||current.translationEngine});
  const installed=[...await keys('voices').catch(()=>[]),...(await installedPacks()).filter(id=>id.startsWith('mms-'))];
  if(value.language!==current.language) {
    const voice=LANGUAGES.find(item=>item.code===value.language).models.find(([id])=>installed.includes(id));
    value=validateSettings({...value,voice:voice?.[0],engine:voice&&current.engine!=='auto'?'neural':'auto',systemVoice:'',speaker:0});
  }
  const choice=message.voiceChoice;
  if(choice) {
    const split=choice.indexOf(':'),kind=choice.slice(0,split),id=choice.slice(split+1);
    if(kind==='auto')value={...value,engine:'auto',systemVoice:''};
    else if(kind==='system')value={...value,engine:'system',systemVoice:id==='auto'?'':id.slice(0,300)};
    else if(['neural','install'].includes(kind)) {
      if(!LANGUAGES.find(item=>item.code===value.language).models.some(([voice])=>voice===id))throw new Error(t("Выберите голос для текущего языка."));
      if(kind==='install'||(!justInstalled&&!installed.includes(id))) {
        const record={id:crypto.randomUUID(),voice:id,language:value.language,tabId:ownerTab,status:'downloading',progress:0};
        await chrome.storage.session.set({voiceInstall:record});await sendPage(ownerTab,{command:'voice-install',install:record});
        await engine('install-voice',{install:record});return {ok:true,installing:true};
      }
      value={...value,engine:'neural',voice:id,speaker:0};
    } else throw new Error(t("Неизвестный голос."));
  }
  await chrome.storage.local.set({settings:value});await broadcastConfig(value);
  await updateJobSettings(value,ownerTab);
  return {ok:true,config:await voiceConfig()};
}
async function updateJobSettings(value,ownerTab) {
  const player=await state(),{job}=await chrome.storage.session.get('job');
  if(job&&player.status!=='error'&&JSON.stringify(validateSettings({...job.settings,floating:value.floating,uiLanguage:value.uiLanguage}))===JSON.stringify(value))return;
  if(job&&job.tabId===ownerTab&&!['ended','idle'].includes(player.status)) {
    job.id=crypto.randomUUID();job.settings=value;job.readIds=player.completedIds||[];job.startPaused=player.status==='paused';
    await chrome.storage.session.set({job});
    await setState({status:job.startPaused?'paused':'loading',language:value.language,error:'',setup:null,preparation:null});
    await engine('start',{job});
  } else if(job?.tabId===ownerTab)await setState({language:value.language});
}
async function restoreAfterPreview(id) {
  const {job}=await chrome.storage.session.get('job'),{previewReturn}=await chrome.storage.session.get('previewReturn');
  if(!job?.preview||job.id!==id||!previewReturn)return;
  if(await hasOffscreen()){await engine('stop');await chrome.offscreen.closeDocument();}
  const value=await settings(),restored={...previewReturn.job,id:crypto.randomUUID(),settings:value,startPaused:true,readIds:previewReturn.player.completedIds||[]};
  await chrome.storage.session.set({job:restored});await chrome.storage.session.remove('previewReturn');
  await setState({...previewReturn.player,status:'paused',language:value.language,error:'',setup:null,preparation:null});
}
async function registerFloating(enabled) {
  const scripts = await chrome.scripting.getRegisteredContentScripts({ ids: ['reader-selection'] });
  const allowed = await chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] });
  if (enabled && allowed && !scripts.length) await chrome.scripting.registerContentScripts([{ id: 'reader-selection', matches: ['http://*/*', 'https://*/*'], js: ['i18n-content.js','content.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
  if ((!enabled || !allowed) && scripts.length) await chrome.scripting.unregisterContentScripts({ ids: ['reader-selection'] });
}
async function activateFloatingTabs() {
  const tabs=await chrome.tabs.query({});
  await Promise.all(tabs.filter(tab=>Number.isInteger(tab.id)&&/^https?:\/\//i.test(tab.url||'')).map(tab=>chrome.scripting.executeScript({target:{tabId:tab.id},files:['i18n-content.js','content.js']}).catch(()=>{})));
}
async function broadcastConfig(config) {
  const publicConfig=await voiceConfig();
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map(tab => sendPage(tab.id, { command: 'config', config:publicConfig })));
  // Popup pages are outside tabs.sendMessage; invalidate their cached model data too.
  await chrome.runtime.sendMessage({namespace:'reader',target:'popup',command:'config-updated'}).catch(()=>{});
}
async function refreshBrowserLabels(){
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({id:'reader-selection',title:t('Reader · Читать от выделенного места дальше'),contexts:['selection']});
  chrome.contextMenus.create({id:'reader-pick',title:t('Reader · Начать с выбранного места'),contexts:['page']});
  await chrome.action.setTitle?.({title:t('Reader — читать вслух')});
}
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await ready;await refreshBrowserLabels();
  if (reason === 'install') await chrome.runtime.openOptionsPage();
  await registerFloating((await settings()).floating);
});
chrome.runtime.onStartup.addListener(async () => {const value=await settings();setLocale(value.uiLanguage);await refreshBrowserLabels();await registerFloating(value.floating);});
chrome.permissions.onRemoved.addListener(async () => { const config = await settings(); await registerFloating(config.floating); await broadcastConfig(config); });
chrome.contextMenus.onClicked.addListener((info, tab) => {
  serial = serial.catch(() => {}).then(async () => {
    if (info.menuItemId === 'reader-selection'&&tab?.id) return handle({command:'page',mode:'selection',tabId:tab.id},{id:chrome.runtime.id,url:chrome.runtime.getURL('popup.html')});
    if (tab?.id) { await inject(tab.id); await chrome.tabs.sendMessage(tab.id, { namespace: 'reader', command: 'pick' }); }
  }).catch(error => setState({ status: 'error', error: error.message }));
});
chrome.commands.onCommand.addListener(async command => {
  if (command !== 'read-selection') return;
  const result = await handle({ command: 'page', mode: 'selection' }, { id: chrome.runtime.id, url: chrome.runtime.getURL('popup.html') }).catch(error => ({ error: error.message }));
  if (result?.error) await setState({ status: 'error', error: result.error });
});
async function handle(message, sender) {
  await ready;
  if (sender.id !== chrome.runtime.id) throw new Error(t("Недоступная команда."));
  const internal = sender.url?.startsWith(chrome.runtime.getURL(''));
  const offscreen = sender.url === chrome.runtime.getURL('offscreen.html');
  if (message.command === 'content-config' && sender.tab) return {config:await voiceConfig()};
  if (message.command === 'read' && sender.tab) return start(message.segments, sender.tab.title, sender.tab.id, message.languageHint, String(message.sourceId||'').slice(0,200));
  // The in-page player can only control its own reading session.
  if (!internal && sender.tab && ['pause', 'resume', 'stop', 'open-setup', 'player-settings', 'voice-config'].includes(message.command)) {
    if ((await state()).tabId !== sender.tab.id) throw new Error(t("На этой вкладке нет активного чтения."));
  } else if (!internal) throw new Error(t("Недоступная команда."));
  switch (message.command) {
    case 'state': {
      let player = await state();
      if (['playing', 'loading', 'translating', 'synthesizing'].includes(player.status) && !(await hasOffscreen())) player = await setState({ status: 'paused', preparation:null });
      return { player, settings: await settings() };
    }
    case 'open-setup': {
      const player = await state(); const params = new URLSearchParams(player.setup || {});
      if(!player.setup)params.set('target',(await settings()).language);
      await chrome.tabs.create({ url: chrome.runtime.getURL(`options.html?${params}#${player.setup?'translation':'voices'}`) }); return { ok: true };
    }
    case 'voice-config': return {config:await voiceConfig()};
    case 'player-settings': return applyPlayerSettings(message,sender.tab?.id??message.tabId);
    case 'get-settings': return { settings: await settings() };
    case 'ui-language': {
      if(!internal||offscreen)throw new Error(t('Недоступная команда.'));
      if(!['en','ru','uz'].includes(message.language))throw new Error(t('Этот язык пока не поддерживается.'));
      const value=validateSettings({...await settings(),uiLanguage:message.language});setLocale(value.uiLanguage);
      await chrome.storage.local.set({settings:value});await refreshBrowserLabels();
      if(await hasOffscreen())await engine('locale',{locale:value.uiLanguage});
      await broadcastConfig(value);return {ok:true,settings:value};
    }
    case 'set-floating': {
      if(!internal||offscreen)throw new Error(t("Изменять эту настройку можно только в окне Reader."));
      if(typeof message.enabled!=='boolean')throw new Error(t("Укажите, включена ли кнопка у выделения."));
      if(message.enabled&&!await chrome.permissions.contains({origins:['http://*/*','https://*/*']}))throw new Error(t("Chrome не предоставил доступ к сайтам. Кнопка у выделения остаётся выключенной."));
      const value=validateSettings({...await settings(),floating:message.enabled});
      await registerFloating(value.floating);await chrome.storage.local.set({settings:value});
      if(value.floating)await activateFloatingTabs();
      await broadcastConfig(value);return {ok:true,settings:value,config:await voiceConfig()};
    }
    case 'save-settings': {
      const value = validateSettings(message.settings);
      if(value.uiLanguage!==(await settings()).uiLanguage){setLocale(value.uiLanguage);await refreshBrowserLabels();if(await hasOffscreen())await engine('locale',{locale:value.uiLanguage});}
      await chrome.storage.local.set({ settings: value }); await registerFloating(value.floating); await broadcastConfig(value);
      const {job}=await chrome.storage.session.get('job');if(job&&!job.preview)await updateJobSettings(value,job.tabId);
      return { ok: true };
    }
    case 'models-changed': await broadcastConfig(await settings());return {ok:true,config:await voiceConfig()};
    case 'delete-model': {
      if(!internal||offscreen)throw new Error(t("Удалять модели можно только в настройках Reader."));
      const id=message.id;if(id!=='nllb'&&!Object.hasOwn(VOICE_CATALOG,id))throw new Error(t("Неизвестная модель."));
      const {job}=await chrome.storage.session.get('job'),current=await settings();
      const used=job&&(job.settings.voice===id||id==='nllb'&&job.settings.translationEngine!=='chrome');
      if(used&&await hasOffscreen()){await engine('stop');await chrome.offscreen.closeDocument();}
      if(id==='nllb'||VOICE_CATALOG[id].provider==='mms')await removePack(id);else await remove('voices',id);
      const available=[...await keys('voices').catch(()=>[]),...(await installedPacks()).filter(key=>key.startsWith('mms-'))];
      const fallback=LANGUAGES.find(item=>item.code===current.language).models.find(([key])=>available.includes(key));
      const value=validateSettings({...current,...(current.voice===id?{voice:fallback?.[0],engine:'auto',speaker:0}:{}),...(id==='nllb'&&current.translationEngine==='nllb'?{translationEngine:'auto'}:{})});
      await chrome.storage.local.set({settings:value});
      if(used){job.settings=value;job.startPaused=true;await chrome.storage.session.set({job});await setState({status:'paused',error:'',setup:null});}
      await broadcastConfig(value);return {ok:true,config:await voiceConfig()};
    }
    case 'page': {
      const tab=Number.isInteger(message.tabId)?{id:message.tabId}:(await chrome.tabs.query({ active: true, currentWindow: true }))[0];
      if (!tab?.id) throw new Error(t("Откройте страницу для чтения."));
      await inject(tab.id);
      let mode = message.mode;
      if (mode === 'smart') {
        const inspect = await chrome.tabs.sendMessage(tab.id, { namespace: 'reader', command: 'extract', mode: 'inspect' });
        mode = inspect.selected ? 'selection' : 'pick';
      }
      const result = await chrome.tabs.sendMessage(tab.id, { namespace: 'reader', command: 'extract', mode });
      if (result?.error) throw new Error(result.error);
      if (mode === 'inspect' || mode === 'pick') return result;
      return start(result.segments, tab.title, tab.id, result.languageHint, result.sourceId);
    }
    case 'pdf-read': return start(message.segments, message.title, message.tabId, '', message.sourceId);
    case 'preview': {
      const {job}=await chrome.storage.session.get('job');if(job&&!job.preview)await chrome.storage.session.set({previewReturn:{job,player:await state()}});
      return start([{ text: message.text }], t("Проверка голоса"), null, (await settings()).language, '', true);
    }
    case 'pause': if (await hasOffscreen()) return engine('pause'); return setState({ status: 'paused' });
    case 'resume': {
      const { job } = await chrome.storage.session.get('job'); if (!job) throw new Error(t("Сначала укажите место чтения."));
      if ((await state()).status === 'ended') { job.id=crypto.randomUUID();job.index = 0; job.done = [];job.readIds=(await state()).completedIds||[];job.startPaused=false; await chrome.storage.session.set({ job }); return engine('start', { job }); }
      job.startPaused=false;await chrome.storage.session.set({job});
      if (!(await hasOffscreen())) return engine('start', { job });
      return engine('resume');
    }
    case 'stop': {
      if (await hasOffscreen()) { await engine('stop'); await chrome.offscreen.closeDocument(); }
      await sendPage((await state()).tabId, { command: 'clear', preserveRead:true });
      await chrome.storage.session.remove('job');await chrome.storage.session.remove('previewReturn'); await setState(idle); return { ok: true };
    }
    case 'skip': {
      const delta = message.delta === -1 ? -1 : 1;
      if (await hasOffscreen()) return engine('skip', { delta });
      const { job } = await chrome.storage.session.get('job'); if (!job) throw new Error(t("Сначала укажите место чтения."));
      job.index = Math.max(0, Math.min(job.queue.length - 1, job.index + delta));job.startPaused=false; await chrome.storage.session.set({ job }); return engine('start', { job });
    }
    case 'voice-progress': {
      if(!offscreen)throw new Error(t("Недоступная команда."));
      const {voiceInstall}=await chrome.storage.session.get('voiceInstall');
      if(!voiceInstall||voiceInstall.id!==message.installId||voiceInstall.status!=='downloading')return {ok:true};
      const record={...voiceInstall,progress:Math.max(voiceInstall.progress,Math.min(100,Number(message.progress)||0)),status:['complete','error'].includes(message.status)?message.status:'downloading',error:String(message.error||'')};
      await chrome.storage.session.set({voiceInstall:record});await sendPage(record.tabId,{command:'voice-install',install:record});
      if(record.status==='complete') {
        if((await settings()).language===record.language)await applyPlayerSettings({voiceChoice:'neural:'+record.voice},record.tabId,true);
        await broadcastConfig(await settings());
        if(['ended','idle'].includes((await state()).status)&&await hasOffscreen())await chrome.offscreen.closeDocument();
      }
      return {ok:true};
    }
    case 'release-engine': {
      if (!offscreen) throw new Error(t("Недоступная команда."));
      const {job}=await chrome.storage.session.get('job');
      if(job?.id===message.jobId&&['ended','paused','error'].includes((await state()).status)&&await hasOffscreen()) await chrome.offscreen.closeDocument();
      return {ok:true};
    }
    case 'progress': {
      if (!offscreen) throw new Error(t("Недоступная команда."));
      const { job } = await chrome.storage.session.get('job'); if (!job || job.id !== message.jobId) return { ok: true };
      if (Number.isInteger(message.completedIndex) && message.completedIndex >= 0 && message.completedIndex < job.queue.length) job.done = [...new Set([...job.done, message.completedIndex])];
      job.index = Math.max(0, Math.min(job.queue.length - 1, Number(message.index) || 0));
      await chrome.storage.session.set({ job }); const item = job.queue[job.index];
      const readIds=[...new Set([...(job.readIds||[]),...completedIds(job.queue,job.done)])];
      if(Number.isInteger(message.completedIndex))await saveHistory(job,readIds);
      await setState({ status: message.status, index: job.index, text: item.text, spokenText: String(message.spokenText || ''), currentId: item.id, page: item.page, completedIds: readIds, completedCount: job.done.length, error: String(message.error || '').slice(0, 700), setup: message.setup ?? null, preparation:['translating','paused'].includes(message.status)?preparationState(message.preparation):null });
      if(job.preview&&['ended','error'].includes(message.status))await restoreAfterPreview(job.id);
      return { ok: true };
    }
    default: throw new Error(t("Неизвестная команда Reader."));
  }
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.namespace !== 'reader' || message.target !== 'background') return;
  if (['progress', 'state', 'get-settings'].includes(message.command)) handle(message, sender).then(respond).catch(error => respond({ error: error.message }));
  else { serial = serial.catch(() => {}).then(() => handle(message, sender)); serial.then(respond).catch(error => respond({ error: error.message })); }
  return true;
});
