import {t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText} from '../extension/i18n.js';
import { modelPath, VOICE_CATALOG } from '../extension/core.js';
import { modelUrl } from '../extension/model-cache.js';
import { createHash, webcrypto } from 'node:crypto';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import vm from'node:vm';
const source=(await readFile(new URL('../extension/neural.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace(/export /g,'').replaceAll('import.meta.url',JSON.stringify('https://reader.test/neural.js'))+'\nglobalThis.testApi={synthesizeLocal,toWav,installVoice};';
test('each fragment gets a fresh phonemizer so a second call cannot exhaust the first heap',async()=>{
  let instances=0,assets=0,sessions=0;const pack={model:new Blob(['onnx']),config:{espeak:{voice:'ru'},inference:{noise_scale:.6,length_scale:1,noise_w:.8},audio:{sample_rate:22050},num_speakers:1}};
  class Tensor{constructor(type,data,dims){this.type=type;this.data=data;this.dims=dims;}}
  const context={t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText,VOICE_CATALOG,Blob,URL,Uint8Array,Float32Array,BigInt64Array,BigInt,ArrayBuffer,DataView,console,stored:async()=>pack,keys:async()=>[],put:async()=>{},fetch:async()=>{assets++;return{ok:true,arrayBuffer:async()=>new ArrayBuffer(8)};},createPiperPhonemize:async options=>{instances++;let called=false;return{callMain(){assert.equal(called,false,'do not call espeak main twice on one heap');called=true;options.print(JSON.stringify({phoneme_ids:[1,2,3]}));}};},ort:{env:{wasm:{}},Tensor,InferenceSession:{async create(){sessions++;return{async run(){return{output:{data:new Float32Array([-.5,0,.5])}};},async release(){}};}}}};
  vm.runInNewContext(source,context);for(const text of['first','second','third']){const wav=await context.testApi.synthesizeLocal(text,'ru_RU-irina-medium');assert.equal(wav.size,50);}assert.equal(instances,3);assert.equal(assets,2,'local wasm/data are read once');assert.equal(sessions,1,'ONNX model session is reusable');
});
test('WAV output has a valid mono PCM header and clamps samples',async()=>{
  const context={t,setLocale,localizePage,uiLanguages,preparationText,languageName,voiceName,errorText,VOICE_CATALOG,Blob,URL,console,keys:async()=>[],stored:async()=>{},put:async()=>{}};vm.runInNewContext(source,context);const wav=context.testApi.toWav(new Float32Array([-2,0,2]),22050),data=new DataView(await wav.arrayBuffer());assert.equal(data.getUint32(24,true),22050);assert.equal(data.getUint16(22,true),1);assert.equal(data.getUint32(40,true),6);assert.equal(data.getInt16(44,true),-32767);assert.equal(data.getInt16(48,true),32767);
});
const voice = 'ru_RU-irina-medium';
const modelBytes = Uint8Array.of(1, 2, 3, 4);
const compatibleConfig = { espeak: { voice: 'ru' }, phoneme_id_map: {}, audio: { sample_rate: 22050 } };

function piperInstall({ config = compatibleConfig, download = modelBytes, installed = null } = {}) {
  const path = modelPath(voice);
  const revision = 'a'.repeat(40);
  const model = `https://huggingface.co/rhasspy/piper-voices/resolve/${revision}/${path}`;
  const info = 'https://huggingface.co/api/models/rhasspy/piper-voices/revision/main?blobs=true';
  const requests = [];
  const writes = [];
  const context = {
    t, modelPath, modelUrl, VOICE_CATALOG, Blob, crypto: webcrypto,
    stored: async () => installed,
    put: async (...record) => { writes.push(record); },
    async fetch(url, options) {
      requests.push(url);
      if (url === info) {
        assert.equal(options.cache, 'no-store');
        const lfs = { size: modelBytes.length, sha256: createHash('sha256').update(modelBytes).digest('hex') };
        return Response.json({ sha: revision, siblings: [{ rfilename: path, lfs }] });
      }
      if (url === `${model}.json`) return Response.json(config);
      assert.equal(url, model);
      return new Response(download);
    },
  };
  vm.runInNewContext(source, context);
  return { requests, writes, urls: [info, `${model}.json`, model], install: progress => context.testApi.installVoice(voice, progress) };
}

test('Piper installs the current model using matching config and weights from one revision', async () => {
  const { install, requests, writes, urls } = piperInstall();
  const progress = [];
  await install(value => progress.push(value));
  assert.deepEqual(requests, urls);
  assert.deepEqual(progress, [99, 100]);
  assert.equal(writes.length, 1);
  const [store, id, record] = writes[0];
  assert.equal(store, 'voices');
  assert.equal(id, voice);
  assert.deepEqual(record.config, compatibleConfig);
  assert.deepEqual(new Uint8Array(await record.model.arrayBuffer()), modelBytes);
});

test('Piper refuses unsupported language processors before downloading large weights', async () => {
  const { install, requests, writes, urls } = piperInstall({ config: { ...compatibleConfig, phoneme_type: 'japanese' } });
  await assert.rejects(install(), /другого речевого движка/);
  assert.deepEqual(requests, urls.slice(0, 2));
  assert.equal(writes.length, 0);
});

test('Piper refuses incomplete weights even if the response advertises success', async () => {
  const { install, writes } = piperInstall({ download: modelBytes.subarray(0, 3) });
  await assert.rejects(install(), /не полностью/);
  assert.equal(writes.length, 0);
});

test('Piper rejects changed weights of the correct length', async () => {
  const { install, writes } = piperInstall({ download: Uint8Array.of(1, 2, 3, 5) });
  await assert.rejects(install(), /Некорректная модель голоса/);
  assert.equal(writes.length, 0);
});

test('Piper keeps previously installed voices available without contacting Hugging Face', async () => {
  const { install, requests, writes } = piperInstall({ installed: { model: new Blob([modelBytes]), config: compatibleConfig } });
  const progress = [];
  await install(value => progress.push(value));
  assert.deepEqual(progress, [100]);
  assert.deepEqual(requests, []);
  assert.deepEqual(writes, []);
});
