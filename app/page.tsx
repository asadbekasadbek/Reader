'use client';
import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';

type Book = { name:string; pages:number; chunks:string[] };
const splitText=(text:string)=>(text.replace(/\s+/g,' ').trim().match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g)??[]).map(x=>x.trim()).filter(x=>x.length>1);

export default function Home(){
  const [book,setBook]=useState<Book|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]),[voiceURI,setVoiceURI]=useState(''),[rate,setRate]=useState(1);
  const [current,setCurrent]=useState(0),[completed,setCompleted]=useState(-1),[playing,setPlaying]=useState(false),[dragging,setDragging]=useState(false);
  const input=useRef<HTMLInputElement>(null), indexRef=useRef(0), chunksRef=useRef<string[]>([]);
  useEffect(()=>{const load=()=>{const list=speechSynthesis.getVoices();setVoices(list);setVoiceURI(v=>v||(list.find(x=>x.lang.startsWith('ru'))??list[0])?.voiceURI||'')};load();speechSynthesis.addEventListener('voiceschanged',load);return()=>{speechSynthesis.cancel();speechSynthesis.removeEventListener('voiceschanged',load)}},[]);
  useEffect(()=>{chunksRef.current=book?.chunks??[]},[book]);
  const progress=useMemo(()=>book?Math.min(100,Math.round((completed+1)/book.chunks.length*100)):0,[book,completed]);
  async function loadPdf(file?:File){
    if(!file)return;if(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf')){setError('Выберите файл в формате PDF.');return}
    setLoading(true);setError('');speechSynthesis.cancel();
    try{const [pdfjs,worker]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);pdfjs.GlobalWorkerOptions.workerSrc=worker.default;const pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;const pages:string[]=[];
      for(let n=1;n<=pdf.numPages;n++){const content=await(await pdf.getPage(n)).getTextContent();pages.push(content.items.map(i=>'str'in i?i.str:'').join(' '))}
      const chunks=splitText(pages.join(' '));if(!chunks.length)throw new Error('В PDF не найден текст. Возможно, это скан.');setBook({name:file.name.replace(/\.pdf$/i,''),pages:pdf.numPages,chunks});setCurrent(0);setCompleted(-1)
    }catch(e){setError(e instanceof Error?e.message:'Не удалось открыть PDF.')}finally{setLoading(false)}
  }
  function speakFrom(start:number){if(!book)return;speechSynthesis.cancel();indexRef.current=start;setCurrent(start);setCompleted(start-1);setPlaying(true);
    const next=()=>{const i=indexRef.current,text=chunksRef.current[i];if(!text){setPlaying(false);setCompleted(chunksRef.current.length-1);return}setCurrent(i);const u=new SpeechSynthesisUtterance(text);u.rate=rate;u.voice=voices.find(v=>v.voiceURI===voiceURI)??null;u.onend=()=>{setCompleted(i);indexRef.current=i+1;next()};u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))setError('Голос был прерван браузером.');setPlaying(false)};speechSynthesis.speak(u)};next()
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

  return <main className="app"><header className="reader-head"><a className="brand" href="#" onClick={e=>{e.preventDefault();speechSynthesis.cancel();setBook(null)}}><i>С</i>Слушай</a><div><strong>{book.name}</strong><span>{book.pages} стр. · {book.chunks.length} фрагментов</span></div><button onClick={()=>{speechSynthesis.cancel();setBook(null)}}>Другой PDF</button></header>
    <section className="reader"><aside><p className="eyebrow">Настройки</p><label>Голос<select value={voiceURI} onChange={e=>setVoiceURI(e.target.value)}>{voices.map(v=><option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}</select></label><label>Скорость <b>{rate.toFixed(1)}×</b><input type="range" min="0.6" max="2" step="0.1" value={rate} onChange={e=>setRate(+e.target.value)}/></label><div className="stat"><strong>{progress}%</strong><span>прочитано</span><div className="bar"><i style={{width:`${progress}%`}}/></div></div><p className="hint">Нажмите на любое предложение, чтобы продолжить чтение с него.</p></aside>
      <article className="paper"><p className="eyebrow">Ваш документ</p><h1>{book.name}</h1><div className="text">{book.chunks.map((chunk,i)=><button key={i} className={(i<=completed?'read ':'')+(playing&&i===current?'current':'')} onClick={()=>speakFrom(i)}>{chunk}</button>)}</div></article></section>
    <footer className="player"><div><small>{playing?'Сейчас звучит':'Готово к чтению'}</small><strong>{book.name}</strong></div><section><button onClick={()=>speakFrom(Math.max(0,current-1))}>−1</button><button className="main" onClick={()=>{if(playing){speechSynthesis.cancel();setPlaying(false)}else speakFrom(current)}}>{playing?'Ⅱ':'▶'}</button><button onClick={()=>speakFrom(Math.min(book.chunks.length-1,current+1))}>+1</button></section><span>{current+1} / {book.chunks.length}</span></footer>
  </main>
}
