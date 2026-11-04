// The Uzbek MMS checkpoint reads Cyrillic. Convert only its speech input;
// the original document and the displayed translation keep their script.
export function uzbekCyrillic(text){
 const letters={a:'а',b:'б',d:'д',e:'е',f:'ф',g:'г',h:'ҳ',i:'и',j:'ж',k:'к',l:'л',m:'м',n:'н',o:'о',p:'п',q:'қ',r:'р',s:'с',t:'т',u:'у',v:'в',x:'х',y:'й',z:'з',c:'с',w:'в'};
 return text.toLowerCase().replace(/[ʻʼ‘’`´ʹʽ]/g,"'").replace(/o'/g,'ў').replace(/g'/g,'ғ').replace(/sh/g,'ш').replace(/ch/g,'ч').replace(/yo/g,'ё').replace(/yu/g,'ю').replace(/ya/g,'я').replace(/ye/g,'е').replace(/(^|[^a-zа-яёўғқҳ])e/g,'$1э').replace(/[a-z]/g,char=>letters[char]||char).replace(/([а-яёўғқҳ])'(?=[а-яёўғқҳ])/g,'$1ъ');
}
export function speechChunks(text){let rest=Array.from(text);const chunks=[];while(rest.length){let end=Math.min(160,rest.length);if(end<rest.length){const first=rest.slice(0,end).join(''),cut=Math.max(first.lastIndexOf('. '),first.lastIndexOf('? '),first.lastIndexOf('! '),first.lastIndexOf(' '));if(cut>50)end=Array.from(first.slice(0,cut+1)).length;}chunks.push(rest.slice(0,end).join(''));rest=rest.slice(end);}return chunks.filter(item=>item.trim());}
