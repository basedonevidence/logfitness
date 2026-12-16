import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
const root=process.cwd(),failures=[];let count=0;
function walk(directory){return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(directory,entry.name)):[path.join(directory,entry.name)]);}
for(const file of [...walk('assets'),...walk('app'),...walk('coach'),...walk('beheer'),...walk('lib'),...walk('scripts'),...(existsSync('api')?walk('api'):[]),'index.html','sw.js']){
 if(file.includes('vendor/')||!['.js','.mjs','.html'].includes(path.extname(file)))continue;
 const text=readFileSync(file,'utf8');
 const blocks=/\.m?js$/.test(file)?[text]:[...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match=>match[1]).filter(block=>block.trim());
 for(const block of blocks){count++;const result=spawnSync(process.execPath,['--input-type=module','--check'],{input:block,encoding:'utf8'});if(result.status!==0)failures.push(`${file}: ${result.stderr}`);}
 for(const [,url] of text.matchAll(/(?:src|href)=["'](\/[^"'?#$`{}]*)(?:[?#][^"']*)?["']/g)){
  if(url==='/runtime-config.json')continue;
  const target=path.join(root,url.endsWith('/')?url+'index.html':url);
  if(!existsSync(target))failures.push(`${file}: ontbrekend doel ${url}`);
 }
}
if(failures.length){console.error(failures.join('\n'));process.exitCode=1;}else console.log(`${count} scriptblokken geldig; vaste lokale paginadoelen bestaan.`);
