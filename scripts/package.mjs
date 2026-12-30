import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync,cpSync,readdirSync,statSync,unlinkSync} from 'node:fs'
import {join,resolve,basename} from 'node:path'
import {spawnSync} from 'node:child_process'
import {examples} from './examples.mjs'
import {launch} from './qa-server.mjs'
import {createHash} from 'node:crypto'
const root=resolve('release/审稿人二号')
const runtime=join(root,'Runtime'),app=join(runtime,'app'),licenses=join(runtime,'Licenses')
const web='.cache/webview', inf='.cache/inference'
const full=process.argv.includes('--full')
for(const folder of [runtime,licenses,'.cache/package'])mkdirSync(folder,{recursive:true})
if(!existsSync(web+'/lib/net462'))throw Error('Fetch the Windows dependencies using npm run fetch:desktop')
for(const name of ['Core','WinForms']){
  const lib='Microsoft.Web.WebView2.'+name+'.dll'
  copyFileSync(web+'/lib/net462/'+lib,join(runtime,lib))
}
copyFileSync(web+'/runtimes/win-x64/native/WebView2Loader.dll',join(runtime,'WebView2Loader.dll'))
for(const f of ['LICENSE.txt','NOTICE.txt'])copyFileSync(join(web,f),join(licenses,'WebView2-'+f))
for(const lib of ['react','react-dom','scheduler','lucide-react','fflate','idb-keyval','pdfjs-dist']){
  copyFileSync('node_modules/'+lib+'/'+(lib==='idb-keyval'?'LICENCE':'LICENSE'),join(licenses,lib+'.txt'))
}
const assets=join(app,'assets')
if(existsSync(assets))for(const f of readdirSync(assets)){
  if(!existsSync('dist/assets/'+f)&&/^[\w.-]+-[\w-]{8}\.(css|js|mjs)$/.test(f))unlinkSync(join(assets,f))
}
mkdirSync(assets,{recursive:true})
for(const file of ['index.html','review.svg'])copyFileSync(join('dist',file),join(app,file))
for(const file of readdirSync('dist/assets')){
  if(!/^[\w.-]+-[\w-]{8}\.(css|js|mjs)$/.test(file))throw Error('Unexpected UI asset: '+file)
  copyFileSync(join('dist/assets',file),join(assets,file))
}
for(const part of ['standard_fonts','cmaps','wasm'])cpSync(join('node_modules/pdfjs-dist',part),join(app,part),{recursive:true})
const html=readFileSync(join(app,'index.html'),'utf8').replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'">`)
writeFileSync(join(app,'index.html'),html)
copyFileSync('README.md',join(root,'使用说明.md'))
examples(root)
const browser=await launch()
try{
  {
    const id='review',name='审稿人二号'
    const page=await browser.newPage()
    const svg=readFileSync('public/'+id+'.svg','utf8')
    const sizes=[16,24,32,48,64,128,256]
    const directory=Buffer.alloc(6+16*sizes.length),parts=[directory]
    directory.writeUInt16LE(1,2);directory.writeUInt16LE(sizes.length,4)
    let offset=directory.length
    for(const [i,n] of sizes.entries()){
      await page.setViewportSize({width:n,height:n})
      await page.setContent('<body style="margin:0">'+svg+'</body>')
      const png=await page.screenshot({omitBackground:true})
      const p=6+i*16
      directory[p]=directory[p+1]=n%256
      directory.writeUInt16LE(1,p+4);directory.writeUInt16LE(32,p+6)
      directory.writeUInt32LE(png.length,p+8);directory.writeUInt32LE(offset,p+12)
      parts.push(png);offset+=png.length
    }
    await page.close()
    const icon=resolve('.cache/package/'+id+'.ico')
    writeFileSync(icon,Buffer.concat(parts))
    const exe=join(root,name+'.exe')
    const args=['/nologo','/optimize+','/target:winexe','/platform:x64','/codepage:65001','/utf8output',
      '/out:'+exe,'/win32icon:'+icon,'/win32manifest:desktop/application.manifest',
      '/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:System.Web.Extensions.dll',
      '/r:'+join(runtime,'Microsoft.Web.WebView2.Core.dll'),'/r:'+join(runtime,'Microsoft.Web.WebView2.WinForms.dll'),
      ...readdirSync('desktop').filter(f=>f.endsWith('.cs')).map(f=>join('desktop',f))]
    const result=spawnSync(join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),args,{stdio:'inherit',windowsHide:true})
    if(result.status!==0)throw result.error??Error('Windows build failed')
    console.log('Built',exe)
  }
}finally{await browser.close()}
if(full){
  const model=join(root,'Model')
  mkdirSync(join(model,'llama'),{recursive:true})
  for(const f of readdirSync(inf+'/llama')){
    if(/^ggml(?:-base|-cpu-[a-z0-9]+|-vulkan)?\.dll$/i.test(f)||['libomp.dll','llama.dll','llama-completion.exe','llama-completion-impl.dll','llama-common.dll','mtmd.dll','LICENSE-LLVM-OpenMP'].includes(f))copyFileSync(inf+'/llama/'+f,join(model,'llama',f))
  }
  for(const name of ['llama-LICENSE.txt','qwen-LICENSE.txt'])copyFileSync(join(inf,name),join(model,name))
  writeFileSync(join(model,'NOTICE.txt'),['Qwen3-4B-Instruct-2507 · Q4_K_M GGUF (unmodified)','https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507','https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9','llama.cpp b13805, Windows x64 Vulkan','https://github.com/ggml-org/llama.cpp/releases/tag/b13805','The optional model runs on this machine only. No PDF files are included.'].join('\r\n'))
  const gguf=join(model,'review.gguf')
  if(!existsSync(gguf)||statSync(gguf).size!==2497281120)copyFileSync(inf+'/review.gguf',gguf)
  const hash=createHash('sha256')
  const {createReadStream}=await import('node:fs')
  for await(const data of createReadStream(gguf))hash.update(data)
  if(hash.digest('hex')!=='3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597')throw Error('Wrong GGUF')
  console.log('Local model verified.')
}
console.log(basename(root),'ready')
