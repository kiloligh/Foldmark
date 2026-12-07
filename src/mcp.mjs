import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const index = process.argv.indexOf('--workspace');
if (index < 0 || !process.argv[index + 1]) throw new Error('需要 --workspace <文稿目录>');
const root = await fs.realpath(path.resolve(process.argv[index + 1]));
if (!(await fs.stat(root)).isDirectory()) throw new Error('工作区必须是目录。');
const isMarkdown = name => /\.(md|markdown|mdown|mkd)$/i.test(name);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const result = value => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });
const server = new McpServer({ name: 'foldmark', version: '1.2.0' });
const relSchema = z.string().min(1).describe('相对于工作区的 Markdown 文件路径');

async function resolveFile(rel) {
  const parts = rel.split(/[\\/]/);
  if (!isMarkdown(rel) || parts.some(part => !part || part === '.' || part === '..' || /[:*?"<>|\u0000-\u001f]/.test(part) || /[ .]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part))) {
    throw new Error('需要工作区内的 Markdown 相对路径。');
  }
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    try { if ((await fs.lstat(current)).isSymbolicLink()) throw new Error('路径包含链接。'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return current;
}
async function read(file) {
  if ((await fs.stat(file)).size > 16 * 1024 * 1024) throw new Error('文件超过 16 MB。');
  return fs.readFile(file);
}
function decode(bytes) {
  const bom = bytes.subarray(0,3).toString('hex') === 'efbbbf';
  const mark = bytes.subarray(0,2).toString('hex');
  const encoding = mark === 'fffe' ? 'utf-16le' : mark === 'feff' ? 'utf-16be' : 'utf-8';
  let text;
  try { text = new TextDecoder(encoding,{fatal:true}).decode(bytes); }
  catch { throw new Error('MCP 写入支持 UTF-8 和 UTF-16，请在编辑器中处理旧编码文件。'); }
  return { text, encoding, bom, crlf: text.includes('\r\n') };
}
function encode(text, previous) {
  const fmt = previous ? decode(previous) : {encoding:'utf-8'};
  const normalized = text.replace(/\r\n?/g,'\n').replace(/\n/g,fmt.crlf?'\r\n':'\n');
  if (fmt.encoding === 'utf-8') return Buffer.from((fmt.bom ? '\ufeff' : '') + normalized);
  const utf16 = Buffer.from('\ufeff'+normalized,'utf16le');
  return fmt.encoding === 'utf-16be' ? utf16.swap16() : utf16;
}
server.registerTool('list_documents',{description:'列出工作区中的 Markdown 文稿，可按文件名筛选并分页。',inputSchema:{query:z.string().default(''),offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(500).default(100)}},async({query,offset,limit})=>{
  const files=[], dirs=[''];
  while(dirs.length) {
    const dir=dirs.pop();
    for(const entry of await fs.readdir(path.join(root,dir),{withFileTypes:true})) {
      if(entry.isSymbolicLink() || entry.name.startsWith('.') || entry.name==='node_modules') continue;
      const rel=path.posix.join(dir,entry.name);
      if(entry.isDirectory()) dirs.push(rel);
      else if(entry.isFile() && isMarkdown(rel) && rel.toLowerCase().includes(query.toLowerCase())) files.push(rel);
    }
  }
  files.sort(); return result({total:files.length,files:files.slice(offset,offset+limit)});
});
server.registerTool('read_document',{description:'读取文稿内容和用于安全保存的版本指纹。',inputSchema:{path:relSchema}},async({path:rel})=>{
  const bytes=await read(await resolveFile(rel)); return result({path:rel,text:decode(bytes).text,revision:hash(bytes)});
});
server.registerTool('write_document',{description:'创建或保存文稿。创建时 revision 使用 new。更新时传入 read_document 返回的 revision。',inputSchema:{path:relSchema,text:z.string(),revision:z.string()}},async({path:rel,text,revision})=>{
  const file=await resolveFile(rel);
  const lock=file+'.foldmark.lock';
  const handle=await fs.open(lock,'wx').catch(e=>{if(e.code==='EEXIST') throw new Error('文稿正在保存，请重试。'); throw e;});
  const temp=path.join(path.dirname(file),'.foldmark-'+randomUUID()+'.tmp');
  try {
    let previous;
    try {previous=await read(file);} catch(e){if(e.code!=='ENOENT') throw e;}
    if((previous?hash(previous):'new')!==revision) throw new Error('文稿版本已改变，请重新读取。');
    const next=encode(text,previous);
    if(next.length>16*1024*1024) throw new Error('文件超过 16 MB。');
    await fs.writeFile(temp,next,{flag:'wx'});
    await fs.rename(temp,file);
    return result({path:rel,revision:hash(next)});
  } finally {
    await fs.rm(temp,{force:true}); await handle.close(); await fs.rm(lock,{force:true});
  }
});
await server.connect(new StdioServerTransport());
