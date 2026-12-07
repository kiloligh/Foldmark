import {jacketInks,paintJacket} from './jackets.js';

const examples=['把想法写成笔记.md','语法速查.md','山径观察手记.md','写作指南.md'];
const key=path=>path.replaceAll('/','\\').toLowerCase();
const fallback=rel=>rel.split(/[\\/]/).pop().replace(/\.(md|markdown|mdown|mkd|txt|pdf)$/i,'');
function slotFor(rel){
  const sample=examples.indexOf(rel);
  if(sample>=0)return sample;
  let hash=0;for(const ch of key(rel))hash=(Math.imul(hash,31)+ch.codePointAt(0))>>>0;
  return hash%12;
}
export function createShelf({icon,open,readTitles,local,remember}){
  const $=selector=>document.querySelector(selector);
  const grid=$('#books'), search=$('#shelf-query'), more=$('#shelf-more');
  let stars=[];
  try {const saved=JSON.parse(local('bookmarks','[]'));if(Array.isArray(saved))stars=saved.filter(x=>typeof x==='string');}catch{}
  const marks=new Set(stars);
  let root='',files=[],original=[],titles=new Map(),listView=local('shelf-layout','grid')==='list',onlyMarks=false,limit=48,generation=0;
  let activePath='',activeTitle='',draft=false,painted='';
  const full=rel=>key(root.replace(/[\\/]$/,'')+'\\'+rel);
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting)paintJacket(target,Number(target.dataset.slot),target.dataset.title);
      else{target.width=1;target.height=1;}
    }
  },{root:$('#home'),rootMargin:'200px'});
  function card(rel,title,unsaved=false){
    const slot=slotFor(rel),inks=jacketInks[slot%jacketInks.length];
    const b=document.createElement('button');b.type='button';b.className='book';b.title=rel;b.setAttribute('aria-label','打开 '+rel);
    b.style.setProperty('--jacket',inks.paper);b.style.setProperty('--lettering',inks.type);
    if(listView){
      b.innerHTML='<span class="tiny-book"></span><span class="row-name"></span><span class="row-file"></span><span class="book-arrow"></span>';
      b.querySelector('.row-name').textContent=title;b.querySelector('.row-file').textContent=rel;
    }else{
      b.innerHTML='<span class="cover-wall"><span class="jacket"><span class="cover-title"></span><canvas aria-hidden="true"></canvas></span></span><span class="book-info"><span class="book-file"></span><span class="book-arrow"></span></span>';
      b.querySelector('.cover-title').textContent=title;b.querySelector('.book-file').textContent=rel;
      if(!unsaved&&marks.has(full(rel))){const mark=document.createElement('span');mark.className='cover-star';mark.innerHTML=icon('bookmark');b.querySelector('.jacket').append(mark);}
      const canvas=b.querySelector('canvas');canvas.width=1;canvas.height=1;canvas.dataset.slot=String(slot);canvas.dataset.title=title;observer.observe(canvas);
    }
    b.querySelector('.book-arrow').innerHTML=icon('arrow-up-right');
    b.onclick=()=>open(unsaved?null:rel);return b;
  }
  function render(){
    if($('#home').hidden)return;
    observer.disconnect();grid.replaceChildren();grid.dataset.layout=listView?'list':'grid';
    $('#grid-button').setAttribute('aria-pressed',String(!listView));$('#list-button').setAttribute('aria-pressed',String(listView));
    $('#shelf-all').setAttribute('aria-pressed',String(!onlyMarks));$('#shelf-stars').setAttribute('aria-pressed',String(onlyMarks));
    const term=search.value.trim().toLocaleLowerCase(),items=document.createDocumentFragment();
    const match=(rel,title)=>(title+' '+rel).toLocaleLowerCase().includes(term);
    let found=0;
    if(draft&&!onlyMarks&&match('未命名.md',activeTitle)){items.append(card('未命名.md',activeTitle,true));found++;}
    for(const rel of files){
      const path=full(rel),title=(path===activePath&&activeTitle)||titles.get(rel)||fallback(rel);
      if((onlyMarks&&!marks.has(path))||!match(rel,title))continue;
      if(++found<=limit)items.append(card(rel,title));
    }
    grid.append(items);more.hidden=found<=limit;
    $('#shelf-total').textContent=(files.length+Number(draft))+' 份文稿';
    const empty=$('#shelf-empty');empty.hidden=found>0;empty.textContent=term?'没有匹配的文稿。':onlyMarks?'在阅读页点击书签，可在这里找到文稿。':'打开 Markdown、TXT、PDF 或选择文稿文件夹。';
  }
  async function index(filesToRead,ticket){
    for(let i=0;i<filesToRead.length;i+=64){
      if(ticket!==generation)return;
      let results;
      try{results=await readTitles(filesToRead.slice(i,i+64));}catch{return;}
      if(ticket!==generation)return;
      for(const [rel,title] of Object.entries(results||{}))if(title)titles.set(rel,title);
      if(i===0||i+64>=filesToRead.length||search.value)render();
    }
  }
  function workspace(work,refresh=false){
    const next=work.path||'',names=work.files||[];
    if(next===root&&!refresh&&names.length===original.length&&names.every((n,i)=>original[i]===n))return;
    if(root!==next){titles=new Map();onlyMarks=false;search.value='';limit=48;}
    root=next;original=[...names];files=[...names];
    // Keep the four included volumes in their printed order, then use the workspace order.
    const order=n=>{const i=examples.indexOf(n);return i<0?examples.length:i;};
    files.sort((a,b)=>order(a)-order(b));render();void index(files,++generation);
  }
  function documentChanged(doc,title,dirty){
    activePath=key(doc.path||'');activeTitle=title||fallback(doc.name);draft=!activePath&&dirty;
    const rel=(doc.path||doc.name).replaceAll('\\','/');const base=root.replaceAll('\\','/').replace(/\/$/,'')+'/';
    const name=rel.toLowerCase().startsWith(base.toLowerCase())?rel.slice(base.length):doc.name;
    const slot=slotFor(name),signature=slot+'/'+activeTitle;
    if(activePath)titles.set(name,activeTitle);
    if(signature!==painted){
      const b=$('#jacket-home');b.style.setProperty('--jacket',jacketInks[slot%jacketInks.length].paper);paintJacket(b.querySelector('canvas'),slot,activeTitle);painted=signature;
    }
    const mark=$('#mark-document');mark.disabled=!activePath;const marked=marks.has(activePath);
    mark.setAttribute('aria-pressed',String(marked));mark.title=!activePath?'保存文稿后可添加书签':marked?'移除书签':'添加书签';mark.setAttribute('aria-label',mark.title);
  }
  $('#mark-document').onclick=()=>{
    if(!activePath)return;
    if(marks.has(activePath))marks.delete(activePath);else marks.add(activePath);
    remember('bookmarks',JSON.stringify([...marks]));const marked=marks.has(activePath),b=$('#mark-document');
    b.setAttribute('aria-pressed',String(marked));b.title=marked?'移除书签':'添加书签';b.setAttribute('aria-label',b.title);
  };
  search.oninput=()=>{limit=48;render();};
  $('#shelf-all').onclick=()=>{onlyMarks=false;limit=48;render();};
  $('#shelf-stars').onclick=()=>{onlyMarks=true;limit=48;render();};
  $('#grid-button').onclick=()=>{listView=false;remember('shelf-layout','grid');render();};
  $('#list-button').onclick=()=>{listView=true;remember('shelf-layout','list');render();};
  more.onclick=()=>{limit+=48;render();};
  return {workspace,render,documentChanged};
}
