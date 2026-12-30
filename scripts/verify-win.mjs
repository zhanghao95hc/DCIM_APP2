import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync,copyFileSync,realpathSync,statSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'

if(process.platform!=='win32')throw new Error('Windows x64 is required')
const root=resolve('.')
const key=randomUUID().replaceAll('-','')
const base=join(realpathSync.native(tmpdir()),'dcim-reviewer-check-'+key)
const output=resolve(process.env.DCIM_QA||'.cache/qa',key)
mkdirSync(base)
mkdirSync(output,{recursive:true})
const app='审稿人二号'
const home=base
console.log('Isolated test',app,home)
for(const [arg,dest] of [['--input','incoming.json']]){
  const i=process.argv.indexOf(arg)
  if(i>0)copyFileSync(resolve(process.argv[i+1]),join(home,dest))
}
for(const item of ['model','cpu','cancel','defense']){
  if(process.argv.includes('--'+item))writeFileSync(join(home,item+'.flag'),'1')
}
const launcher=join(root,app+'.cmd')
const job=spawnSync(process.env.ComSpec||'cmd.exe',['/d','/s','/c','""'+launcher+'" --self-test '+key+'"'],
  {cwd:base,windowsVerbatimArguments:true,encoding:'utf8',windowsHide:true,timeout:650000})
if(job.error)throw job.error
if(job.stdout||job.stderr)console.log(job.stdout,job.stderr)
const files=readdirSync(home)
for(const name of files){
  const file=join(home,name)
  if(!statSync(file).isFile()||!/\.(log|txt|result|pdf|png|zip|json)$/.test(name)||name==='incoming.json')continue
  if(/(\.log|\.result|result\.txt)$/.test(name))console.log(readFileSync(file,'utf8'))
  copyFileSync(file,join(output,name))
}
assert.equal(job.status,0,'The standalone launcher failed')
assert.match(readFileSync(join(home,'review.result'),'utf8'),/PASS\s*$/)

const pdf=readFileSync(join(home,files.find(s=>s.endsWith('.pdf'))))
assert.equal(pdf.subarray(0,5).toString(),'%PDF-')
assert(pdf.length>1500)
const exchange=JSON.parse(readFileSync(join(home,files.find(s=>s.endsWith('-Reviewer-task.json'))),'utf8'))
assert.equal(exchange.schema,'dcim.exchange/1')
assert.equal(exchange.from,'review')
if(process.argv.includes('--model'))assert(statSync(join(home,'response.txt')).size>40)
console.log('Artifacts',output)
