import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { unzipSync } from 'fflate';
import semver from 'semver';

const home=process.cwd(), version='1.3.0', assetName='Foldmark-win-x64.zip';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function request(url,timeout=25000) {
  const response=await fetch(url,{headers:{'User-Agent':'Foldmark/'+version,'Accept':'application/vnd.github+json'},signal:AbortSignal.timeout(timeout)});
  if(!response.ok) throw new Error(response.status===404?'仓库没有可读取的公开 Release。':response.status===403?'GitHub 暂时限制了请求，请稍后重试。':'GitHub 返回 HTTP '+response.status);
  return response;
}
async function latest() {
  const repo=process.env.FOLDMARK_REPO||'kiloligh/Foldmark';
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||repo.split('/').some(x=>x==='.'||x==='..'))throw new Error('请先填写 GitHub 仓库。');
  const rel=await (await request('https://api.github.com/repos/'+repo+'/releases/latest')).json();
  const parsed=semver.valid(rel.tag_name);
  if(!parsed) throw new Error('此 Release 标签不是有效的版本号，例如 v1.2.0。');
  const asset=rel.assets.find(a=>a.name===assetName);
  const url='https://github.com/'+repo+'/releases/tag/'+encodeURIComponent(rel.tag_name);
  return {version:parsed,newer:semver.gt(parsed,version),url,asset:asset?.browser_download_url||'',digest:asset?.digest||'',sum:rel.assets.find(a=>a.name===assetName+'.sha256')?.browser_download_url||''};
}
function allowed(file) {
  if(!file || file.split('/').some(p=>!p||p==='.'||p==='..'||/[\\:*?"<>|\u0000-\u001f]/.test(p)||/[ .]$/.test(p)))return false;
  return /^(Foldmark\.exe(\.config)?|app\/.+|runtime\/.+)$/.test(file);
}
async function stage(){
  const rel=await latest();
  if(!rel.newer||!rel.asset)throw new Error('此版本没有可安装的折页发布包。');
  const expected=rel.digest.startsWith('sha256:')?rel.digest.slice(7):(rel.sum?(await (await request(rel.sum)).text()).trim().split(/\s+/)[0]:'');
  if(!/^[0-9a-f]{64}$/i.test(expected))throw new Error('更新包缺少 SHA-256 校验值。');
  const bytes=Buffer.from(await (await request(rel.asset,120000)).arrayBuffer());
  if(createHash('sha256').update(bytes).digest('hex')!==expected.toLowerCase())throw new Error('更新包校验失败。');
  const entries=unzipSync(bytes,{filter:e=>!e.name.endsWith('/')&&allowed(e.name)});
  for(const needed of ['Foldmark.exe','Foldmark.exe.config','app/index.html','app/bundle.js','runtime/node.exe','runtime/mcp.cjs','runtime/update.cjs'])if(!entries[needed])throw new Error('更新包缺少 '+needed);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'foldmark-update-'));
  for(const [name,data] of Object.entries(entries)){
    const file=path.join(dir,'files',name);
    await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,data);
  }
  await fs.copyFile(process.execPath,path.join(dir,'node.exe'));await fs.copyFile(process.argv[1],path.join(dir,'update.cjs'));
  await fs.writeFile(path.join(dir,'plan.json'),JSON.stringify(Object.keys(entries)));
  return {version:rel.version,stage:dir};
}
async function apply(){
  const pid=Number(process.argv[3]), stageDir=process.env.FOLDMARK_STAGE;
  for(let i=0;i<150;i++){try{process.kill(pid,0);}catch{break;}await delay(200);if(i===149)throw new Error('应用未退出。');}
  const plan=JSON.parse(await fs.readFile(path.join(stageDir,'plan.json'),'utf8'));
  if(!plan.every(allowed))throw new Error('更新文件清单不正确。');
  const backups=[],created=[];
  try {
    for(const name of plan){
      const dst=path.join(home,name),bak=path.join(stageDir,'backup',name);
      await fs.mkdir(path.dirname(dst),{recursive:true});
      let existing=true;
      try {await fs.mkdir(path.dirname(bak),{recursive:true});await fs.copyFile(dst,bak);}
      catch(e){if(e.code!=='ENOENT')throw e;existing=false;}
      const pending=path.join(path.dirname(dst),'.foldmark-update-'+randomUUID()+'.tmp');
      try {
        await fs.copyFile(path.join(stageDir,'files',name),pending);
        await fs.rename(pending,dst);
      } finally {await fs.rm(pending,{force:true});}
      if(existing)backups.push([bak,dst]);else created.push(dst);
    }
  }catch(e){for(const [bak,dst] of backups.reverse())await fs.copyFile(bak,dst);for(const dst of created)await fs.rm(dst,{force:true});throw e;}
  if(process.env.FOLDMARK_TEST_INSTALL!=='1')restart();
}
function restart(){
  spawn(path.join(home,'Foldmark.exe'),[],{detached:true,stdio:'ignore',cwd:home,env:{...process.env,FOLDMARK_CLEANUP:process.env.FOLDMARK_STAGE}}).unref();
}
const action=process.argv[2];
try {
  const value=action==='check'?await latest():action==='stage'?await stage():action==='apply'?await apply():null;
  if(value)process.stdout.write(JSON.stringify(value));
}catch(e){
  const msg=e.name==='TimeoutError'||e.message==='fetch failed'?'无法连接 GitHub，请检查网络后重试。':e.message;
  if(action==='apply'){
    const logDir=path.join(process.env.LOCALAPPDATA||os.tmpdir(),'Foldmark');
    await fs.mkdir(logDir,{recursive:true});await fs.writeFile(path.join(logDir,'update-error.txt'),msg);
    if(process.env.FOLDMARK_TEST_INSTALL!=='1')restart();
  }
  process.stderr.write(msg);process.exitCode=1;
}
