import { t, setLocale } from './i18n.js';
import { synthesizeLocal, installVoice, installedVoices } from './neural.js';
import { LocalTranslation } from './translation.js';
import { baseLanguage, findLanguage, matchesVoiceLanguage } from './core.js';
import { disposeAI } from './ai-client.js';
const audio = new Audio();
let job, translator, spokenText = '', objectUrl, generation = 0, playRequest = 0, paused = false, utterance, cleanup;
let activeInstalls=0;
let translating, inference = Promise.resolve(), updates = Promise.resolve();
function update(status, extra = {}) {
  const currentJob=job,token=generation;
  const message={namespace:'reader',target:'background',command:'progress',jobId:currentJob?.id,index:currentJob?.index??0,spokenText,status,...extra};
  // A late download notification must not overwrite a newer pause or playback.
  updates=updates.catch(()=>{}).then(()=>{if(job===currentJob&&token===generation)return chrome.runtime.sendMessage(message);});
  return updates;
}
function scheduleCleanup(delay) {
  clearTimeout(cleanup);
  cleanup=setTimeout(()=>{ if(activeInstalls||translator?.preparing){scheduleCleanup(delay);return;}void chrome.runtime.sendMessage({namespace:'reader',target:'background',command:'release-engine',jobId:job?.id}).catch(()=>{}); },delay);
}
function release() { playRequest++; audio.pause(); audio.removeAttribute('src'); audio.load(); if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = undefined; }
function cancel() { generation++; speechSynthesis.cancel(); speechSynthesis.resume(); utterance = undefined; release(); }
async function playAudio(token) {
  const request=++playRequest,currentJob=job;
  const current=()=>token===generation&&request===playRequest&&job===currentJob;
  try {
    await audio.play();
    if(current()&&!paused)await update('playing');
  }catch(error){
    // pause(), load(), or a newer play request may settle this promise later.
    // Only the latest request is allowed to change the player state.
    if(!current())return;
    if(paused||error.name==='AbortError') {paused=true;await update('paused');}
    else await update('error',{error:error.name==='NotAllowedError'?t("Chrome не разрешил запуск звука. Нажмите «Продолжить»."):t("Не удалось запустить звук. Нажмите «Продолжить»."),setup:null});
    scheduleCleanup(120000);
  }
}
async function initialize(currentJob) {
  translator?.destroy();setLocale(currentJob.settings.uiLanguage);
  const config = currentJob.preview ? { ...currentJob.settings, sourceLanguage: currentJob.settings.language } : currentJob.settings;
  let last='';
  const local = new LocalTranslation(config, currentJob.languageHint,(progress,details)=>{
    if(job!==currentJob||translator!==local)return;
    const key=details.engine+':'+progress;if(key===last)return;last=key;
    void update(paused?'paused':'translating',{preparation:{...details,progress}}).catch(()=>{});
  },{allowDownload:true});
  translator = local;
  await local.initialize(currentJob.queue.slice(currentJob.index, currentJob.index + 12).map(item => item.text).join(' '));
  return local;
}
async function finished(token) {
  if (token !== generation || !job || paused) return;
  const activeJob = job, completedIndex = job.index;
  if (job.index + 1 >= job.queue.length) {
    release(); await update('ended', { completedIndex });
    if (token === generation && job === activeJob) scheduleCleanup(60000);
    return;
  }
  await update('playing', { completedIndex }); if (token !== generation || job !== activeJob) return; job.index++; void playChunk();
}
async function systemSpeak(text, token, localOnly=false) {
  let voices = speechSynthesis.getVoices();
  if (!voices.length) voices = await new Promise(resolve => {
    const timer = setTimeout(() => { speechSynthesis.removeEventListener('voiceschanged', changed); resolve(speechSynthesis.getVoices()); }, 1500);
    function changed() { clearTimeout(timer); speechSynthesis.removeEventListener('voiceschanged', changed); resolve(speechSynthesis.getVoices()); }
    speechSynthesis.addEventListener('voiceschanged', changed);
  });
  if (token !== generation) return;
  if(localOnly)voices=voices.filter(item=>item.localService!==false);
  const config = job.settings;
  const voice = voices.find(item => item.voiceURI === config.systemVoice && matchesVoiceLanguage(item.lang,config.language)) ?? voices.find(item => matchesVoiceLanguage(item.lang,config.language));
  if (!voice) throw new Error(t("Для этого языка пока нет установленного голоса. Откройте настройки: установите Piper или MMS, выберите другой системный голос или язык."));
  utterance = new SpeechSynthesisUtterance(text); utterance.voice = voice; utterance.lang = config.language; utterance.rate = config.rate;
  utterance.onend = () => { void finished(token); };
  utterance.onerror = event => { if (token === generation && !['canceled', 'interrupted'].includes(event.error)) void update('error', { error: t("Голос прерван. Попробуйте установить локальный нейронный голос.") }); };
  speechSynthesis.speak(utterance);
  if (paused) { speechSynthesis.pause(); await update('paused'); } else await update('playing');
}
async function playChunk() {
  cancel(); clearTimeout(cleanup);
  const token = generation, currentJob = job;
  if (!currentJob?.queue[currentJob.index]) return;
  try {
    await update('translating');
    const local = await translating;
    if (token !== generation) return;
    await update(paused?'paused':'translating');
    if (token !== generation || paused) return;
    spokenText = await local.translate(currentJob.queue[currentJob.index].text);
    if (token !== generation) return;
    if (paused) { await update('paused'); return; }
    if (currentJob.settings.engine === 'system') { await systemSpeak(spokenText, token); return; }
    await update('synthesizing');
    // Piper owns one WASM session; finish any cancelled inference before reusing it.
    const result = inference.catch(() => {}).then(async()=>{
      if(token!==generation)return null;
      if(currentJob.settings.engine!=='auto')return{blob:await synthesizeLocal(spokenText,currentJob.settings.voice,currentJob.settings.speaker)};
      const installed=await installedVoices(),language=findLanguage(currentJob.settings.language);
      const choices=[currentJob.settings.voice,...(language?.models||[]).map(([id])=>id)].filter((id,index,all)=>installed.includes(id)&&all.indexOf(id)===index);
      for(const voice of choices){if(token!==generation)return null;try{return{blob:await synthesizeLocal(spokenText,voice,currentJob.settings.speaker)};}catch{}}
      return{system:true};
    });
    inference = result;
    const output = await result;
    if (token !== generation || !output) return;
    if(output.system){await systemSpeak(spokenText,token,true);return;}
    const blob=output.blob;
    objectUrl = URL.createObjectURL(blob); audio.src = objectUrl; audio.playbackRate = currentJob.settings.rate; audio.preservesPitch = true;
    audio.onended = () => { if (audio.ended) void finished(token); };
    if (paused) { await update('paused'); return; }
    await playAudio(token);
  } catch (error) {
    if (token !== generation) return;
    await update('error', { error: error.message, setup: error.name === 'SetupRequired' ? { source: error.source, target: error.target } : null }); scheduleCleanup(120000);
  }
}
audio.addEventListener('error', () => { if (audio.getAttribute('src')) void update('error', { error: t("Не удалось воспроизвести аудио. Нажмите «Продолжить».") }); });
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.namespace !== 'reader' || message.target !== 'offscreen' || sender.id !== chrome.runtime.id) return;
  (async () => {
    switch (message.command) {
      case 'locale': {const locale=setLocale(message.locale);if(job)job.settings.uiLanguage=locale;return {ok:true};}
      case 'start':
        cancel(); translator?.destroy();translator=undefined;translating=undefined;
        job = message.job; paused = Boolean(job.startPaused); spokenText = '';
        if(paused){void update('paused').catch(()=>{});scheduleCleanup(120000);}
        else{translating = initialize(job); translating.catch(() => {}); void playChunk();}break;
      case 'install-voice': {
        clearTimeout(cleanup);activeInstalls++;let last=-1;
        const record=message.install;
        const notify=(status,progress,error='')=>chrome.runtime.sendMessage({namespace:'reader',target:'background',command:'voice-progress',installId:record.id,status,progress,error}).catch(()=>{});
        void installVoice(record.voice,percent=>{if(percent!==last){last=percent;void notify('downloading',percent);}}).then(()=>notify('complete',100)).catch(error=>notify('error',last,error.message)).finally(()=>{activeInstalls--;if(paused)scheduleCleanup(120000);});
        break;
      }
      case 'pause': paused = true; playRequest++; audio.pause(); speechSynthesis.pause(); await update('paused'); scheduleCleanup(120000); break;
      case 'resume':
        clearTimeout(cleanup); paused = false;
        if (utterance && speechSynthesis.paused) { speechSynthesis.resume(); await update('playing'); }
        else if (audio.getAttribute('src') && !audio.ended && !audio.error) { void playAudio(generation); }
        else { if(!translator?.preparing){translating = initialize(job); translating.catch(() => {});}void playChunk(); }
        break;
      case 'stop': cancel(); clearTimeout(cleanup); translator?.destroy(); translator = undefined; disposeAI();job = undefined; break;
      case 'skip': if (job) { job.index = Math.max(0, Math.min(job.queue.length - 1, job.index + message.delta)); paused = false; void playChunk(); } break;
      default: throw new Error(t("Неизвестная команда плеера."));
    }
    return { ok: true };
  })().then(respond).catch(error => respond({ error: error.message })); return true;
});
