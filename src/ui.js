import {createEditor} from './editor.js';
import {preview} from './render.js';
import {EditorView} from '@codemirror/view';
import {showDocument,showMode} from './motion.js';
import {createShelf} from './shelf.js';
import {createMinimap} from './minimap.js';

const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const escHtml=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons=__ICONS__;
function icon(name){return icons[name]||'';}
for(const el of all('[data-i]'))el.outerHTML=icon(el.dataset.i);
const bridge=window.chrome.webview, waiting=new Map();let seq=0;
function api(op,args={},files){
  return new Promise((resolve,reject)=>{const id=String(++seq);waiting.set(id,{resolve,reject});const msg={id,op,...args};try{if(files)bridge.postMessageWithAdditionalObjects(msg,files);else bridge.postMessage(msg);}catch(e){waiting.delete(id);reject(e);}});
}
let toastTimer;
function toast(message){const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4400);}
const report=e=>toast(e.message||String(e));
function action(fn){return async(...args)=>{try{await fn(...args);}catch(e){report(e);}};}
function local(key,def){try{return localStorage.getItem('foldmark.'+key)??def;}catch{return def;}}
function remember(key,value){try{localStorage.setItem('foldmark.'+key,value);}catch{}}
let doc={path:'',name:'未命名.md',text:'',encoding:'UTF-8'},work={files:[]},source='',base='',mode=local('mode','read'),ready=false,transitioning=false,dirty=false,renderTimer,draftTimer,repo='',version='',updated=null,sectionMap={headings:[],links:new Map()},guardScroll=0;
const kind=name=>/\.pdf$/i.test(name)?'pdf':/\.txt$/i.test(name)?'txt':'md';
const editor=createEditor($('#editor'),changed,position);
const readPane=$('#read-pane'),paper=$('#paper');
const headingBar=$('#heading-bar'),headingText=$('#heading-text');
const mini=createMinimap($('#mini'),readPane,$('.sheet'));
const wide=matchMedia('(min-width: 961px)'),outlinePanel=$('.outline-wrap');
const shelf=createShelf({icon,local,remember,readTitles:files=>api('shelfTitles',{files}),open:action(async rel=>{
  if(rel===null||doc.path.toLowerCase()===((work.path||'').replace(/[\\/]$/,'')+'\\'+rel.replaceAll('/','\\')).toLowerCase()){
    showScreen(false);if(rel!==null&&!dirty)setMode('read');return;
  }
  if(await changeDoc('select',{file:rel}))setMode('read');
})});
function layoutOutline(){
  const margin=wide.matches&&mode==='read'&&!document.body.classList.contains('is-focused');
  const slot=$(margin?'#margin-tools':'#rail-outline');
  if(outlinePanel.parentElement!==slot)slot.append(outlinePanel);
  $('#margin-tools').hidden=!margin;
}
wide.addEventListener('change',layoutOutline);
function showScreen(home){
  if(home)setFocus(false);
  $('#home').hidden=!home;$('.shell').hidden=home;document.body.dataset.screen=home?'home':'desk';
  $('#home-tab').setAttribute('aria-current',home?'page':'false');$('#desk-tab').setAttribute('aria-current',home?'false':'page');
  hideMobile();$('#menu').hidden=true;
  if(home){if(renderTimer)render();shelf.render();$('#home-title').focus({preventScroll:true});}
  else{editor.view.requestMeasure();mini.refresh();requestAnimationFrame(scrollStatus);}
}
function setFocus(enabled){
  document.body.classList.toggle('is-focused',enabled);
  $('#focus-reader').setAttribute('aria-pressed',String(enabled));
  $('#focus-reader').title=enabled?'退出专注模式（F8）':'专注模式（F8）';
  $('#focus-reader').setAttribute('aria-label',enabled?'退出专注模式':'专注模式');
  if(enabled)document.body.classList.remove('show-side');
  sidebarState();layoutOutline();mini.refresh();editor.view.requestMeasure();
}
const draftKey=p=>'foldmark.draft.'+(p||'$new');
function saveDraft(){
  clearTimeout(draftTimer);
  try { if(dirty)localStorage.setItem(draftKey(doc.path),JSON.stringify({text:source,rev:doc.revision}));else localStorage.removeItem(draftKey(doc.path)); }
  catch {if(dirty)toast('本地草稿空间不足，请按 Ctrl + S 保存文稿。');}
}
function changed(value){
  source=value;const was=dirty;dirty=source!==base;
  if(was!==dirty)status();
  clearTimeout(renderTimer);renderTimer=setTimeout(render,source.length>160000?320:105);
  clearTimeout(draftTimer);draftTimer=setTimeout(saveDraft,300);
}
function status(){
  const state=$('#save-status');state.classList.toggle('dirty',dirty);
  state.innerHTML=icon(dirty?'circle-dot':doc.path?'circle-check':'file-text')+'<span>'+(dirty?'未保存':kind(doc.name)==='pdf'?'只读':doc.path?'已保存':'新文稿')+'</span>';
  $('#crumb-name').textContent=doc.name+(dirty?' •':'');$('#encoding').textContent=doc.encoding;
  api('title',{name:(dirty?'● ':'')+doc.name}).catch(report);
}
function position(){
  if(!editor)return;const state=editor.view.state,pos=state.selection.main.head,line=state.doc.lineAt(pos);
  $('#cursor-stat').textContent=mode==='read'?'':'行 '+line.number+'，列 '+(pos-line.from+1);
}
function render(){
  clearTimeout(renderTimer);renderTimer=null;
  const format=kind(doc.name);
  if(format==='pdf'){
    paper.replaceChildren(headingBar);sectionMap={headings:[],links:new Map()};renderOutline();
    shelf.documentChanged(doc,doc.name.replace(/\.pdf$/i,''),false);return;
  }
  if(format==='txt'){
    const text=document.createElement('div');text.className='plain-text';text.textContent=source;
    paper.replaceChildren(text);sectionMap={headings:[],links:new Map()};
  }else sectionMap=preview(source,paper,doc.path);
  renderOutline();
  // Count ideographs independently even when adjacent to Latin words.
  const plain=paper.textContent.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu,' $& ');
  const count=(plain.match(/[\p{L}\p{N}]+/gu)||[]).length;
  let title=paper.firstElementChild;
  const hasTitle=title?.tagName==='H1';
  if(!hasTitle){title=document.createElement('h1');title.textContent=doc.name.replace(/\.[^.]+$/,'');}
  headingText.replaceChildren(title);
  if(hasTitle)headingBar.dataset.line=title.dataset.line||'1';else delete headingBar.dataset.line;
  paper.prepend(headingBar);$('#paper-count').textContent=count.toLocaleString()+' 字';
  shelf.documentChanged(doc,title.textContent,dirty);mini.rebuild();
  $('#stat-count').textContent=count.toLocaleString()+' 字';$('#reading-time').textContent='约 '+Math.max(1,Math.ceil(count/380))+' 分钟';
  if(!$('#read-find').hidden)findMatches(false);scrollStatus();
}
function renderOutline(){
  const out=$('#outline');out.replaceChildren();
  const min=sectionMap.headings.reduce((level,h)=>Math.min(level,h.level),6);
  sectionMap.headings.forEach((h,i)=>{
    const b=document.createElement('button');b.className='outline-link';b.title=h.title;b.textContent=h.title;b.style.paddingLeft=(10+Math.min(3,h.level-min)*11)+'px';
    b.onclick=()=>{hideMobile();goLine(h.line,h.node);};out.append(b);
  });
  if(!out.childNodes.length)out.innerHTML='<span class="empty">暂无标题</span>';
}
function goLine(n,node){
  if(mode!=='read'){const line=editor.view.state.doc.line(Math.min(n,editor.view.state.doc.lines));editor.view.dispatch({selection:{anchor:line.from},effects:EditorView.scrollIntoView(line.from,{y:'start',yMargin:14})});}
  if(mode!=='edit'&&node){guardScroll=performance.now()+125;node.scrollIntoView({block:'start'});}
}
function scrollStatus(){
  mini.position();
  const el=mode==='edit'?editor.view.scrollDOM:readPane;
  const total=el.scrollHeight-el.clientHeight;
  $('#progress').textContent=(total>1?Math.min(100,Math.round(el.scrollTop*100/total)):0)+'%';
  const first=mode==='edit'?editor.view.state.doc.lineAt(editor.view.viewport.from).number:null;
  let i=0;sectionMap.headings.forEach((h,n)=>{if(mode==='edit'?h.line<=first:h.node.getBoundingClientRect().top<=readPane.getBoundingClientRect().top+80)i=n;});
  all('.outline-link').forEach((el,n)=>el.classList.toggle('active',n===i));
}
function mappedBlocks(){return [...paper.children].filter(el=>el.dataset.line);}
function syncScroll(fromEditor){
  scrollStatus();if(mode!=='split'||performance.now()<guardScroll)return;
  const ed=editor.view,es=ed.scrollDOM;
  const anchors=[{edit:0,read:0}];
  for(const el of mappedBlocks()){
    const n=Number(el.dataset.line);
    if(n>ed.state.doc.lines)continue;
    const x=ed.lineBlockAt(ed.state.doc.line(n).from).top+ed.documentPadding.top;
    const y=el.getBoundingClientRect().top-readPane.getBoundingClientRect().top+readPane.scrollTop;
    if(x>0&&y>0)anchors.push({edit:x,read:y});
  }
  const end={edit:Math.max(0,es.scrollHeight-es.clientHeight),read:Math.max(0,readPane.scrollHeight-readPane.clientHeight)};
  const points=anchors.filter(a=>a.edit<end.edit&&a.read<end.read);points.push(end);if(points.length<2)return;
  const side=fromEditor?'edit':'read',other=fromEditor?'read':'edit',pos=fromEditor?es.scrollTop:readPane.scrollTop;
  let j=1;while(j<points.length-1&&points[j][side]<pos)j++;
  const a=points[j-1],b=points[j],frac=Math.max(0,Math.min(1,(pos-a[side])/Math.max(1,b[side]-a[side])));
  const target=fromEditor?readPane:es;guardScroll=performance.now()+45;target.scrollTop=a[other]+frac*(b[other]-a[other]);
}
readPane.addEventListener('scroll',()=>syncScroll(false),{passive:true});editor.view.scrollDOM.addEventListener('scroll',()=>syncScroll(true),{passive:true});
function setMode(next,focus=false){
  const previous=mode;
  mode=kind(doc.name)==='pdf'?'read':['edit','split','read'].includes(next)?next:'read';if(kind(doc.name)!=='pdf')remember('mode',mode);$('#panes').dataset.mode=mode;
  $('.modes').dataset.selected=mode;
  layoutOutline();mini.refresh();
  all('[data-mode]').filter(b=>b.tagName==='BUTTON').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  if(mode!=='read')closeFind();editor.view.requestMeasure();if(focus&&mode!=='read')editor.view.focus();position();requestAnimationFrame(scrollStatus);
  if(ready)showMode(previous,mode);
}
const drawerWidth=matchMedia('(max-width: 800px)');
function sidebarState(){
  const open=!document.body.classList.contains('is-focused')&&(drawerWidth.matches?document.body.classList.contains('show-side'):!document.body.classList.contains('hide-side'));
  const sidebar=$('#sidebar'),toggle=$('#toggle-side');
  if(!open && sidebar.contains(document.activeElement))toggle.focus({preventScroll:true});
  sidebar.inert=!open;
  $('#veil').tabIndex=drawerWidth.matches&&open?0:-1;
  toggle.setAttribute('aria-expanded',String(open));
}
function hideMobile(){document.body.classList.remove('show-side');sidebarState();}
drawerWidth.addEventListener('change',hideMobile);
function filesList(){
  $('#workspace-name').textContent=work.name||work.path;$('#folder').title='选择工作区：'+work.path;$('#crumb-folder').textContent=work.name||work.path;
  const list=$('#files');list.replaceChildren();
  for(const rel of work.files){
    const b=document.createElement('button');b.className='file';const p=work.path.replace(/[\\/]$/,'')+'\\'+rel.replaceAll('/','\\');
    b.classList.toggle('active',p.toLowerCase()===doc.path.toLowerCase());b.title=rel;b.innerHTML=icon('file-text')+'<span>'+escHtml(rel)+'</span>';
    b.onclick=action(()=>p.toLowerCase()===doc.path.toLowerCase()?hideMobile():changeDoc('select',{file:rel}));list.append(b);
  }
  if(!work.files.length)list.innerHTML='<p class="empty">此目录还没有 Markdown、TXT 或 PDF 文稿。</p>';
}
async function refresh(){work=await api('workspace');filesList();shelf.workspace(work,true);}
function loadDoc(next,recover=true){
  clearTimeout(renderTimer);clearTimeout(draftTimer);doc=next;source=base=doc.text;dirty=false;
  let recovered=false;
  if(recover&&kind(doc.name)!=='pdf'){try{const d=JSON.parse(localStorage.getItem(draftKey(doc.path)));if(d&&d.text!==base){source=d.text;dirty=true;recovered=true;toast(d.rev===doc.revision?'已恢复上次未保存的草稿。':'已恢复草稿，磁盘版本已变化。请另存为以保留两个版本。');if(d.rev!==doc.revision)draftConflict=true;}}catch{}}
  configureFormat();shelf.workspace(work);editor.reset(source,kind(doc.name)==='txt');render();status();filesList();closeFind();$('#external-bar').hidden=true;
  readPane.scrollTop=0;editor.view.scrollDOM.scrollTop=0;position();
  if(recovered&&mode==='read')setMode('split');
}
function configureFormat(){
  const format=kind(doc.name), pdf=format==='pdf',pane=$('#pdf-pane');
  document.body.dataset.kind=format;pane.hidden=!pdf;pane.replaceChildren();
  const mark=$('#mark-document');
  if(pdf){
    $('#focus-reader').before(mark);
    const frame=document.createElement('iframe');frame.title=doc.name;frame.src=doc.pdfUrl;pane.append(frame);
    setMode('read');
  }else $('.sheet').prepend(mark);
  $('#edit-pane').setAttribute('aria-label',format==='txt'?'纯文本编辑器':'Markdown 编辑器');
}
let draftConflict=false,saving;
async function save(as=false){
  if(kind(doc.name)==='pdf')return false;
  if(saving)return saving;
  if(draftConflict&&!as){toast('磁盘版本已变化，请使用「另存为」保存恢复的草稿。');return false;}
  saving=(async()=>{
    const snapshot=source,old=doc.path;
    const val=await api('save',{text:snapshot,as:String(as)});
    if(!val)return false;
    const previousKind=kind(doc.name);Object.assign(doc,val);if(kind(doc.name)!==previousKind){configureFormat();editor.reset(source,kind(doc.name)==='txt');}doc.text=base=snapshot;dirty=source!==base;draftConflict=false;localStorage.removeItem(draftKey(old));saveDraft();status();await refresh();render();$('#external-bar').hidden=true;return true;
  })();try{return await saving;}finally{saving=null;}
}
async function guard(){
  if(saving)await saving;
  if(!dirty)return true;
  const decision=await api('dirtyDialog');if(decision==='save')return save();return decision==='discard';
}
async function changeDoc(op,args={},files){
  if(transitioning)return;transitioning=true;
  try{
    if(!await guard())return;
    const old=doc.path;let next;
    if(op==='folder'){
      const w=await api('folder');if(!w)return;work=w;next=await api('new');
    }else next=await api(op,args,files);
    if(!next)return;
    const previousMode=mode;
    localStorage.removeItem(draftKey(old));draftConflict=false;work=await api('workspace');loadDoc(next);hideMobile();if(op==='new')setMode('edit',true);
    showScreen(op==='folder');if(op!=='folder'&&mode===previousMode)showDocument($('#panes'));
    return true;
  }finally{transitioning=false;}
}
let focusCheck=false;
bridge.addEventListener('message',async e=>{
  const data=e.data;if(data.id){const cb=waiting.get(data.id);if(cb){waiting.delete(data.id);data.error?cb.reject(new Error(data.error)):cb.resolve(data.value);}return;}
  if(data.evt==='closeRequest'){
    try{if(transitioning||!await guard()){await api('cancelClose');return;}localStorage.removeItem(draftKey(doc.path));await api('close');}catch(e){report(e);await api('cancelClose');}
  }else if(data.evt==='focus'&&ready&&!transitioning&&!focusCheck&&!saving){
    focusCheck=true;try{if(await api('changed'))$('#external-bar').hidden=false;}catch{}finally{focusCheck=false;}
  }
});
paper.addEventListener('click',action(async e=>{
  const check=e.target.closest('[data-task-line]');
  if(check){const n=Number(check.dataset.taskLine);if(n&&n<=editor.view.state.doc.lines){const line=editor.view.state.doc.line(n);const m=/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])\]/.exec(line.text);if(m)editor.view.dispatch({changes:{from:line.from+m[1].length,to:line.from+m[1].length+1,insert:check.checked?'x':' '}});}return;}
  const a=e.target.closest('a');if(!a)return;e.preventDefault();const link=a.getAttribute('href')||'';
  if(link.startsWith('#')){const key=decodeURIComponent(link.slice(1));(sectionMap.links.get(key)||sectionMap.links.get(key.toLowerCase()))?.scrollIntoView();return;}
  if(/^https?:\/\//i.test(link))return api('external',{url:link});
  const [file,hash]=link.split('#');if(/\.(md|markdown|mdown|mkd|txt|pdf)$/i.test(file)){await changeDoc('link',{file:decodeURIComponent(file)});if(hash)sectionMap.links.get(decodeURIComponent(hash))?.scrollIntoView();}
  else toast('此链接没有指向支持的文稿或网页。');
}));
let matches=[],matchIndex=0;
function findMatches(jump=true){
  matches=[];matchIndex=0;const term=$('#find-term').value.toLocaleLowerCase();
  if(term){const walk=document.createTreeWalker(paper,NodeFilter.SHOW_TEXT);let node;while((node=walk.nextNode())){const data=node.textContent.toLocaleLowerCase();let start=0;while((start=data.indexOf(term,start))!==-1){const range=new Range();range.setStart(node,start);range.setEnd(node,start+term.length);matches.push(range);start+=term.length;}}}
  CSS.highlights.set('fold-find',new Highlight(...matches));displayMatch(jump);
}
function displayMatch(jump){
  CSS.highlights.delete('fold-current');if(matches.length){const r=matches[matchIndex];CSS.highlights.set('fold-current',new Highlight(r));if(jump)readPane.scrollTop+=r.getBoundingClientRect().top-readPane.getBoundingClientRect().top-readPane.clientHeight*.35;}
  $('#find-count').textContent=matches.length?(matchIndex+1)+' / '+matches.length:$('#find-term').value?'无匹配':'';
}
function stepFind(step){if(matches.length){matchIndex=(matchIndex+matches.length+step)%matches.length;displayMatch(true);}}
function closeFind(){$('#read-find').hidden=true;CSS.highlights.delete('fold-find');CSS.highlights.delete('fold-current');}
function find(replace=false){if(kind(doc.name)==='pdf')return;if(mode==='read'&&!replace){$('#read-find').hidden=false;$('#find-term').focus();$('#find-term').select();findMatches(false);}else{if(mode==='read')setMode('split');editor.search();setTimeout(()=>{const box=$(replace?'.cm-search input[name=replace]':'.cm-search input[name=search]');box?.focus();},0);}}
function appearance(){
  const value=local('theme','light');$('#theme').value=value;document.documentElement.toggleAttribute('data-dark',value==='dark'||(value==='system'&&matchMedia('(prefers-color-scheme: dark)').matches));
  const size=local('size','17');$('#font-size').value=size;document.documentElement.style.setProperty('--paper-size',size+'px');mini.refresh();
}
async function settings(mcp=false){
  hideMobile();$('#menu').hidden=true;$('#settings-body').hidden=mcp;$('#mcp-body').hidden=!mcp;$('#modal-title').textContent=mcp?'MCP 工具':'设置';$('#repo').value=repo;$('#version').textContent='v'+version;
  if(mcp)$('#mcp-config').value=JSON.stringify(await api('mcp'),null,2);
  if(!$('#preferences').open)$('#preferences').showModal();
}
async function saveRepo(){
  let value=$('#repo').value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
  if(value&&!/^[\w.-]+\/[\w.-]+$/.test(value))throw new Error('请输入 owner/repository 或完整 GitHub 仓库网址。');
  if(value!==repo){updated=null;$('#update-actions').replaceChildren();}await api('repo',{value});repo=value;$('#repo').value=value;
}
let checking=false;
async function checkUpdate(e){e.preventDefault();if(checking)return;checking=true;const out=$('#update-result'),actions=$('#update-actions');actions.replaceChildren();
  $('#check-update').disabled=true;try{await saveRepo();if(!repo)throw new Error('请先填写发布折页版本的仓库。');out.textContent='正在检查 GitHub Releases…';updated=await api('check');
    out.textContent=updated.newer?'发现新版本 v'+updated.version:'当前已是最新版本。';
    if(updated.newer){const page=document.createElement('button');page.className='secondary';page.textContent='查看发布说明';page.onclick=action(()=>api('external',{url:updated.url}));actions.append(page);
      if(updated.asset){const install=document.createElement('button');install.className='accent';install.textContent='下载并安装';actions.append(install);install.onclick=action(async()=>{
        install.disabled=true;try{out.textContent='正在下载并校验更新包…';await api('stage');out.textContent='更新已就绪，重启后安装。';install.textContent='重启安装';install.onclick=action(async()=>{if(await guard()){localStorage.removeItem(draftKey(doc.path));await api('install');}});}catch(e){out.textContent=e.message;}finally{install.disabled=false;}
      });}
    }
  }catch(err){out.textContent=err.message;}finally{checking=false;$('#check-update').disabled=false;}
}
function printDocument(){if(kind(doc.name)==='pdf')return;render();return api('print');}
const commands={find:()=>find(),replace:()=>find(true),saveAs:()=>save(true),print:printDocument,settings:()=>settings()};
const bind=(sel,fn)=>$(sel).addEventListener('click',action(fn));
for(const sel of ['#home-tab','#brand-home','#jacket-home'])bind(sel,()=>showScreen(true));
bind('#desk-tab',()=>showScreen(false));bind('#home-open',()=>changeDoc('open'));bind('#home-folder',()=>changeDoc('folder'));
bind('#global-new',()=>changeDoc('new'));bind('#global-mcp',()=>settings(true));bind('#global-prefs',()=>settings());
bind('#focus-reader',()=>setFocus(!document.body.classList.contains('is-focused')));
bind('#new',()=>changeDoc('new'));bind('#open',()=>changeDoc('open'));bind('#folder',()=>changeDoc('folder'));bind('#refresh',refresh);bind('#save',()=>save());bind('#mcp',()=>settings(true));bind('#settings',()=>settings());bind('#dismiss',()=>$('#preferences').close());
bind('#toggle-side',()=>{document.body.classList.toggle(drawerWidth.matches?'show-side':'hide-side');sidebarState();});bind('#veil',hideMobile);
bind('#more',()=>$('#menu').hidden=!$('#menu').hidden);document.addEventListener('click',e=>{if(!e.target.closest('#menu,#more'))$('#menu').hidden=true;});
all('[data-cmd]').forEach(b=>b.onclick=action(()=>{$('#menu').hidden=true;return commands[b.dataset.cmd]();}));
all('.modes button').forEach(b=>b.onclick=()=>setMode(b.dataset.mode,true));all('[data-format]').forEach(b=>b.onclick=()=>editor.format(b.dataset.format));
bind('#reload',()=>changeDoc('reload'));bind('#keep',()=>$('#external-bar').hidden=true);
bind('#find-next',()=>stepFind(1));bind('#find-prev',()=>stepFind(-1));bind('#find-close',closeFind);$('#find-term').oninput=()=>findMatches();
$('#find-term').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();stepFind(e.shiftKey?-1:1);}};
$('#theme').onchange=e=>{remember('theme',e.target.value);appearance();};$('#font-size').onchange=e=>{remember('size',e.target.value);appearance();};matchMedia('(prefers-color-scheme: dark)').onchange=appearance;
$('#updates').onsubmit=checkUpdate;bind('#save-repo',async()=>{try{await saveRepo();$('#update-result').textContent='仓库地址已保存。';}catch(e){$('#update-result').textContent=e.message;}});
bind('#copy-config',async()=>{await api('copy',{text:$('#mcp-config').value});$('#copy-config').textContent='已复制';setTimeout(()=>$('#copy-config').innerHTML=icon('copy')+'复制配置',1500);});
document.addEventListener('keydown',e=>{
  if(e.key==='F8'&&!$('#preferences').open){e.preventDefault();showScreen(false);setFocus(!document.body.classList.contains('is-focused'));return;}
  if(e.key==='Escape'&&!$('#preferences').open&&document.body.classList.contains('is-focused'))setFocus(false);
  if(e.key==='Escape'){$('#menu').hidden=true;closeFind();hideMobile();}
  if($('#preferences').open||!e.ctrlKey||e.altKey)return;
  if(!$('#home').hidden){
    if(e.key.toLowerCase()==='f'){e.preventDefault();$('#shelf-query').focus();return;}
    if(['1','2','3','h','p','s'].includes(e.key.toLowerCase()))showScreen(false);
  }
  const key=e.key.toLowerCase(),fn=({s:()=>save(e.shiftKey),o:()=>changeDoc('open'),n:()=>changeDoc('new'),f:()=>find(),h:()=>find(true),p:printDocument,'1':()=>setMode('edit',true),'2':()=>setMode('split',true),'3':()=>setMode('read')})[key];
  if(fn){e.preventDefault();e.stopPropagation();action(fn)();}
},true);
let dragDepth=0;
document.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();dragDepth++;$('#drag').hidden=false;}});
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
document.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('#drag').hidden=true;}});
document.addEventListener('drop',action(async e=>{e.preventDefault();dragDepth=0;$('#drag').hidden=true;const f=e.dataTransfer.files[0];if(f)await changeDoc('drop',{},[f]);}));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&ready)saveDraft();});
appearance();
sidebarState();
document.body.classList.add('hide-side');sidebarState();
action(async()=>{
  const s=await api('start');
  work=s.workspace;repo=s.repo||'kiloligh/Foldmark';version=s.version;
  loadDoc(s.doc);setMode(mode);ready=true;showScreen(!s.openRequested&&!dirty);
  if(s.openError)toast(s.openError);
  if(s.updateError){await settings();$('#update-result').textContent='安装更新失败：'+s.updateError;}
})();
