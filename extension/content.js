(() => {
  if (globalThis.__readerContentLoaded) return;
  globalThis.__readerContentLoaded = true;
  const {t,setLocale,getLocale,preparationText,errorText}=globalThis.ReaderI18n;
  const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,td,figcaption,div';
  const SKIP = 'script,style,noscript,nav,header,footer,aside,form,button,input,textarea,select,[contenteditable="true"],[aria-hidden="true"],[hidden]';
  const host = document.createElement('div');
  host.id = 'reader-extension-ui';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = { textContent: '' };
  style.textContent = ':host{all:initial!important;position:fixed!important;inset:0!important;width:0!important;height:0!important;z-index:2147483647!important;font-family:Arial,sans-serif!important}button{font:600 13px Arial,sans-serif;cursor:pointer;border:0}#selection{position:fixed;padding:10px 14px;border-radius:12px;background:#234b38;color:#fff;box-shadow:0 4px 22px #172a2b30;display:none;align-items:center;gap:10px}small{font-size:10px;opacity:.7}#notice{position:fixed;bottom:26px;left:50vw;transform:translateX(-50%);max-width:min(520px,90vw);padding:14px 18px;background:#234b38;color:white;border-radius:14px;box-shadow:0 6px 30px #0002;display:none;font:14px/1.5 Arial,sans-serif}#notice button{background:transparent;color:white;margin-left:16px}#outline{position:fixed;pointer-events:none;border:2px solid #b18b42;background:#dfbf6022;border-radius:4px;display:none}';

  const float = document.createElement('button');
  float.id = 'selection'; float.type = 'button'; float.setAttribute('aria-label', t("Reader: прочитать выделенный текст"));
  const floatLabel = document.createElement('span'); floatLabel.textContent = t("▶ Читать");
  const lang = document.createElement('small');
  float.append(floatLabel, lang);
  const notice = document.createElement('div'); notice.id = 'notice'; notice.setAttribute('role', 'status');
  const noticeText = document.createElement('span');
  const setupAction=document.createElement('button');setupAction.type='button';setupAction.textContent=t("Открыть настройки");setupAction.hidden=true;setupAction.onclick=event=>{if(event.isTrusted)void send({command:'open-setup'});};
  const close = document.createElement('button'); close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', t("Закрыть"));
  notice.append(noticeText,setupAction, close);
  const outline = document.createElement('div'); outline.id = 'outline';
  shadow.append(float, notice, outline);
  document.documentElement.append(host);
  let savedSelection = '', picking = false, noticeTimer, savedRange, uid = 0, noticeSource='';
  const documentKey='web-'+(crypto.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
  const readIds=new Set();
  const elements = new Map();
  const originalStyles = new Map();
  const ids = new WeakMap();
  let config = { language: 'ru-RU', floating: false };
  const send = data => chrome.runtime.sendMessage({ namespace: 'reader', target: 'background', ...data });
  const normalize = text => text.replace(/\s+/g, ' ').trim();
  function toast(text, persist = false, setup = false) {
    clearTimeout(noticeTimer); noticeSource=String(text||'');noticeText.textContent=errorText(noticeSource);noticeText.title=errorText(noticeSource);setupAction.hidden=!setup; notice.style.display = 'block';
    if (!persist) noticeTimer = setTimeout(() => { notice.style.display = 'none'; }, 7000);
  }
  function visible(el) {
    if (!el || el.closest(SKIP) || host.contains(el)) return false;
    const computed = getComputedStyle(el);
    return computed.display !== 'none' && computed.visibility !== 'hidden' && computed.opacity !== '0' && Boolean(el.getClientRects().length);
  }
  function idFor(el) {
    if (!ids.has(el)) ids.set(el, `reader-${++uid}`);
    const id = ids.get(el); elements.set(id, el); return id;
  }
  function extract(anchor) {
    // The project's PDF text layer already contains the document's reading order.
    const pdf = [...document.querySelectorAll('.pdf-text-layer button[aria-label]')];
    if (pdf.length) return pdf.map(el => ({ text: el.getAttribute('aria-label'), id: idFor(el), el }));
    const root = anchor ? anchor.closest('main,[role="main"]') ?? anchor.closest('article') ?? document.body : document.querySelector('main,[role="main"]') ?? document.querySelector('article') ?? document.body;
    // Reuse layout checks only during this extraction; later reads see live page changes.
    const visibility=new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if(!normalize(node.textContent))return NodeFilter.FILTER_REJECT;
        const parent=node.parentElement;if(!visibility.has(parent))visibility.set(parent,visible(parent));
        return visibility.get(parent)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
      },
    });
    const result = [];
    let node;
    while ((node = walker.nextNode())) {
      const el = node.parentElement.closest(BLOCKS) ?? node.parentElement;
      if (result.at(-1)?.el === el) result.at(-1).text += node.textContent;
      else result.push({ text: node.textContent, id: idFor(el), el });
    }
    return result.map(item => ({ ...item, text: normalize(item.text) })).filter(item => item.text);
  }
  function segments(items) { return items.map(({ text, id }) => ({ text, id })); }
  function consumeSelection() { window.getSelection()?.removeAllRanges(); savedSelection='';savedRange=undefined;float.style.display='none'; }
  async function read(items) {
    consumeSelection();
    try {
      const result = await send({ command: 'read', segments: items, languageHint: document.documentElement.lang, sourceId:documentKey });
      if (result?.error) throw new Error(result.error);
      toast(t("Reader готовит голос…"));
    } catch (error) { toast(error.message || t("Откройте Reader ещё раз.")); }
  }
  function clearHighlight() {
    for (const [el, properties] of originalStyles) for (const [name, value, priority] of properties) {
      if (value) el.style.setProperty(name, value, priority); else el.style.removeProperty(name);
    }
    originalStyles.clear();
  }
  function paint(id, active) {
    const el = elements.get(id); if (!el?.isConnected) return;
    if (!originalStyles.has(el)) originalStyles.set(el, ['background-color','outline','outline-offset','cursor'].map(name => [name, el.style.getPropertyValue(name), el.style.getPropertyPriority(name)]));
    el.style.setProperty('background-color', active ? '#f3a79d99' : '#a9c39c44', 'important');
    el.style.setProperty('cursor','pointer','important');
    if (active) { el.style.setProperty('outline', '2px solid #cc493b', 'important'); el.style.setProperty('outline-offset', '4px', 'important'); }
  }
  let lastId, playerState, installing=false, preparingTranslation=false, lastPlayerError='';
  const mini = document.createElement('div'); mini.id = 'reader-player';
  const miniHeader=document.createElement('div');miniHeader.className='reader-header';
  const miniBrand=document.createElement('span');miniBrand.className='reader-brand';miniBrand.textContent='Reader';
  const miniText = document.createElement('span');miniText.id='reader-status';miniText.setAttribute('aria-live','polite');
  const translationField=document.createElement('label');translationField.className='reader-translation';
  const translationCaption=document.createElement('span');translationCaption.textContent=t("Перевод");
  const translationSelect=document.createElement('select');translationSelect.setAttribute('aria-label',t("Движок перевода"));translationSelect.append(new Option(t("Авто"),'auto'),new Option('Chrome','chrome'),new Option('NLLB-200','nllb'));translationField.append(translationCaption,translationSelect);
  const startHere = document.createElement('button');
  startHere.id = 'reader-start-here';
  startHere.type = 'button';
  startHere.textContent = t('⌖ Начать с выбранного места');
  miniHeader.append(miniBrand,translationField,startHere,miniText);
  const miniControls=document.createElement('div');miniControls.className='reader-controls';
  const languageField=document.createElement('label');languageField.className='reader-field';
  const languageCaption=document.createElement('span');languageCaption.className='reader-field-caption';languageCaption.textContent=t("Язык");
  const languageSelect=document.createElement('select');languageSelect.setAttribute('aria-label',t("Язык озвучки"));
  languageField.append(languageCaption,languageSelect);
  const voiceField=document.createElement('label');voiceField.className='reader-field';
  const voiceCaption=document.createElement('span');voiceCaption.className='reader-field-caption';
  const voiceLabel=document.createElement('span');voiceLabel.textContent=t("Голос");
  const voiceHint=document.createElement('span');voiceHint.className='reader-voice-hint';voiceHint.textContent=t("↓ Установить");voiceHint.title=t("Голоса для установки находятся в начале списка");voiceHint.hidden=true;voiceCaption.append(voiceLabel,voiceHint);
  const voiceSelect=document.createElement('select');voiceSelect.setAttribute('aria-label',t("Голос для чтения"));voiceField.append(voiceCaption,voiceSelect);
  const pause = document.createElement('button'); pause.setAttribute('aria-label',t("Пауза или продолжение"));
  pause.className='reader-toggle';pause.type='button';
  const stop = document.createElement('button'); stop.className='reader-stop';stop.type='button';stop.setAttribute('aria-label',t("Остановить чтение"));stop.title=t("Остановить чтение");
  function buttonIcon(button,path) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [key,value]of Object.entries({viewBox:'0 0 24 24',width:'20',height:'20',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
    const shape=document.createElementNS('http://www.w3.org/2000/svg','path');shape.setAttribute('d',path);svg.append(shape);button.replaceChildren(svg);
  }
  buttonIcon(stop,'M6 6l12 12M18 6L6 18');
  const installStatus=document.createElement('span');installStatus.id='reader-install-status';installStatus.setAttribute('role','status');
  miniControls.append(languageField,voiceField,pause,stop);mini.append(miniHeader,miniControls,installStatus); shadow.append(mini);
  style.textContent += `
    #reader-player,#reader-player *{box-sizing:border-box}
    #reader-player{position:fixed;bottom:20px;left:50vw;transform:translateX(-50%);width:min(660px,calc(100vw - 32px));max-width:94vw;display:none;gap:14px;padding:16px 18px 18px;background:linear-gradient(135deg,#28553f,#193f2f);color:#fffdf6;border:1px solid #ffffff20;border-radius:20px;box-shadow:0 12px 40px #142e2838;font:13px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;text-align:left;color-scheme:light}
    #reader-player [hidden]{display:none!important}
    .reader-header{display:grid;grid-template-areas:'brand translation start status';grid-template-columns:auto auto auto minmax(0,1fr);align-items:center;gap:14px;min-width:0}
    .reader-brand{grid-area:brand;font-size:13px;font-weight:700;letter-spacing:.02em;color:#f6f0de}
    #reader-status{grid-area:status;justify-self:end;display:flex;align-items:center;gap:7px;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#d0dfd3;font-size:11px}
    #reader-status:before{content:'';width:6px;height:6px;flex:none;background:#a7c59a;border-radius:50%}
    .reader-controls{display:grid;grid-template-columns:minmax(120px,.85fr) minmax(200px,1.5fr) 44px 44px;align-items:end;gap:10px;min-width:0}
    .reader-field{position:relative;display:flex;flex-direction:column;gap:7px;min-width:0;margin:0}
    .reader-field-caption{display:flex;align-items:center;justify-content:space-between;gap:8px;height:16px;color:#c6d7c9;font-size:11px;font-weight:500;line-height:16px}
    .reader-voice-hint{color:#ebd3a4;font-size:10px;white-space:nowrap}
    .reader-field:after{content:'';position:absolute;right:15px;bottom:19px;width:7px;height:7px;border-right:1.5px solid #385e46;border-bottom:1.5px solid #385e46;transform:rotate(45deg);pointer-events:none}
    #reader-player select{appearance:none;display:block;width:100%;min-width:0;height:44px;margin:0;padding:0 34px 0 13px;border:1px solid #d4dfce;border-radius:11px;background:#fffdf6;color:#244c37;font:500 14px -apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;cursor:pointer;text-overflow:ellipsis}
    #reader-player button{display:grid;place-items:center;width:44px;height:44px;flex:none;margin:0;padding:0;border:1px solid #ffffff14;border-radius:11px;background:#ffffff12;color:#eaf1e9;transition:background .15s,box-shadow .15s}
    #reader-player button:hover{background:#ffffff24}
    #reader-player .reader-toggle{background:#f5edda;border-color:#f5edda;color:#234b38;box-shadow:0 2px 8px #102e2420}
    #reader-player .reader-toggle:hover{background:#fff9ea}
    #reader-player button svg{display:block;pointer-events:none}
    #reader-player select:focus-visible,#reader-player button:focus-visible{outline:2px solid #e7c987;outline-offset:3px}
    #reader-player select:disabled{opacity:.65;cursor:wait}
    #reader-install-status{display:none;padding-top:11px;border-top:1px solid #ffffff1a;color:#ecdbb3;font-size:11px;line-height:1.5}
    @media(max-width:600px){#reader-player{bottom:12px;padding:13px 14px 14px;border-radius:17px;gap:12px}.reader-controls{grid-template-columns:minmax(0,1fr) minmax(0,1.55fr) 40px 40px;gap:8px}#reader-player button{width:40px;height:44px}#reader-player select{font-size:13px;padding-left:10px}.reader-voice-hint{font-size:9px}}
    @media(max-width:450px){.reader-controls{grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) 38px 38px;gap:7px}#reader-player button{width:38px}.reader-field-caption{font-size:10px}.reader-voice-hint{display:none}#reader-player select{padding-right:25px;font-size:12px}.reader-field:after{right:11px}}
    .reader-translation{grid-area:translation;display:flex;align-items:center;gap:7px;font-size:10px;color:#c6d7c9}
    #reader-player .reader-header select{appearance:auto;width:105px;height:26px;padding:0 5px;border-radius:7px;font-size:11px}
    #reader-player #reader-start-here{grid-area:start;justify-self:start;width:auto;max-width:100%;height:auto;min-height:30px;padding:4px 9px;border-color:#ffffff30;border-radius:7px;font-family:inherit;font-size:11px;line-height:1.3;overflow-wrap:anywhere}
    #notice.reader-picking{top:20px;bottom:auto;width:max-content;box-sizing:border-box;pointer-events:none}
    #notice.reader-picking button{pointer-events:auto}
    #notice [hidden]{display:none!important}
    @media(max-width:540px){.reader-header{grid-template-areas:'brand status' 'translation start';grid-template-columns:auto minmax(0,1fr);gap:8px 10px}}
    @media(max-width:450px){.reader-translation>span{display:none}#reader-player .reader-header select{width:92px}}
  `;
  const sheet = new CSSStyleSheet(); sheet.replaceSync(style.textContent); shadow.adoptedStyleSheets = [sheet];
  function localizeContent(){
    setLocale(config.uiLanguage);host.lang=getLocale();
    float.setAttribute('aria-label',t('Reader: прочитать выделенный текст'));floatLabel.textContent=t('▶ Читать');
    setupAction.textContent=t('Открыть настройки');close.setAttribute('aria-label',t('Закрыть'));
    translationCaption.textContent=t('Перевод');translationSelect.setAttribute('aria-label',t('Движок перевода'));
    if(translationSelect.options[0])translationSelect.options[0].textContent=t('Авто');
    startHere.textContent=t('⌖ Начать с выбранного места');
    languageCaption.textContent=t('Язык');languageSelect.setAttribute('aria-label',t('Язык озвучки'));
    voiceLabel.textContent=t('Голос');voiceSelect.setAttribute('aria-label',t('Голос для чтения'));voiceHint.title=t('Голоса для установки находятся в начале списка');
    stop.setAttribute('aria-label',t('Остановить чтение'));stop.title=t('Остановить чтение');
    pause.setAttribute('aria-label',t('Пауза или продолжение'));
    if(noticeSource){noticeText.textContent=errorText(noticeSource);noticeText.title=errorText(noticeSource);}
    if(installStatus.textContent)installStatus.textContent=t(installStatus.textContent);
  }
  function applyConfig(value){config=value;localizeContent();renderChoices();selectionChanged();if(playerState)renderPlayer(playerState);}
  function renderChoices() {
    const languages=config.languages?.length?config.languages:[{code:'ru-RU',name:t("Русский"),models:[]}];
    languageSelect.replaceChildren(...languages.map(item=>new Option(item.name,item.code)));languageSelect.value=config.language;
    const language=languages.find(item=>item.code===config.language)??languages[0];
    const target=config.language.split('-')[0].toLowerCase(),matches=locale=>{const code=locale.replaceAll('_','-').toLowerCase(),base=code.split('-')[0];if(target==='yue')return base==='yue'||code.startsWith('zh-hk');if(target==='zh'&&code.startsWith('zh-hk'))return false;return(base==='no'?'nb':base)===(target==='no'?'nb':target);};
    const native=speechSynthesis.getVoices().filter(item=>matches(item.lang));
    const system=document.createElement('optgroup');system.label=t("Системные голоса");system.append(new Option(t("Автоматически"),'system:auto'),...native.map(item=>new Option(item.name,'system:'+item.voiceURI)));
    const groups=[];let downloads=0;
    for(const provider of ['piper','mms'])for(const installed of [false,true]){const group=document.createElement('optgroup');group.label=(installed?t("Установленные · "):t("↓ Установить · "))+(provider==='mms'?'MMS':'Piper');for(const[id,name]of language.models||[]){if((config.voiceCatalog?.[id]?.provider||'piper')!==provider||Boolean(config.installedVoices?.includes(id))!==installed)continue;group.append(new Option(installed?name+t(" · установлен"):t("Установить ")+name,(installed?'neural:':'install:')+id));if(!installed)downloads++;}if(group.children.length)groups.push(group);}
    const automatic=document.createElement('optgroup');automatic.label=t("Автоматический выбор");automatic.append(new Option(t("Лучший установленный голос"),'auto:'));
    voiceSelect.replaceChildren(...groups.filter(group=>group.label.startsWith('↓')),automatic,...groups.filter(group=>!group.label.startsWith('↓')),system);
    voiceSelect.value=config.engine==='auto'?'auto:':config.engine==='neural'?'neural:'+config.voice:'system:'+(config.systemVoice||'auto');
    if(!voiceSelect.value)voiceSelect.value='auto:';
    voiceHint.hidden=!downloads&&!installing;voiceHint.textContent=installing?t("Загрузка…"):t("↓ Установить");
    languageSelect.disabled=installing;voiceSelect.disabled=installing;translationSelect.value=config.translationEngine||'auto';translationSelect.disabled=installing;
  }
  async function changeSetting(patch) {
    try {const result=await send({command:'player-settings',...patch});if(result?.error)throw new Error(result.error);if(result?.config){config=result.config;renderChoices();} }
    catch(error){toast(error.message);renderChoices();}
  }
  languageSelect.onchange=event=>{if(event.isTrusted)void changeSetting({language:languageSelect.value});};
  voiceSelect.onchange=event=>{if(event.isTrusted)void changeSetting({voiceChoice:voiceSelect.value});};
  translationSelect.onchange=event=>{if(event.isTrusted)void changeSetting({translationEngine:translationSelect.value});};
  speechSynthesis.addEventListener('voiceschanged',renderChoices);
  pause.onclick = event => { if (event.isTrusted) void send({command: ['paused','error','ended'].includes(playerState?.status)?'resume':'pause'}); };
  stop.onclick = event => { if (event.isTrusted) void send({command:'stop'}); };
  function repaint() {
    clearHighlight();for(const id of readIds)paint(id,false);
    if(playerState?.status==='playing')paint(playerState.currentId,true);
  }
  function renderPlayer(player) {
    if(player.sourceId&&player.sourceId!==documentKey)return;
    playerState = player;
    if(!player.error&&lastPlayerError&&noticeSource===lastPlayerError&&noticeText.textContent===errorText(lastPlayerError)){notice.style.display='none';clearTimeout(noticeTimer);}lastPlayerError=player.error||'';
    for(const id of player.completedIds||[])readIds.add(id);
    repaint();
    if (player.status === 'idle') { mini.style.display='none'; lastId=undefined; return; }
    const active = elements.get(player.currentId);
    if (!picking && active && lastId !== player.currentId) {
      const rect=active.getBoundingClientRect(); if(rect.top<60||rect.bottom>innerHeight-110) active.scrollIntoView({behavior:'smooth',block:'center'});
    }
    lastId = player.currentId;
    const labels = {translating:t("Переводим…"),synthesizing:t("Готовим голос…"),playing:t("Читаем дальше"),paused:t("Пауза"),ended:t("Текст прочитан"),error:player.setup?t("Нужна настройка"):t("Чтение прервано")};
    miniText.textContent = labels[player.status]||t("Подготовка…");
    if(player.preparation){
      preparingTranslation=true;if(player.status!=='paused')miniText.textContent=t("Готовим перевод…");
      if(!installing){installStatus.style.display='block';installStatus.textContent=preparationText(player.preparation);}
    }else if(preparingTranslation){preparingTranslation=false;if(!installing)installStatus.style.display='none';}
    miniText.title = player.error?errorText(player.error):player.spokenText||player.text;
    const resumable=['paused','ended','error'].includes(player.status);
    buttonIcon(pause,resumable?'M9 5l10 7-10 7V5Z':'M9 6v12M15 6v12');pause.setAttribute('aria-label',resumable?t("Продолжить чтение"):t("Пауза"));pause.title=resumable?t("Продолжить чтение"):t("Пауза");mini.style.display='grid';
    if(player.error) toast(player.error,false,true);
  }
  function installProgress(record) {
    installing=record.status==='downloading';renderChoices();
    installStatus.style.display='block';
    installStatus.textContent=installing?t("Устанавливаем голос: ")+record.progress+'%':record.status==='complete'?t("✓ Естественный голос установлен"):errorText(record.error||t("Не удалось установить голос"));
  }
  function selectedText() {
    return window.getSelection()?.toString().trim() || savedSelection;
  }
  function selectedSegments() {
    const selection=window.getSelection();
    if(selection?.rangeCount&&selection.toString().trim()){savedRange=selection.getRangeAt(0).cloneRange();savedSelection=selection.toString();}
    const range=savedRange;if(!range)return [{text:savedSelection}];
    const node=range.startContainer,anchor=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
    const items=extract(anchor),start=items.findIndex(item=>item.el===anchor||item.el.contains(node));
    if(start<0)return [{text:savedSelection}];
    const remaining=items.slice(start).map(item=>({...item}));
    try{const tail=range.cloneRange();tail.setEnd(remaining[0].el,remaining[0].el.childNodes.length);const text=normalize(tail.toString());if(text)remaining[0].text=text;}catch{}
    return segments(remaining);
  }
  document.addEventListener('click',event=>{
    if(!event.isTrusted||picking||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||event.composedPath().includes(host))return;
    if(event.target.closest?.('a,button,input,textarea,select,[contenteditable="true"]')||window.getSelection()?.toString().trim())return;
    const anchor=event.target.closest?.(BLOCKS),id=anchor&&ids.get(anchor);if(!id||!readIds.has(id))return;
    const items=extract(anchor),start=items.findIndex(item=>item.id===id);if(start<0)return;
    event.preventDefault();event.stopImmediatePropagation();void read(segments(items.slice(start)));
  },true);
  function stopPick() {
    picking = false; outline.style.display = 'none'; notice.style.display = 'none';
    notice.classList.remove('reader-picking');
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('click', pick, true);
    document.removeEventListener('keydown', escape, true);
  }
  function pickTarget(target) {
    const pdf = target.closest?.('.pdf-text-layer button');
    const block = target.closest?.(BLOCKS);
    return pdf ?? (visible(block) ? block : null);
  }
  function move(event) {
    const block = event.composedPath().includes(host) ? null : pickTarget(event.target);
    if (!block) { outline.style.display = 'none'; return; }
    const r = block.getBoundingClientRect();
    Object.assign(outline.style, { display: 'block', left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
  }
  function pick(event) {
    if (!event.isTrusted || event.composedPath().includes(host)) return;
    const block = pickTarget(event.target);
    if (!block) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const items = extract(block);
    const start = items.findIndex(item => item.el === block || block.contains(item.el));
    if (start < 0) { toast(t("Выберите абзац с текстом. Escape — отмена."), true); return; }
    stopPick(); void read(segments(items.slice(start)));
  }
  function escape(event) { if (event.key === 'Escape') { event.preventDefault(); stopPick(); } }
  function startPick() {
    stopPick(); picking = true; float.style.display = 'none';
    notice.classList.add('reader-picking');
    toast(t("Нажмите на абзац, с которого начать чтение. Escape — отмена."), true);
    document.addEventListener('pointermove', move, true); document.addEventListener('click', pick, true); document.addEventListener('keydown', escape, true);
  }
  close.addEventListener('click', stopPick);
  startHere.addEventListener('mousedown', event => event.preventDefault());
  startHere.addEventListener('click', event => {
    if (!event.isTrusted) return;
    if (!selectedText()) { startPick(); return; }
    stopPick();
    void read(selectedSegments());
  });
  float.addEventListener('pointerdown', event => event.preventDefault());
  float.addEventListener('click', event => { if (!event.isTrusted) return; float.style.display = 'none'; void read(selectedSegments()); });
  function selectionChanged() {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (text && !selection.anchorNode?.parentElement?.closest('input,textarea,[contenteditable="true"]')) { savedSelection = text; if(selection.rangeCount) savedRange=selection.getRangeAt(0).cloneRange(); }
    if (picking || !text || !config.floating || !selection.rangeCount) { float.style.display = 'none'; return; }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    lang.textContent = config.languages?.find(item=>item.code===config.language)?.name||t("Русский");
    Object.assign(float.style, { display: 'flex', left: `${Math.max(8, Math.min(innerWidth - 230, rect.right - 110))}px`, top: `${Math.max(8, Math.min(innerHeight - 48, rect.bottom + 8))}px` });
  }
  document.addEventListener('selectionchange', selectionChanged);
  document.addEventListener('scroll', () => { float.style.display = 'none'; }, { passive: true });
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.namespace !== 'reader') return;
    try {
      switch (message.command) {
        case 'player-state': renderPlayer(message.player); break;
        case 'clear': playerState=undefined;if(!message.preserveRead)readIds.clear();repaint();mini.style.display='none';lastId=undefined;break;
        case 'pick': startPick(); break;
        case 'voice-install': installProgress(message.install);break;
        case 'config': applyConfig(message.config);break;
        case 'extract': {
          if (message.mode === 'pick') { startPick(); respond({ ok: true }); return; }
          const selected = selectedText();
          if (message.mode === 'inspect') { respond({ selected: Boolean(selected), characters: selected.length }); return; }
          if (message.mode === 'selection' && !selected) throw new Error(t("Сначала выделите текст на странице или вставьте его ниже."));
          selectionChanged();const items=message.mode==='selection'?selectedSegments():segments(extract());consumeSelection();respond({segments:items,languageHint:document.documentElement.lang,sourceId:documentKey});return;
        }
      }
      respond({ ok: true });
    } catch (error) { respond({ error: error.message }); }
  });
  send({ command: 'content-config' }).then(result => { if (result?.config) { applyConfig(result.config); } }).catch(() => {});
})();
