// Build-only downloads. No downloads are performed in the application.
import {copyFileSync,createReadStream,existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {dirname,join,resolve,sep} from 'node:path'
import {spawnSync} from 'node:child_process'
import {unzipSync} from 'fflate'
async function sha(file){
  const h=createHash('sha256')
  for await(const chunk of createReadStream(file))h.update(chunk)
  return h.digest('hex')
}
async function acquire(name,url,expected){
  const file=resolve('.cache',name)
  mkdirSync(dirname(file),{recursive:true})
  if(!existsSync(file)){
    const source=process.argv.indexOf('--sdk')
    if(name==='webview.zip'&&source!==-1){
      const sdk=process.argv[source+1]
      if(!sdk||await sha(sdk)!==expected)throw Error('Invalid local WebView2 package')
      copyFileSync(sdk,file)
    }
  }
  if(!existsSync(file)){
    const src=process.argv.indexOf('--from'),model=process.argv.indexOf('--model')
    const input=name==='inference/review.gguf'&&model!==-1?process.argv[model+1]:
      name.startsWith('inference/')&&src!==-1?join(process.argv[src+1],name.slice('inference/'.length)):undefined
    if(input){
      if(await sha(input)!==expected)throw Error('Unexpected local file for '+name)
      copyFileSync(input,file)
      console.log('Imported and verified',name)
      return file
    }
    const part=file+'.download'
    console.log('Fetching',name)
    const p=spawnSync('curl.exe',['-fsSL','--connect-timeout','20','--retry','3','--proto','=https','--proto-redir','=https','-o',part,url],{windowsHide:true,stdio:'inherit'})
    if(p.status!==0)throw p.error??Error('Download failed for '+name)
    if(await sha(part)!==expected){unlinkSync(part);throw Error('SHA-256 mismatch for '+name)}
    renameSync(part,file)
  }else if(await sha(file)!==expected)throw Error('Existing cache did not pass verification: '+file)
  console.log('Verified',name)
  return file
}
function unpack(zip,folder,accept){
  const root=resolve('.cache',folder)
  const files=unzipSync(readFileSync(zip),{filter:f=>!f.name.endsWith('/')&&accept(f.name)})
  for(const [name,content] of Object.entries(files)){
    const file=resolve(root,name)
    if(!file.startsWith(root+sep))throw Error('Unexpected archive path')
    mkdirSync(dirname(file),{recursive:true})
    if(!existsSync(file)||!readFileSync(file).equals(content))writeFileSync(file,content)
  }
}
for(const key of ['--from','--model','--sdk']){
  const i=process.argv.indexOf(key)
  if(i!==-1&&(!process.argv[i+1]||process.argv[i+1].startsWith('--')))throw Error('Missing local path for '+key)
}
const version='1.0.4402.50'
const web=await acquire('webview.zip','https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/'+version+'/microsoft.web.webview2.'+version+'.nupkg',
  'ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b')
unpack(web,'webview',n=>n.startsWith('lib/net462/')||n.startsWith('runtimes/win-x64/native/')||['NOTICE.txt','LICENSE.txt'].includes(n))
if(process.argv.includes('--full')){
  const engine=await acquire('inference/llama.zip','https://github.com/ggml-org/llama.cpp/releases/download/b13805/llama-b13805-bin-win-vulkan-x64.zip',
    'e1a5108f431c6aa7547f0b26a6470044854f774dbb8fc7f61ae4b87241736241')
  unpack(engine,'inference/llama',n=>!n.includes('/')&&(/\.(dll|exe)$/i.test(n)||n.startsWith('LICENSE')))
  await acquire('inference/llama-LICENSE.txt','https://raw.githubusercontent.com/ggml-org/llama.cpp/b13805/LICENSE',
    '94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d')
  await acquire('inference/qwen-LICENSE.txt','https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/raw/main/LICENSE',
    '832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e')
  await acquire('inference/review.gguf','https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf?download=true',
    '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597')
}
console.log('Windows build dependencies are ready.')
