import { t, languageName } from './i18n.js';
import { baseLanguage, findLanguage, LANGUAGES } from './core.js';
import { hasPack, installPack } from './model-cache.js';
import { AI_PACKS } from './catalog.js';
import { aiRequest } from './ai-client.js';

export class SetupRequired extends Error {
  constructor(message, source, target) {
    super(message); this.name = 'SetupRequired'; this.source = source; this.target = target;
  }
}

// Chrome emits a console warning even for an availability check on an
// unsupported language. Only probe its documented languages (checked 2026-11-04).
// https://developer.chrome.com/docs/ai/translator-api#supported_languages
const CHROME_LANGUAGES = new Set('ar bg bn cs da de el en es fi fr he hi hr hu id it ja kn ko lt mr nl no pl pt ro ru sk sl sv ta te th tr uk vi zh zh-Hant'.split(' '));
export function chromeLanguage(value) {
  const code = findLanguage(value)?.code || String(value || '');
  let base = baseLanguage(code);
  if (base === 'nb') base = 'no';
  if (base === 'zh' && /(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/i.test(String(value).replaceAll('_', '-') + '-' + code)) return 'zh-Hant';
  return CHROME_LANGUAGES.has(base) ? base : '';
}
function pair(source, target) {
  const from = findLanguage(source), to = findLanguage(target);
  return { from, to, same: from?.nllb && to?.nllb ? from.nllb === to.nllb : baseLanguage(source) === baseLanguage(target), supported: Boolean(from?.nllb && to?.nllb) };
}
async function chromeAvailability(source, target, api = globalThis.Translator) {
  const from = chromeLanguage(source), to = chromeLanguage(target);
  if (!api || !from || !to || from === to) return 'unavailable';
  try {
    const status = await api.availability({ sourceLanguage: from, targetLanguage: to });
    return ['available', 'downloadable', 'downloading'].includes(status) ? status : 'unavailable';
  } catch { return 'unavailable'; }
}
function destroyTranslator(translator) { try { translator?.destroy(); } catch {} }
function chromeSetup(source, target, interrupted = false) {
  const names = `${languageName(source) || source} → ${languageName(target) || target}`;
  return new SetupRequired(
    t("{p0} Выберите NLLB-200 в настройках перевода и установите модель, если она ещё не установлена.",{p0:interrupted ? t("Перевод Chrome прерван.") : t("Chrome не поддерживает или не может запустить перевод {p0}.",{p0:names})}),
    source, target,
  );
}

export async function translationPlan(source, target, engine = 'auto') {
  const p = pair(source, target);
  if (p.same) return { engine: 'none', installed: true, bytes: 0 };
  // Explicit NLLB must never call Chrome, including during availability checks.
  if (engine === 'nllb') return { engine: 'nllb', installed: p.supported && await hasPack('nllb'), supported: p.supported, bytes: AI_PACKS.nllb.bytes };
  const chrome = await chromeAvailability(source, target);
  if (engine === 'chrome') return { engine: 'chrome', installed: chrome === 'available', supported: chrome !== 'unavailable', bytes: null };
  if (chrome === 'available') return { engine: 'chrome', installed: true, supported: true, bytes: null };
  const nllb = p.supported && await hasPack('nllb');
  if (nllb) return { engine: 'nllb', installed: true, supported: true, bytes: AI_PACKS.nllb.bytes };
  if (chrome !== 'unavailable') return { engine: 'chrome', installed: false, supported: true, bytes: null };
  return { engine: 'nllb', installed: false, supported: p.supported, bytes: AI_PACKS.nllb.bytes };
}
export async function isTranslationInstalled(source, target, _autoDetect = false, engine = 'auto') {
  return (await translationPlan(source, target, engine)).installed;
}
export async function createTranslator(source, target, onProgress = () => {}, allowDownload = false, api = globalThis.Translator, signal) {
  if (pair(source, target).same) return null;
  signal?.throwIfAborted();
  const status = await chromeAvailability(source, target, api);
  if (status === 'unavailable') throw chromeSetup(source, target);
  if (status !== 'available' && !allowDownload) throw new SetupRequired(t("Один раз установите перевод для этой пары языков в настройках Reader."), source, target);
  try {
    return await api.create({
      sourceLanguage: chromeLanguage(source), targetLanguage: chromeLanguage(target), signal,
      monitor(monitor) { monitor.addEventListener('downloadprogress', event => onProgress(Math.round(event.loaded * 100))); },
    });
  } catch (error) {
    if (error.name === 'AbortError' || signal?.aborted) throw error;
    throw chromeSetup(source, target);
  }
}
export async function createDetector(onProgress = () => {}, allowDownload = false, api = globalThis.LanguageDetector, signal) {
  if (!api) return null;
  const status = await api.availability();
  if (status === 'unavailable' || status !== 'available' && !allowDownload) return null;
  return api.create({ signal, monitor(monitor) { monitor.addEventListener('downloadprogress', event => onProgress(Math.round(event.loaded * 100))); } });
}
export async function detectSource(sample, hint = '') {
  const detector = await createDetector().catch(() => null);
  if (detector) {
    try {
      const result = await detector.detect(sample.slice(0, 4000));
      if (result[0]?.detectedLanguage && result[0].confidence >= .35) return findLanguage(result[0].detectedLanguage)?.code || result[0].detectedLanguage;
    } catch {} finally { destroyTranslator(detector); }
  }
  if (sample.trim().length < 30 && hint) return findLanguage(hint)?.code || hint;
  const { franc } = await import('./vendor/language-detect.js');
  const iso = franc(sample.slice(0, 4000), { minLength: 15 }), aliases = { cmn: 'zh', pes: 'fa', arb: 'ar', zsm: 'ms' };
  return LANGUAGES.find(item => item.iso3 === iso)?.code || findLanguage(aliases[iso] || iso)?.code || findLanguage(hint)?.code || '';
}
export function translationChunks(text) {
  const result = []; let chars = Array.from(text);
  while (chars.length) {
    let end = Math.min(220, chars.length);
    if (end < chars.length) {
      const first = chars.slice(0, end).join(''), boundary = Math.max(first.lastIndexOf('. '), first.lastIndexOf('! '), first.lastIndexOf('? '), first.lastIndexOf(' '));
      if (boundary > 70) end = Array.from(first.slice(0, boundary + 1)).length;
    }
    result.push(chars.slice(0, end).join('')); chars = chars.slice(end);
  }
  return result.filter(x => x.trim());
}
export class LocalTranslation {
  constructor({ sourceLanguage = 'auto', language, translationEngine = 'auto' }, hint = '', onProgress = () => {}, { allowDownload = false } = {}) {
    this.source = sourceLanguage; this.target = language; this.hint = hint; this.engine = translationEngine; this.onProgress = onProgress; this.allowDownload = allowDownload;
    this.cache = new Map(); this.controller = new AbortController(); this.preparing = false;
  }
  check() { this.controller.signal.throwIfAborted(); }
  progress(engine, percent) {
    if (this.controller.signal.aborted) return;
    this.onProgress(Math.max(0, Math.min(100, Math.round(percent))), { engine, bytes: engine === 'nllb' ? AI_PACKS.nllb.bytes : null });
  }
  async useNllb() {
    this.check();
    if (!pair(this.source, this.target).supported) throw new SetupRequired(t("Для этих языков пока нет локального перевода. Выберите другой язык озвучки."), this.source, this.target);
    const installed = await hasPack('nllb'); this.check();
    if (!installed) {
      if (!this.allowDownload) throw new SetupRequired(t("Установите NLLB-200 в настройках перевода."), this.source, this.target);
      this.preparing = true;
      try {
        this.progress('nllb', 0);
        await installPack('nllb', percent => this.progress('nllb', percent), this.controller.signal);
        this.check();
      } catch (error) {
        this.check();
        if (error.name === 'AbortError') throw error;
        throw new Error(error.name === 'QuotaExceededError' ? t("Не хватает места для перевода. Освободите место на устройстве и нажмите «Продолжить».") : t("Не удалось загрузить перевод. Проверьте интернет и нажмите «Продолжить» — загрузка продолжится."));
      } finally { this.preparing = false; }
    }
    this.provider = 'nllb';
  }
  async initialize(sample) {
    this.check();
    if (this.source === 'auto') this.source = await detectSource(sample, this.hint);
    this.check();
    if (!this.source) throw new SetupRequired(t("Укажите язык оригинала в настройках Reader: не удалось уверенно определить его автоматически."), 'en', this.target);
    const p = pair(this.source, this.target); this.source = findLanguage(this.source)?.code || this.source;
    if (p.same) { this.provider = 'none'; return; }
    const plan = await translationPlan(this.source, this.target, this.engine); this.check();
    if (!plan.supported) {
      if (plan.engine === 'chrome') throw chromeSetup(this.source, this.target);
      throw new SetupRequired(t("Для этих языков пока нет локального перевода. Выберите другой язык озвучки."), this.source, this.target);
    }
    if (plan.engine === 'nllb') { await this.useNllb(); return; }
    this.preparing = !plan.installed && this.allowDownload;
    try {
      if (this.preparing) this.progress('chrome', 0);
      const translator = await createTranslator(this.source, this.target, percent => this.progress('chrome', percent), this.allowDownload, globalThis.Translator, this.controller.signal);
      if (this.controller.signal.aborted) { destroyTranslator(translator); this.check(); }
      this.translator = translator; this.provider = 'chrome';
    } catch (error) {
      this.check();
      if (error.name === 'AbortError') throw error;
      if (this.engine === 'auto' && p.supported) await this.useNllb();
      else throw error;
    } finally { this.preparing = false; }
  }
  async nllb(text) {
    const p = pair(this.source, this.target);
    if (!p.supported) throw new Error(t("NLLB-200 не поддерживает выбранную языковую пару."));
    const parts = [];
    for (const part of translationChunks(text)) {
      this.check();
      const output = await aiRequest('translate', { text: part, source: p.from.nllb, target: p.to.nllb }); this.check(); parts.push(output.text);
    }
    return parts.join(' ');
  }
  async translate(text) {
    this.check();
    if (this.provider === 'none') return text;
    if (!this.cache.has(text)) this.cache.set(text, (async () => {
      if (this.provider === 'nllb') return this.nllb(text);
      try { const translated = await this.translator.translate(text); this.check(); return translated; }
      catch (error) {
        this.check();
        if (error.name === 'AbortError') throw error;
        if (this.engine === 'auto' && pair(this.source, this.target).supported) {
          destroyTranslator(this.translator); this.translator = undefined; await this.useNllb(); return this.nllb(text);
        }
        throw chromeSetup(this.source, this.target, true);
      }
    })());
    try {
      const translated = await this.cache.get(text); this.check();
      if (!translated?.trim()) throw new Error(t("Локальный переводчик вернул пустой текст."));
      return translated;
    } catch (error) { this.cache.delete(text); throw error; }
  }
  destroy() { this.controller.abort(); this.preparing = false; destroyTranslator(this.translator); this.cache.clear(); }
}
export async function installTranslation(source, target, progress = () => {}, engine = 'auto', signal) {
  const plan = await translationPlan(source, target, engine);
  if (plan.engine === 'none') return;
  if (!plan.supported) throw chromeSetup(source, target);
  if (plan.engine === 'nllb') return installPack('nllb', progress, signal);
  const translator = await createTranslator(source, target, progress, true, globalThis.Translator, signal);
  destroyTranslator(translator);
  // Language detection already has a bundled local fallback. Do not make a
  // successful translation installation depend on a separate Chrome AI model.
}
