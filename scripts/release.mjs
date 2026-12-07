import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {zipSync} from 'fflate';
process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'));
const files={};
async function add(name){
  if((await fs.stat(name)).isDirectory()){for(const child of await fs.readdir(name))await add(name+'/'+child);}
  else files[name.replace(/^examples\//,'我的文稿/')]=new Uint8Array(await fs.readFile(name));
}
for(const name of ['Foldmark.exe','Foldmark.exe.config','LICENSE','README.md','docs/images','preview/index.html','app','runtime','examples'])await add(name);
const bytes=zipSync(files,{level:5}),name='Foldmark-win-x64.zip';
await fs.mkdir('release',{recursive:true});
await fs.writeFile('release/'+name,bytes);
await fs.writeFile('release/'+name+'.sha256',createHash('sha256').update(bytes).digest('hex')+'  '+name+'\n');
console.log('发布文件已写入 release/。');
