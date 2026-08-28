'use client';
import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

type Chunk = { text:string; page:number; x:number; y:number; width:number; height:number };
type Book = { name:string; pages:number; chunks:Chunk[] };

function PdfPage({doc,pageNumber,chunks,current,completed,playing,onSelect,onPage}:{doc:PDFDocumentProxy;pageNumber:number;chunks:Chunk[];current:number;completed:number;playing:boolean;onSelect:(index:number)=>void;onPage:(page:number)=>void}){
  const wrap=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const [availableWidth,setAvailableWidth]=useState(0),[pageSize,setPageSize]=useState({width:1,height:1,scale:1}),[links,setLinks]=useState<Array<{rect:number[];url?:string;dest?:unknown}>>([]),[renderError,setRenderError]=useState('');
  useEffect(()=>{if(!wrap.current)return;const update=()=>setAvailableWidth(Math.max(1,wrap.current?.clientWidth||1));update();const obs=new ResizeObserver(update);obs.observe(wrap.current);return()=>obs.disconnect()},[]);
  useEffect(()=>{if(!availableWidth)return;let alive=true;let renderTask:ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']>|null=null;(async()=>{const page=await doc.getPage(pageNumber);const base=page.getViewport({scale:1});const scale=Math.min(2,Math.max(.1,(availableWidth-2)/base.width));const viewport=page.getViewport({scale});if(!alive)return;setPageSize({width:viewport.width,height:viewport.height,scale});setRenderError('');await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));if(!alive)return;const el=canvas.current;if(!el)return;const ratio=window.devicePixelRatio||1;el.width=Math.max(1,Math.floor(viewport.width*ratio));el.height=Math.max(1,Math.floor(viewport.height*ratio));const ctx=el.getContext('2d',{alpha:false});if(!ctx)throw new Error('Canvas недоступен');ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,el.width,el.height);renderTask=page.render({canvasContext:ctx,viewport,transform:ratio===1?undefined:[ratio,0,0,ratio,0,0]});await renderTask.promise;const annotations=await page.getAnnotations();if(alive)setLinks(annotations.filter(a=>a.subtype==='Link').map(a=>({rect:a.rect,url:a.url||a.unsafeUrl,dest:a.dest})))})().catch(error=>{if(alive&&error?.name!=='RenderingCancelledException')setRenderError('Не удалось показать страницу PDF.')});return()=>{alive=false;renderTask?.cancel()}},[doc,pageNumber,availableWidth]);
  const pageChunks=chunks.map((chunk,index)=>({chunk,index})).filter(x=>x.chunk.page===pageNumber);
  async function openDestination(dest:unknown){try{const target=typeof dest==='string'?await doc.getDestination(dest):dest;if(Array.isArray(target)){const ref=target[0];const index=typeof ref==='object'?await doc.getPageIndex(ref):Number(ref);onPage(index+1)}}catch{}}
  const {width,height,scale}=pageSize;
  return <div className="pdf-stage" ref={wrap}><div className="pdf-page" style={{width,height}}><canvas ref={canvas}/>
    {renderError&&<div className="pdf-render-error">{renderError}</div>}
    <div className="pdf-text-layer">{pageChunks.map(({chunk,index})=><button key={index} aria-label={chunk.text} title="Нажмите, чтобы читать отсюда" className={(index<=completed?'read ':'')+(playing&&index===current?'current':'')} style={{left:chunk.x*scale,top:(height/scale-chunk.y-chunk.height)*scale,width:Math.max(chunk.width*scale,8),height:Math.max(chunk.height*scale,8)}} onClick={()=>onSelect(index)}><span>{chunk.text}</span></button>)}</div>
    <div className="pdf-link-layer">{links.map((link,index)=>{const [x1,y1,x2,y2]=link.rect;const style={left:x1*scale,top:(height/scale-y2)*scale,width:(x2-x1)*scale,height:(y2-y1)*scale};return link.url?<a key={index} style={style} href={link.url} target="_blank" rel="noreferrer" aria-label="Открыть ссылку"/>:<button key={index} style={style} onClick={()=>openDestination(link.dest)} aria-label="Перейти по ссылке"/>})}</div>
  </div></div>
}

export default function Home(){
  const [book,setBook]=useState<Book|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]),[voiceURI,setVoiceURI]=useState(''),[rate,setRate]=useState(1);
  const [current,setCurrent]=useState(0),[completed,setCompleted]=useState(-1),[playing,setPlaying]=useState(false),[dragging,setDragging]=useState(false);
  const [pageNumber,setPageNumber]=useState(1),[playerCollapsed,setPlayerCollapsed]=useState(false);
  const input=useRef<HTMLInputElement>(null), indexRef=useRef(0), chunksRef=useRef<Chunk[]>([]),pdfRef=useRef<PDFDocumentProxy|null>(null);
  useEffect(()=>{const load=()=>{const list=speechSynthesis.getVoices();setVoices(list);setVoiceURI(v=>v||(list.find(x=>x.lang.startsWith('ru'))??list[0])?.voiceURI||'')};load();speechSynthesis.addEventListener('voiceschanged',load);return()=>{speechSynthesis.cancel();speechSynthesis.removeEventListener('voiceschanged',load)}},[]);
  useEffect(()=>{chunksRef.current=book?.chunks??[]},[book]);
  const progress=useMemo(()=>book?Math.min(100,Math.round((completed+1)/book.chunks.length*100)):0,[book,completed]);
  async function loadPdf(file?:File){
    if(!file)return;if(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf')){setError('Выберите файл в формате PDF.');return}
    setLoading(true);setError('');speechSynthesis.cancel();
    try{const pdfjs=await import('pdfjs-dist');pdfjs.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs';const pdf=await pdfjs.getDocument({data:await file.arrayBuffer(),wasmUrl:'/pdfjs-wasm/',standardFontDataUrl:'/pdfjs-standard-fonts/',cMapUrl:'/pdfjs-cmaps/',cMapPacked:true}).promise;const chunks:Chunk[]=[];
      for(let n=1;n<=pdf.numPages;n++){const content=await(await pdf.getPage(n)).getTextContent();let line:Chunk|null=null;const flush=()=>{if(line&&line.text.length>1)chunks.push(line);line=null};for(const item of content.items){if(!('str'in item))continue;const text=item.str.replace(/\s+/g,' ').trim();if(!text)continue;const x=item.transform[4],y=item.transform[5],height=Math.max(Math.abs(item.transform[3]),item.height||8);if(line&&Math.abs(line.y-y)<=2&&x>=line.x-2&&x-(line.x+line.width)<30){const right=Math.max(line.x+line.width,x+item.width);line.text+=` ${text}`;line.width=right-line.x;line.height=Math.max(line.height,height)}else{flush();line={text,page:n,x,y,width:item.width,height}}}flush()}
      if(!chunks.length)throw new Error('В PDF не найден текстовый слой. Для такого скана потребуется OCR.');pdfRef.current=pdf;setBook({name:file.name.replace(/\.pdf$/i,''),pages:pdf.numPages,chunks});setCurrent(0);setCompleted(-1);setPageNumber(1)
    }catch(e){setError(e instanceof Error?e.message:'Не удалось открыть PDF.')}finally{setLoading(false)}
  }
  function speakFrom(start:number){if(!book)return;speechSynthesis.cancel();indexRef.current=start;setCurrent(start);setCompleted(start-1);setPlaying(true);
    const next=()=>{const i=indexRef.current,chunk=chunksRef.current[i];if(!chunk){setPlaying(false);setCompleted(chunksRef.current.length-1);return}setCurrent(i);setPageNumber(chunk.page);const u=new SpeechSynthesisUtterance(chunk.text);u.rate=rate;u.voice=voices.find(v=>v.voiceURI===voiceURI)??null;u.onend=()=>{setCompleted(i);indexRef.current=i+1;next()};u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))setError('Голос был прерван браузером.');setPlaying(false)};speechSynthesis.speak(u)};next()
  }
  const choose=(e:ChangeEvent<HTMLInputElement>)=>{loadPdf(e.target.files?.[0]);e.target.value=''};
  const drop=(e:DragEvent<HTMLDivElement>)=>{e.preventDefault();setDragging(false);loadPdf(e.dataTransfer.files?.[0])};

  if(!book)return <main className="landing">
    <nav><a className="brand" href="#"><i>С</i>Слушай</a><span className="safe">● Работает локально</span></nav>
    <section className="hero"><div><p className="eyebrow">PDF → живой голос</p><h1>Книги, которые<br/><em>говорят с вами.</em></h1><p className="lead">Загрузите PDF и слушайте с любого места. Мы подсветим каждую прочитанную строку, чтобы вы никогда не потерялись.</p>
      <div className={'drop '+(dragging?'over':'')} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={drop}><input ref={input} hidden type="file" accept=".pdf,application/pdf" onChange={choose}/><b>PDF</b><div><strong>{loading?'Читаем документ…':'Перетащите PDF сюда'}</strong><span>или выберите файл с устройства</span></div><button disabled={loading} onClick={()=>input.current?.click()}>{loading?'Подождите':'Выбрать PDF'}</button></div>
      {error&&<p className="error">{error}</p>}<small>Без регистрации · Файл не покидает ваше устройство</small></div>
      <div className="preview"><header><span>Глава 4</span><span>12 / 184</span></header><h2>Искусство маленьких шагов</h2><p><s>Большие перемены редко начинаются с громких решений.</s> <mark>Они растут из маленьких действий, которые мы повторяем каждый день.</mark> Одно за другим, они меняют направление всей нашей жизни.</p><div className="mini"><button>−15</button><button className="play">▶</button><button>+15</button><div><strong>Мария</strong><span>Естественный голос</span></div><b>1×</b></div><div className="bar"><i/></div><blockquote>«Не важно, как медленно вы идёте, пока вы не останавливаетесь.»</blockquote></div>
    </section>
    <section className="features"><article><b>01</b><h3>Начните с любого места</h3><p>Нажмите на предложение — чтение продолжится именно оттуда.</p></article><article><b>02</b><h3>Следите глазами</h3><p>Текущий текст и уже прочитанные строки всегда видны.</p></article><article><b>03</b><h3>Ваш голос, ваш темп</h3><p>Выбирайте голос и скорость, которые подходят именно вам.</p></article></section>
  </main>;

  return <main className="app"><header className="reader-head"><a className="brand" href="#" onClick={e=>{e.preventDefault();speechSynthesis.cancel();setBook(null)}}><i>С</i>Слушай</a><div><strong>{book.name}</strong><span>{book.pages} стр. · страница {pageNumber}</span></div><button onClick={()=>{speechSynthesis.cancel();setBook(null)}}>Другой PDF</button></header>
    <section className="reader"><aside><p className="eyebrow">Настройки</p><label>Голос<select value={voiceURI} onChange={e=>setVoiceURI(e.target.value)}>{voices.map(v=><option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}</select></label><label>Скорость <b>{rate.toFixed(1)}×</b><input type="range" min="0.6" max="2" step="0.1" value={rate} onChange={e=>setRate(+e.target.value)}/></label><div className="stat"><strong>{progress}%</strong><span>прочитано</span><div className="bar"><i style={{width:`${progress}%`}}/></div></div><p className="hint">Нажмите на любое предложение, чтобы продолжить чтение с него.</p></aside>
      <article className="paper pdf-reader"><div className="page-toolbar"><button disabled={pageNumber===1} onClick={()=>setPageNumber(p=>Math.max(1,p-1))}>←</button><strong>{pageNumber} / {book.pages}</strong><button disabled={pageNumber===book.pages} onClick={()=>setPageNumber(p=>Math.min(book.pages,p+1))}>→</button></div>{pdfRef.current&&<PdfPage doc={pdfRef.current} pageNumber={pageNumber} chunks={book.chunks} current={current} completed={completed} playing={playing} onSelect={speakFrom} onPage={setPageNumber}/>}</article></section>
    <footer className={'player '+(playerCollapsed?'collapsed':'')}><button className="player-toggle" onClick={()=>setPlayerCollapsed(value=>!value)} aria-label={playerCollapsed?'Развернуть плеер':'Свернуть плеер'} title={playerCollapsed?'Развернуть плеер':'Свернуть плеер'}>{playerCollapsed?'⌃':'⌄'}</button><div><small>{playing?'Сейчас звучит':'Готово к чтению'}</small><strong>{book.name}</strong></div><section><button onClick={()=>speakFrom(Math.max(0,current-1))}>−1</button><button className="main" onClick={()=>{if(playing){speechSynthesis.cancel();setPlaying(false)}else speakFrom(current)}}>{playing?'Ⅱ':'▶'}</button><button onClick={()=>speakFrom(Math.min(book.chunks.length-1,current+1))}>+1</button></section><span>{current+1} / {book.chunks.length}</span></footer>
  </main>
}
