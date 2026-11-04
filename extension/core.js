import { t, normalizeLocale } from './i18n.js';
import { LANGUAGE_CATALOG, VOICE_CATALOG } from './catalog.js';
export { VOICE_CATALOG };
export const LANGUAGES = LANGUAGE_CATALOG;
export const DEFAULT_SETTINGS = { uiLanguage: 'ru', language: 'ru-RU', sourceLanguage: 'auto', translationEngine: 'auto', engine: 'system', voice: 'ru_RU-irina-medium', systemVoice: '', speaker: 0, rate: 1, floating: false };
export const MAX_TEXT = 500000;
export function baseLanguage(value) { return String(value || '').replace('_', '-').split('-')[0].toLowerCase(); }
export function findLanguage(value) { if(!value||value==='auto')return undefined;const aliases={no:'nb',cmn:'zh',uzb:'uz',ara:'ar',fas:'fa',msa:'ms'},base=baseLanguage(value);return LANGUAGES.find(item=>item.code===value||item.nllb===value||item.iso3===value)||LANGUAGES.find(item=>baseLanguage(item.code)===(aliases[base]||base)); }
export function matchesVoiceLanguage(locale,language){const voice=String(locale).replaceAll('_','-').toLowerCase(),target=baseLanguage(language);if(target==='yue')return voice.startsWith('yue')||voice.startsWith('zh-hk');if(target==='zh'&&voice.startsWith('zh-hk'))return false;const base=baseLanguage(voice);return(base==='no'?'nb':base)===(target==='no'?'nb':target);}
export function cleanText(text) { return String(text ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/\s+/g, ' ').trim(); }
export function validateSettings(value = {}) {
  const language = LANGUAGES.find(item => item.code === value.language) ?? LANGUAGES[0];
  const voice=language.models.some(([id])=>id===value.voice)?value.voice:language.models[0]?.[0]||'';
  return {
    uiLanguage: normalizeLocale(value.uiLanguage),
    language: language.code,
    sourceLanguage: value.sourceLanguage==='auto'?'auto':findLanguage(value.sourceLanguage)?.code||'auto',
    translationEngine: ['auto','chrome','nllb'].includes(value.translationEngine)?value.translationEngine:'auto',
    engine: ['neural','system','auto'].includes(value.engine)?value.engine:'system',
    voice,
    speaker: Math.max(0,Math.min((VOICE_CATALOG[voice]?.speakers||1)-1,Math.floor(Number(value.speaker)||0))),
    systemVoice: typeof value.systemVoice === 'string' ? value.systemVoice.slice(0, 300) : '',
    rate: Math.min(2, Math.max(0.5, Number(value.rate) || 1)), floating: value.floating === true,
  };
}
export function makeQueue(segments) {
  if (!Array.isArray(segments)) throw new Error(t("Не удалось получить текст."));
  const queue = []; let total = 0;
  for (const segment of segments) {
    let rest = cleanText(segment?.text); total += rest.length;
    if (total > MAX_TEXT) throw new Error(t("Текст длиннее 500 000 символов. Выберите меньшую часть."));
    const id = typeof segment?.id === 'string' ? segment.id.slice(0, 80) : '';
    while (rest) {
      let end = Math.min(600, rest.length);
      if (end < rest.length) {
        const sentence = [...rest.slice(0, end).matchAll(/[.!?。！？](?:[”»"']?)(?=\s)/gu)].at(-1);
        const word = rest.lastIndexOf(' ', end);
        if (sentence && sentence.index > 150) end = sentence.index + sentence[0].length;
        else if (word > 150) end = word;
        if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
      }
      queue.push({ text: rest.slice(0, end).trim(), id, page: Number.isInteger(segment?.page) ? segment.page : undefined });
      rest = rest.slice(end).trim();
    }
  }
  if (!queue.length) throw new Error(t("Не найден текст. Укажите абзац или откройте PDF с текстовым слоем."));
  return queue;
}
export function completedIds(queue, completed) {
  const done=new Set(completed), status=new Map();
  queue.forEach((item,index)=>{if(item.id)status.set(item.id,(status.get(item.id)??true)&&done.has(index));});
  return [...status].filter(([,read])=>read).map(([id])=>id);
}
export const MODEL_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
export function modelPath(id) {
  const voice=Object.hasOwn(VOICE_CATALOG,id)?VOICE_CATALOG[id]:null;
  if(voice?.provider!=='piper')throw new Error(t("Неизвестный голос Piper."));
  return voice.path;
}
