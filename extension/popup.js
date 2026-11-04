import { t, setLocale, localizePage, uiLanguages, preparationText, errorText } from './i18n.js';
import { savePdf } from './storage.js';
const $ = id => document.getElementById(id);
const send = data => chrome.runtime.sendMessage({ namespace: 'reader', target: 'background', ...data });
let LANGUAGES=uiLanguages();
let player = {}, config, lastPlayerError='', floatingBusy=false, refreshVersion=0, errorSource='';
let cachedVoices, voicesPending=false;
function showError(text) { errorSource=String(text||'');$('error').textContent=errorText(errorSource);$('error').title=errorText(errorSource); $('error').hidden = !text; }
async function action(data, close = false) {
  showError('');
  try { const result = await send(data); if (result?.error) throw new Error(result.error); if (close) window.close(); else await refresh(); }
  catch (error) { showError(error.message); }
}
async function refresh(refreshVoices=true) {
  const version=++refreshVersion;
  // Keep invalidation until a current refresh applies it, including overlapping player updates.
  if(refreshVoices)voicesPending=true;
  let [result,voices] = await Promise.all([send({ command: 'state' }),voicesPending||!cachedVoices?send({command:'voice-config'}):null]); if (result?.error) throw new Error(result.error);if(voices?.error)throw new Error(voices.error);
  if(version!==refreshVersion)return;
  const settingsChanged=JSON.stringify(config)!==JSON.stringify(result.settings);
  if(!voices&&settingsChanged){
    voicesPending=true;voices=await send({command:'voice-config'});
    if(voices?.error)throw new Error(voices.error);if(version!==refreshVersion)return;
  }
  if(voices){cachedVoices=voices.config;voicesPending=false;}
  config = result.settings; player = result.player;
  if(voices||settingsChanged)renderSettings();
  renderPlayer();
}
function renderSettings() {
  setLocale(config.uiLanguage);localizePage(document);LANGUAGES=uiLanguages();if(errorSource)showError(errorSource);
  $('ui-language').value=config.uiLanguage||'ru';$('language').replaceChildren(...LANGUAGES.map(item=>new Option(item.name,item.code)));
  renderFloating(floatingBusy?$('floating').checked:Boolean(cachedVoices.floating));
  $('language').value = config.language;$('translation-engine').value=config.translationEngine||'auto';
  const language = LANGUAGES.find(item => item.code === config.language);
  const installed=language.models.some(([id])=>cachedVoices.installedVoices?.includes(id));
  $('install-voice').textContent = installed?t("Настройки голоса →"):language.models.length?t("↓ Установить и настроить голос"):t("Выбрать голос в настройках →");
}
function renderPlayer() {
  $('player').hidden = player.status === 'idle';
  $('play-status').textContent = ({ loading: t("Подготовка…"), translating: t("Переводим на устройстве…"), synthesizing: t("Готовим естественный голос…"), playing: t("Сейчас звучит"), paused: t("На паузе"), ended: t("Прочитано"), error: player.setup?t("Нужна настройка"):t("Чтение прервано") })[player.status] ?? '';
  if(player.preparation)$('play-status').textContent=(player.status==='paused'?t("Пауза · "):'')+preparationText(player.preparation);
  $('title').textContent = player.title; $('current-text').textContent = player.text; $('spoken-text').textContent = player.spokenText !== player.text ? player.spokenText : '';
  $('counter').textContent = `${Math.min(player.index + 1, player.total)} / ${player.total}`;
  const progress = Math.round(player.completedCount / Math.max(1, player.total) * 100);
  $('progress').style.width = `${progress}%`; $('progress').parentElement.setAttribute('aria-valuenow', String(progress));
  const running = ['playing', 'loading', 'translating', 'synthesizing'].includes(player.status);
  $('toggle').textContent = running ? 'Ⅱ' : '▶'; $('toggle').setAttribute('aria-label', running ? t("Пауза") : t("Продолжить"));
  $('previous').disabled = player.index === 0; $('next').disabled = player.index >= player.total - 1;
  $('translation-setup').hidden = !player.setup;
  if(player.error)showError(player.error);else if(lastPlayerError&&errorSource===lastPlayerError&&$('error').textContent===errorText(lastPlayerError))showError('');lastPlayerError=player.error||'';
}
function renderFloating(enabled) {
  $('floating').checked=enabled;$('floating').disabled=floatingBusy;
  $('floating-state').textContent=enabled?t("включена"):t("выключена");
}
$('floating').onchange=async()=>{
  if(floatingBusy)return;
  const enabled=$('floating').checked;let failure='';floatingBusy=true;renderFloating(enabled);showError('');
  try {
    // Request directly from the user's switch gesture, before other awaits.
    if(enabled&&!await chrome.permissions.request({origins:['http://*/*','https://*/*']})){
      renderFloating(false);failure=t("Chrome не предоставил доступ к сайтам. Кнопка у выделения остаётся выключенной.");return;
    }
    const response=await send({command:'set-floating',enabled});if(response?.error)throw new Error(response.error);
    if(!enabled)await chrome.permissions.remove({origins:['http://*/*','https://*/*']});
  } catch(error) { failure=error.message; }
  finally { floatingBusy=false;await refresh().catch(error=>{failure=error.message;});$('floating').disabled=false;if(failure)showError(failure); }
};
$('ui-language').onchange=()=>action({command:'ui-language',language:$('ui-language').value});
$('settings').onclick = () => chrome.runtime.openOptionsPage();
$('install-voice').onclick = () => chrome.runtime.openOptionsPage();
$('prepare').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL(`options.html?source=${encodeURIComponent(player.setup.source)}&target=${encodeURIComponent(player.setup.target)}#translation`) });
for(const[id,key]of[['language','language'],['translation-engine','translationEngine']])$(id).onchange=()=>action({command:'player-settings',[key]:$(id).value,tabId:player.tabId});
$('pick').onclick = () => action({ command: 'page', mode: 'smart' }, true);
$('pdf').onclick = () => $('pdf-input').click();
$('pdf-input').onchange = async () => {
  const file = $('pdf-input').files[0]; if (!file) return;
  $('pdf').disabled = true; $('pdf').textContent = t("Открываем PDF…");
  try { const id = await savePdf(file); await send({ command: 'stop' }); await chrome.tabs.create({ url: chrome.runtime.getURL(`reader.html?id=${encodeURIComponent(id)}`) }); window.close(); }
  catch (error) { showError(error.message); $('pdf').disabled = false; $('pdf').textContent = t("↑ Загрузить PDF"); }
};
$('toggle').onclick = () => action({ command: ['playing', 'loading', 'translating', 'synthesizing'].includes(player.status) ? 'pause' : 'resume' });
$('stop').onclick = () => action({ command: 'stop' });
$('previous').onclick = () => action({ command: 'skip', delta: -1 }); $('next').onclick = () => action({ command: 'skip', delta: 1 });
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'session' || area === 'local') void refresh(area==='local'||Boolean(changes.voiceInstall)).catch(error => showError(error.message)); });
chrome.runtime.onMessage?.addListener(message=>{if(message?.namespace==='reader'&&message.target==='popup'&&message.command==='config-updated')void refresh().catch(error=>showError(error.message));});
for(const event of [chrome.permissions.onAdded,chrome.permissions.onRemoved])event?.addListener(()=>{void refresh().catch(error=>showError(error.message));});
void refresh().catch(error => showError(error.message));
