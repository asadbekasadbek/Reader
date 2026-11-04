export function linesFromContent(items, page) {
  const lines=[]; let line;
  const flush=()=>{if(line?.text.trim()) lines.push({...line,id:`pdf-${page}-${lines.length}`});line=undefined;};
  for(const item of items) {
    if(!('str' in item)||!item.str.trim()) continue;
    const text=item.str.replace(/\s+/g,' ').trim(), x=item.transform[4], y=item.transform[5], height=Math.max(Math.abs(item.transform[3]),item.height||8);
    if(line&&Math.abs(line.y-y)<=2&&x>=line.x-2&&x-(line.x+line.width)<30) {
      line.text+=` ${text}`;line.width=Math.max(line.x+line.width,x+item.width)-line.x;line.height=Math.max(line.height,height);
    } else {flush();line={text,page,x,y,width:item.width,height};}
  }
  flush(); return lines;
}

export function viewportRect(viewport, [x1,y1,x2,y2]) { return [...viewport.convertToViewportPoint(x1,y1),...viewport.convertToViewportPoint(x2,y2)]; }
