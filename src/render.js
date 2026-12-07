import MarkdownIt from 'markdown-it';
import math from '@vscode/markdown-it-katex';
import hl from 'highlight.js/lib/common';

const md=new MarkdownIt({html:false,linkify:true,typographer:false,highlight:(code,lang)=>{
  if(lang && hl.getLanguage(lang))return hl.highlight(code,{language:lang,ignoreIllegals:true}).value;
  return '';
}}).use(math.default ?? math,{throwOnError:false,trust:false});
md.core.ruler.after('inline','source-lines',state=>{
  state.tokens.forEach(t=>{if(t.map && t.nesting===1)t.attrSet('data-line',String(t.map[0]+1));});
});
export function preview(text,paper,path){
  const template=document.createElement('template');
  template.innerHTML=md.render(text);
  const content=template.content;
  const links=new Map(), counters=new Map();
  const headings=[...content.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((node,index)=>{
    const title=node.textContent.trim();
    const slug=title.toLowerCase().replace(/[^\p{L}\p{N}_\-\s]/gu,'').trim().replace(/\s+/g,'-');
    const n=counters.get(slug)||0;counters.set(slug,n+1);
    const alias=n?slug+'-'+n:slug;node.id='section-'+index;links.set(alias,node);
    return {node,title,level:Number(node.tagName[1]),line:Number(node.dataset.line)||1};
  });
  for(const img of content.querySelectorAll('img')){
    const raw=img.getAttribute('src')||'';
    if(!/^https:\/\//i.test(raw)&&!/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(raw)){
      if(/^[a-z]+:|^[/\\]/i.test(raw))img.removeAttribute('src');
      else {
        const relative=raw.split('#')[0].split('?')[0];
        img.src='https://media.foldmark.local/image?path='+relative.replaceAll('&','%26').replaceAll('+','%2B')+'&doc='+encodeURIComponent(path);
      }
    }
    const p=img.parentElement;
    if(p.tagName==='P'&&p.childNodes.length===1){p.classList.add('image-block');if(p.nextElementSibling?.matches('p')&&p.nextElementSibling.firstElementChild?.tagName==='EM')p.nextElementSibling.classList.add('caption');}
  }
  for(const li of content.querySelectorAll('li')){
    const parent=li.firstElementChild?.tagName==='P'?li.firstElementChild:li;
    const node=parent.firstChild;
    const match=node?.nodeType===3&&/^\[([ xX])\]\s+/.exec(node.textContent);
    if(!match)continue;
    node.textContent=node.textContent.slice(match[0].length);li.classList.add('task');
    const check=document.createElement('input');check.type='checkbox';check.checked=match[1]!==' ';check.setAttribute('aria-label','切换任务状态');check.dataset.taskLine=li.dataset.line||'';parent.prepend(check);
  }
  for(const table of content.querySelectorAll('table')){const wrap=document.createElement('div');wrap.className='table-scroll';table.replaceWith(wrap);wrap.append(table);}
  paper.replaceChildren(content);
  return {headings,links};
}
