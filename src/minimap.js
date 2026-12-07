export function createMinimap(control, reader, paper) {
  const canvas = control.querySelector('canvas'), windowMark = control.querySelector('i');
  const ctx = canvas.getContext('2d');
  let frame = 0, blocks = [], maxY = 1, measured = false;
  const clamp = (x, lo=0, hi=1) => Math.max(lo, Math.min(hi,x));
  function position() {
    if (!control.clientHeight || !reader.clientHeight) return;
    const start = reader.scrollTop, total=Math.max(1,reader.scrollHeight), visible=clamp(reader.clientHeight/total);
    windowMark.style.top = (100*start/total)+'%';
    windowMark.style.height = (100*visible)+'%';
    control.setAttribute('aria-valuenow',String(Math.round(100*start/Math.max(1,total-reader.clientHeight))));
  }
  function measure() {
    measured=false;
    if(!control.clientWidth || !paper.clientWidth || !ctx)return;
    const bounds=paper.getBoundingClientRect(), parent=reader.getBoundingClientRect();
    const offset=reader.scrollTop-parent.top;
    maxY=Math.max(reader.scrollHeight,1);
    const nodes=paper.querySelectorAll('#heading-text h1, article h1, article h2, article h3, article h4, article h5, article h6, article p, article li, article pre, article table, article img, article hr');
    const count=nodes.length, stride=Math.max(1,Math.ceil(count/400));
    blocks=[];
    for(let i=0;i<count;i+=stride){
      const node=nodes[i];
      if(node.matches('p')&&node.closest('li') || node.matches('p')&&node.querySelector('img'))continue;
      const r=node.getBoundingClientRect();if(r.height<=0)continue;
      const kind=node.matches('#heading-text h1')?'title':/^H\d$/.test(node.tagName)?'head':node.matches('table,pre,img,hr')?'block':'text';
      const left=(r.left-bounds.left)/bounds.width,width=r.width/bounds.width, y=r.top+offset;
      if(kind==='block'){blocks.push({kind,left,width,y,height:r.height});continue;}
      // Measure actual wrapped lines, including short lines at the end of paragraphs.
      const range=document.createRange();range.selectNodeContents(node);
      const rects=range.getClientRects();let prev;
      // Especially large paragraphs are represented by their visible shape.
      if(rects.length>350){blocks.push({kind:'block',left,width,y,height:r.height});continue;}
      for(const line of rects){
        if(line.width<1||line.height<1)continue;
        const x=(line.left-bounds.left)/bounds.width, end=(line.right-bounds.left)/bounds.width,yy=line.top+offset;
        if(prev && Math.abs(yy-prev.y)<3){prev.width=Math.max(prev.width,end-prev.left);continue;}
        prev={kind,left:x,width:end-x,y:yy,height:line.height};blocks.push(prev);
      }
    }
    const d=Math.min(window.devicePixelRatio||1,2),w=control.clientWidth,h=control.clientHeight;
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
    const styles=getComputedStyle(control), colors={title:styles.getPropertyValue('--mini-title'),head:styles.getPropertyValue('--mini-head'),text:styles.getPropertyValue('--mini-text'),block:styles.getPropertyValue('--mini-block')};
    for(const b of blocks){
      const thick=b.kind==='title'?2.7:b.kind==='head'?2.1:b.kind==='text'?1.2:clamp(b.height/maxY*h,2,15);
      ctx.fillStyle=colors[b.kind].trim();ctx.fillRect(4+clamp(b.left)*(w-8),clamp(b.y/maxY)*h,Math.min(w-6,Math.max(1,b.width*(w-8))),thick);
    }
    position();
  }
  function refresh(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;measure();});}
  function rebuild(){if(!measured){measured=true;refresh();}}
  let grabOffset=.5;
  function seek(event){
    const rect=control.getBoundingClientRect(), ratio=clamp((event.clientY-rect.top)/rect.height);
    reader.scrollTop=clamp(ratio*reader.scrollHeight-reader.clientHeight*grabOffset,0,Math.max(0,reader.scrollHeight-reader.clientHeight));
  }
  control.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    const visibleArea=windowMark.getBoundingClientRect();
    grabOffset=e.clientY>=visibleArea.top&&e.clientY<=visibleArea.bottom?(e.clientY-visibleArea.top)/Math.max(1,visibleArea.height):.5;
    control.setPointerCapture(e.pointerId);seek(e);
  });
  control.addEventListener('pointermove',e=>{if(control.hasPointerCapture(e.pointerId))seek(e);});
  control.addEventListener('keydown',e=>{
    const end=reader.scrollHeight-reader.clientHeight, steps={Home:-Infinity,End:Infinity,ArrowUp:-45,ArrowDown:45,PageUp:-reader.clientHeight*.85,PageDown:reader.clientHeight*.85};
    if(!Object.hasOwn(steps,e.key))return;e.preventDefault();reader.scrollTop=clamp(reader.scrollTop+steps[e.key],0,end);
  });
  const observer=new ResizeObserver(refresh);[reader,paper,control].forEach(el=>observer.observe(el));
  paper.addEventListener('load',refresh,true);document.fonts.ready.then(refresh);
  return {position,rebuild,refresh};
}
