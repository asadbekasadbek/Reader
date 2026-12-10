import { t } from './i18n.js';
import { createPiperPhonemize } from './vendor/phonemizer.js';
import { stored, put, keys, remove } from './storage.js';
import { modelPath, VOICE_CATALOG } from './core.js';
import { installedPacks, installPack, removePack, modelUrl } from './model-cache.js';
import { aiRequest } from './ai-client.js';

const PIPER_REPO = 'rhasspy/piper-voices';

export const installedVoices = async () => [...await keys('voices'),...(await installedPacks()).filter(id=>id.startsWith('mms-'))];
export async function removeVoice(id){if(!Object.hasOwn(VOICE_CATALOG,id))throw new Error(t("Неизвестный голос."));if(VOICE_CATALOG[id].provider==='mms')await removePack(id);else await remove('voices',id);}
export async function installVoice(id, progress = () => {}, signal) {
  if(VOICE_CATALOG[id]?.provider==='mms')return installPack(id,progress,signal);
  const path = modelPath(id);
  const install = () => installPiperVoice(id, path, progress, signal);
  if (globalThis.navigator?.locks) return navigator.locks.request(`reader-install-${id}`, { signal }, install);
  return install();
}
async function piperModelMetadata(path, signal) {
  const response = await fetch(`https://huggingface.co/api/models/${PIPER_REPO}/revision/main?blobs=true`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(t("Не удалось скачать голос. Повторите установку."));
  const metadata = await response.json();
  const revision = metadata?.sha;
  const files = metadata?.siblings;
  const model = Array.isArray(files) ? files.find(file => file?.rfilename === path) : undefined;
  const { size, sha256 } = model?.lfs ?? {};
  if (typeof revision !== 'string' || !/^[0-9a-f]{40}$/i.test(revision) ||
      !Number.isSafeInteger(size) || size <= 0 || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(sha256)) {
    throw new Error(t("Не удалось скачать голос. Повторите установку."));
  }
  return { url: modelUrl({ repo: PIPER_REPO, revision }, { path }), size, sha256: sha256.toLowerCase() };
}
async function installPiperVoice(id, path, progress, signal) {
  signal?.throwIfAborted();
  if (await stored('voices', id)) { progress(100); return; }
  const { url, size, sha256 } = await piperModelMetadata(path, signal);
  const configResponse = await fetch(`${url}.json`, { signal });
  if (!configResponse.ok) throw new Error(t("Не удалось загрузить настройки голоса. Проверьте интернет."));
  const config = await configResponse.json();
  if (!config?.phoneme_id_map || !config.audio?.sample_rate) throw new Error(t("Некорректная модель голоса."));
  if(!config.espeak?.voice||config.phoneme_type&&config.phoneme_type!=='espeak')throw new Error(t("Эта модель требует другого речевого движка. Выберите MMS, другой Piper или системный голос."));
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error(t("Не удалось скачать голос. Повторите установку."));
  const bytes = new Uint8Array(size);
  const reader = response.body.getReader();
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value.byteLength > size - length) {
      await reader.cancel().catch(() => {});
      throw new Error(t("Голос загружен не полностью. Повторите установку."));
    }
    bytes.set(value, length);
    length += value.byteLength;
    progress(Math.min(99, Math.round(length / size * 100)));
  }
  signal?.throwIfAborted();
  if (length !== size) throw new Error(t("Голос загружен не полностью. Повторите установку."));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const checksum = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
  signal?.throwIfAborted();
  if (checksum !== sha256) throw new Error(t("Некорректная модель голоса."));
  await put('voices', id, { model: new Blob([bytes]), config });
  progress(100);
}
export function toWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2); const view = new DataView(buffer);
  const text = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return new Blob([buffer], { type: 'audio/wav' });
}
let loaded, session, phonemizerAssets;
async function phonemeIds(text, config) {
  // espeak's main function owns process-lifetime allocations. Use a fresh
  // WASM instance per fragment; reusing callMain exhausts its fixed heap.
  phonemizerAssets ??= Promise.all(['piper_phonemize.wasm','piper_phonemize.data'].map(async name => {
    const response = await fetch(new URL('./vendor/' + name, import.meta.url));
    if (!response.ok) throw new Error(t("Не найдены локальные файлы речевого движка."));
    return response.arrayBuffer();
  }));
  const [wasm, data] = await phonemizerAssets;
  let ids;
  const module = await createPiperPhonemize({
    noInitialRun: true, noExitRuntime: true, wasmBinary: new Uint8Array(wasm),
    getPreloadedPackage() { return data.slice(0); },
    print(value) { ids = JSON.parse(value).phoneme_ids; },
    printErr(value) { console.error('Piper:', value); },
    locateFile(path) { return new URL(path.endsWith('.wasm') ? './vendor/piper_phonemize.wasm' : './vendor/piper_phonemize.data', import.meta.url).href; },
  });
  module.callMain(['-l',config.espeak.voice,'--input',JSON.stringify([{text:text.trim()}]),'--espeak_data','/espeak-ng-data']);
  if (!ids?.length) throw new Error(t("Не удалось подготовить текст для голоса."));
  return ids;
}
export async function synthesizeLocal(text, voice, speaker=0) {
  if(VOICE_CATALOG[voice]?.provider==='mms'){const result=await aiRequest('speak',{text,voice});return toWav(result.audio,result.sampleRate);}
  const ort = globalThis.ort;
  if (!ort) throw new Error(t("Речевой движок не найден. Пересоберите расширение."));
  const pack = await stored('voices', voice);
  if (!pack) throw new Error(t("Сначала нажмите «Установить естественный голос» и скачайте выбранный голос."));
  ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
  if (loaded !== voice) {
    loaded = undefined; await session?.release();
    session = await ort.InferenceSession.create(await pack.model.arrayBuffer(), { executionProviders: ['wasm'] }); loaded = voice;
  }
  const ids = await phonemeIds(text, pack.config);
  const config = pack.config;
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([config.inference.noise_scale, config.inference.length_scale, config.inference.noise_w]), [3]),
  };
  if (config.num_speakers > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(Math.max(0,Math.min(config.num_speakers-1,speaker)))]), [1]);
  const output = await session.run(feeds);
  return toWav(output.output.data, config.audio.sample_rate);
}
