import { readdir, readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { buildI18n } from './build-i18n.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'extension');
await buildI18n(root);
const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
// Bundle every executable and WASM asset locally: MV3 never loads remote code.
const vendor = join(source, 'vendor');
await mkdir(vendor, {recursive:true});
const aiVendor=join(vendor,'transformers');await mkdir(aiVendor,{recursive:true});
await build({stdin:{contents:"export {pipeline,env,AutoTokenizer,VitsModel} from '@huggingface/transformers';",resolveDir:root},bundle:true,format:'esm',platform:'browser',splitting:true,minify:true,outdir:aiVendor,entryNames:'runtime'});
for(const name of ['ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'])await copyFile(join(root,'node_modules/@huggingface/transformers/dist',name),join(aiVendor,name));
await build({stdin:{contents:"export {franc} from 'franc';",resolveDir:root},bundle:true,format:'esm',platform:'browser',minify:true,outfile:join(vendor,'language-detect.js')});
const piperDist=join(root,'node_modules/@mintplex-labs/piper-tts-web/dist');
const phonemizer=(await readdir(piperDist)).find(name=>/^piper-[A-Za-z0-9_]+\.js$/.test(name));
if(!phonemizer)throw new Error('Piper phonemizer is missing. Run pnpm install.');
await copyFile(join(piperDist,phonemizer),join(vendor,'phonemizer.js'));
for(const name of ['piper_phonemize.wasm','piper_phonemize.data'])await copyFile(join(root,'node_modules/@diffusionstudio/piper-wasm/build',name),join(vendor,name));
for(const name of ['ort.wasm.min.js','ort-wasm-simd.wasm'])await copyFile(join(root,'node_modules/onnxruntime-web/dist',name),join(vendor,name));
for(const name of ['pdf.mjs','pdf.worker.mjs'])await copyFile(join(root,'node_modules/pdfjs-dist/build',name),join(vendor,name));
for(const [input,output]of [['wasm','pdf-wasm'],['standard_fonts','pdf-fonts'],['cmaps','pdf-cmaps']]){
  await mkdir(join(vendor,output),{recursive:true});
  for(const entry of await readdir(join(root,'node_modules/pdfjs-dist',input),{withFileTypes:true}))if(entry.isFile())await copyFile(join(root,'node_modules/pdfjs-dist',input,entry.name),join(vendor,output,entry.name));
}

if (manifest.manifest_version !== 3) throw new Error('Reader requires Manifest V3.');
const crcTable = Array.from({length:256}, (_, n) => {
  let value = n;
  for (let k = 0; k < 8; k++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(buffer) { let crc = 0xffffffff; for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const name = Buffer.from(type); const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([name,data])));
  return Buffer.concat([length,name,data,crc]);
}
// Original code-drawn book icon, rasterized at Chrome's required sizes.
await mkdir(join(source, 'icons'), { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const pixels = Buffer.alloc(size * (size * 4 + 1));
  for (let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const px=(x+.5)/size, py=(y+.5)/size;
    const cornerX=Math.max(.17-px,0,px-.83), cornerY=Math.max(.17-py,0,py-.83);
    const inside=cornerX*cornerX+cornerY*cornerY<.17*.17;
    const left=px>.22&&px<.48&&py>.28+(px-.22)*.17&&py<.73+(px-.22)*.17;
    const right=px>.52&&px<.78&&py>.324-(px-.52)*.17&&py<.774-(px-.52)*.17;
    const color=left||right?[249,245,232]:[35,75,56];
    const offset=y*(size*4+1)+1+x*4;
    pixels[offset]=color[0];pixels[offset+1]=color[1];pixels[offset+2]=color[2];pixels[offset+3]=inside?255:0;
  }
  const header=Buffer.alloc(13);header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
  await writeFile(join(source,'icons',`${size}.png`),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]));
}
const files=[];
async function walk(dir, prefix='') { for(const entry of await readdir(dir,{withFileTypes:true})) { const path=join(prefix,entry.name); if(entry.isDirectory()) await walk(join(dir,entry.name),path); else files.push(path); } }
await walk(source);
for(const file of files) if(file.endsWith('.js')) execFileSync(process.execPath,['--check',join(source,file)],{stdio:'inherit'});
for(const file of [manifest.background.service_worker, manifest.action.default_popup, manifest.options_page, ...Object.values(manifest.icons)]) await readFile(join(source,file));
// Deterministic ZIP with only runtime files, no credentials, dependencies or tests.
const records=[], directory=[],unpacked=join(root,'public','Reader');let offset=0;
for(const path of files.sort()) {
  const name=Buffer.from(`Reader/${path}`);const data=await readFile(join(source,path));const compressed=deflateSync(data,{level:9}).subarray(2,-4);const crc=crc32(data);
  await mkdir(dirname(join(unpacked,path)),{recursive:true});await writeFile(join(unpacked,path),data);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(8,10);central.writeUInt16LE(33,14);central.writeUInt32LE(crc,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);
  records.push(local,name,compressed);directory.push(central,name);offset+=local.length+name.length+compressed.length;
}
const central=Buffer.concat(directory);const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
await mkdir(join(root,'public'),{recursive:true});
await writeFile(join(root,'public','reader-extension.zip'),Buffer.concat([...records,central,end]));
console.log(`Reader ${manifest.version}: ${files.length} runtime files → public/reader-extension.zip`);
