import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {prepareRuntime} from './prepare-runtime.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
await prepareRuntime();
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'foldmark-build-'));
const csc=path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const compile=(args)=>execFileSync(csc,['/nologo','/codepage:65001','/r:System.Web.dll',...args.map(a=>a.startsWith('/r:')?a.slice(0,3)+a.slice(3).replaceAll('/','\\'):a.endsWith('.cs')?path.resolve(a):a)],{stdio:'inherit'});
try{
  compile(['/target:exe','/r:System.Drawing.dll','/out:'+path.join(tmp,'art.exe'),'scripts/Artwork.cs']);
  execFileSync(path.join(tmp,'art.exe'),[path.join(tmp,'map.png'),path.join(tmp,'app.ico')]);
  const art=path.join('examples','附件','山脊地形.png');
  await fs.mkdir(path.dirname(art),{recursive:true});await fs.copyFile(path.join(tmp,'map.png'),art);
  for(const sample of ['把想法写成笔记.md','山径观察手记.md','写作指南.md','语法速查.md',path.join('附件','山脊地形.png')]){
    const target=path.join('我的文稿',sample);await fs.mkdir(path.dirname(target),{recursive:true});
    try{await fs.access(target);}catch{await fs.copyFile(path.join('examples',sample),target);}
  }
  compile(['/target:winexe','/platform:x64','/optimize+','/out:Foldmark.exe','/win32icon:'+path.join(tmp,'app.ico'),'/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:System.Web.Extensions.dll','/r:runtime/Microsoft.Web.WebView2.Core.dll','/r:runtime/Microsoft.Web.WebView2.WinForms.dll','native/Program.cs']);
}finally{await fs.rm(tmp,{recursive:true,force:true});}
await fs.copyFile('native/Foldmark.exe.config','Foldmark.exe.config');
for(const [file,target] of [['src/index.html','app/index.html'],['src/style.css','app/style.css'],['src/motion.css','app/motion.css'],['src/shelf.css','app/shelf.css'],['src/intro.js','app/intro.js'],['node_modules/katex/dist/katex.min.css','app/katex.min.css']])await fs.copyFile(file,target);
await fs.cp('node_modules/katex/dist/fonts','app/fonts',{recursive:true});
const html=await fs.readFile('src/index.html','utf8');
const names=new Set([...html.matchAll(/data-i="([^"]+)"/g)].map(m=>m[1]).concat(['circle-dot','file-text','circle-check','copy','arrow-up-right']));
const icons={};
for(const name of names){
  const file=await fs.readFile('node_modules/lucide/icons/'+name+'.svg','utf8');
  icons[name]=file.slice(file.indexOf('<svg')).replace(/class="[^"]+"/,'class="ico" aria-hidden="true"').trim();
}
const inputs=new Set();
async function bundle(options){
  const output=await build({bundle:true,minify:true,metafile:true,legalComments:'eof',logLevel:'warning',...options});
  Object.keys(output.metafile.inputs).forEach(file=>inputs.add(file));
}
await bundle({entryPoints:['src/ui.js'],outfile:'app/bundle.js',platform:'browser',target:'chrome114',define:{__ICONS__:JSON.stringify(icons)}});
for(const name of ['mcp','update']){
  const source=await fs.readFile('src/'+name+'.mjs','utf8');
  const imports=source.match(/^import .+?;$/gm).join('\n');
  const body=source.replace(/^import .+?;$/gm,'');
  await bundle({stdin:{contents:imports+'\n(async()=>{\n'+body+'\n})().catch(e=>{process.stderr.write(e.message);process.exitCode=1;});',sourcefile:name+'.mjs',resolveDir:root},platform:'node',format:'cjs',target:'node20',outfile:'runtime/'+name+'.cjs'});
}
const licenses=['Foldmark third-party notices\n\nMicrosoft Edge WebView2 SDK 1.0.2535.41, Microsoft Corporation.\nhttps://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2535.41\nNode.js license: runtime/NODE-LICENSE.txt\n'];
const packages=new Set(['node_modules/lucide','node_modules/katex']);
for(const file of inputs){
  const m=file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/);
  if(m)packages.add(m[1]);
}
for(const pkg of [...packages].sort()){
  const license=(await fs.readdir(pkg)).find(n=>/^licen[sc]e(?:\..+)?$/i.test(n));
  if(license)licenses.push(pkg+'\n\n'+await fs.readFile(path.join(pkg,license),'utf8'));
}
await fs.writeFile('runtime/THIRD-PARTY.txt',licenses.join('\n\n'));
console.log('已生成 Foldmark.exe、离线界面与 MCP 服务。');
