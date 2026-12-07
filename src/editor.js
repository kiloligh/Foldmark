import {basicSetup} from 'codemirror';
import {EditorState,Prec} from '@codemirror/state';
import {EditorView,keymap,placeholder} from '@codemirror/view';
import {markdown,markdownLanguage} from '@codemirror/lang-markdown';
import {languages} from '@codemirror/language-data';
import {syntaxHighlighting,HighlightStyle} from '@codemirror/language';
import {tags as t} from '@lezer/highlight';
import {undo,redo,indentWithTab} from '@codemirror/commands';
import {openSearchPanel} from '@codemirror/search';

const colors=HighlightStyle.define([{tag:[t.heading,t.strong],color:'var(--accent-ink)',fontWeight:'bold'},{tag:t.emphasis,fontStyle:'italic'},{tag:[t.link,t.url],color:'var(--accent-ink)',textDecoration:'underline'},{tag:[t.processingInstruction,t.meta,t.punctuation],color:'var(--muted)'},{tag:t.monospace,color:'var(--accent)'}]);
const phrases={'Find':'查找','Replace':'替换','next':'下一处','previous':'上一处','all':'全选','replace':'替换','replace all':'全部替换','match case':'区分大小写','regexp':'正则','by word':'全词','close':'关闭','current match':'当前匹配','on line':'行','Go to line':'跳到行'};
export function createEditor(parent,onChange,onCursor){
  let view;
  let plain=false;
  const setup=text=>EditorState.create({doc:text,extensions:[
    basicSetup,plain?[]:markdown({base:markdownLanguage,codeLanguages:languages}),EditorView.lineWrapping,EditorState.phrases.of(phrases),syntaxHighlighting(colors),
    placeholder(plain?'输入纯文本…':'写下第一行 Markdown…'),keymap.of([indentWithTab]),
    Prec.highest(keymap.of([{key:'Mod-b',run:()=>format('bold')},{key:'Mod-i',run:()=>format('italic')}])),
    EditorView.contentAttributes.of({'aria-label':plain?'纯文本':'Markdown 源码',spellcheck:'false'}),
    EditorView.updateListener.of(u=>{if(u.docChanged)onChange(u.state.doc.toString());if(u.selectionSet||u.docChanged)onCursor();})]});
  view=new EditorView({state:setup(''),parent});
  function format(name){
    if(name==='undo')return undo(view);if(name==='redo')return redo(view);
    if(plain)return false;
    const {from,to}=view.state.selection.main;const doc=view.state.doc;
    const prefixes={heading:'## ',quote:'> ',list:'- ',check:'- [ ] '};
    if(prefixes[name]) {
      const start=doc.lineAt(from),end=doc.lineAt(to>from?to-1:to);
      const changes=[];for(let line=start.number;line<=end.number;line++)changes.push({from:doc.line(line).from,insert:prefixes[name]});
      view.dispatch({changes});view.focus();return true;
    }
    const pair={bold:['**','**','加粗文字'],italic:['*','*','斜体文字'],link:['[','](https://)','链接文字'],code:['\x60','\x60','代码']}[name];
    if(!pair)return false;
    const selected=doc.sliceString(from,to)||pair[2];
    view.dispatch({changes:{from,to,insert:pair[0]+selected+pair[1]},selection:{anchor:from+pair[0].length,head:from+pair[0].length+selected.length}});view.focus();return true;
  }
  return {view,reset:(text,plainText=false)=>{plain=plainText;view.setState(setup(text));},format,search:()=>openSearchPanel(view)};
}
