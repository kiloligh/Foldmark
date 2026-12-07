import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {unzipSync} from 'fflate';

const sdkVersion='1.0.2535.41';
const packageUrl='https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/'+sdkVersion+'/microsoft.web.webview2.'+sdkVersion+'.nupkg';
const managed=['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'];
async function exists(file){try{await fs.access(file);return true;}catch{return false;}}
function download(url,file){
  execFileSync('curl.exe',['--fail','--location','--retry','3','--connect-timeout','15','--max-time','240','--output',file,url],{stdio:'inherit'});
}
export async function prepareRuntime(){
  if(process.platform!=='win32'||process.arch!=='x64')throw new Error('请使用 Windows x64 和 x64 版 Node.js 构建。');
  await fs.mkdir('runtime',{recursive:true});await fs.mkdir('app',{recursive:true});
  const dlls=[...managed,'WebView2Loader.dll'];
  if(!(await Promise.all(dlls.map(name=>exists(path.join('runtime',name))))).every(Boolean)){
    const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'foldmark-sdk-'));
    try{
      const archive=path.join(tmp,'sdk.nupkg');download(packageUrl,archive);
      const files=unzipSync(await fs.readFile(archive));
      for(const name of dlls){
        const entry=name==='WebView2Loader.dll'?'runtimes/win-x64/native/'+name:
          Object.keys(files).find(n=>/^lib\/net4\d+\//i.test(n)&&n.endsWith('/'+name));
        if(!files[entry])throw new Error('WebView2 包缺少 '+entry);
        await fs.writeFile(path.join('runtime',name),files[entry]);
      }
    }finally{await fs.rm(tmp,{recursive:true,force:true});}
  }
  await fs.copyFile('licenses/WebView2.txt','runtime/WEBVIEW2-LICENSE.txt');
  if(!await exists('runtime/node.exe'))await fs.copyFile(process.execPath,'runtime/node.exe');
  if(!await exists('runtime/NODE-LICENSE.txt')){
    const file=path.join(path.dirname(process.execPath),'LICENSE');
    if(await exists(file))await fs.copyFile(file,'runtime/NODE-LICENSE.txt');
    else download('https://raw.githubusercontent.com/nodejs/node/v'+process.versions.node+'/LICENSE','runtime/NODE-LICENSE.txt');
  }
}
