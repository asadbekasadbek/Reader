import { t, voiceName } from './i18n.js';
import { matchesVoiceLanguage } from './core.js';
export function fillVoiceOptions(select,config,nativeVoices=[]){
  const language=config.languages.find(item=>item.code===config.language),groups=[];
  const catalog=config.voiceCatalog||{};
  for(const provider of ['piper','mms'])for(const installed of [false,true]){const group=document.createElement('optgroup');group.label=(installed?t("Установленные · "):t("↓ Установить · "))+(provider==='mms'?'MMS':'Piper');for(const[id]of language?.models||[]){if((catalog[id]?.provider||'piper')!==provider||Boolean(config.installedVoices?.includes(id))!==installed)continue;group.append(new Option(installed?voiceName(id)+t(" · установлен"):t("Установить ")+voiceName(id),(installed?'neural:':'install:')+id));}if(group.children.length)groups.push(group);}
  const automatic=document.createElement('optgroup');automatic.label=t("Автоматический выбор");automatic.append(new Option(t("Лучший установленный голос"),'auto:'));
  const system=document.createElement('optgroup');system.label=t("Системные голоса");system.append(new Option(t("Автоматически"),'system:auto'),...nativeVoices.filter(item=>matchesVoiceLanguage(item.lang,config.language)).map(item=>new Option(item.name+(item.localService===false?t(" · онлайн"):''),'system:'+item.voiceURI)));
  select.replaceChildren(...groups.filter(group=>group.label.startsWith('↓')),automatic,...groups.filter(group=>!group.label.startsWith('↓')),system);
  select.value=config.engine==='auto'?'auto:':config.engine==='neural'?'neural:'+config.voice:'system:'+(config.systemVoice||'auto');if(!select.value)select.value='auto:';
}
