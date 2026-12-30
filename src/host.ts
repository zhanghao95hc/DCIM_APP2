import { createStore, get, set,delMany,setMany,getMany } from 'idb-keyval'
export const current='review'
export const desktop=(window as unknown as {chrome?:{webview?:{postMessage:(m:Record<string,string>)=>void,addEventListener:(type:string,cb:(m:MessageEvent)=>void)=>void}}}).chrome?.webview
const store=createStore('dcim-reviewer-1','projects')
export const read=<T>(key:string)=>get<T>(key,store)
export const write=(key:string,data:unknown)=>set(key,data,store)
export const writeGroup=(rows:[string,unknown][])=>setMany(rows,store)
export const removeGroup=(keys:string[])=>delMany(keys,store)
export const readGroup=(keys:string[])=>getMany(keys,store)
export const uid=()=>crypto.randomUUID()
export const message=(error:unknown)=>error instanceof Error?error.message:String(error)
const requests=new Map<string,{accept:(value:string)=>void;reject:(e:Error)=>void;timer:number}>()
desktop?.addEventListener('message',evt=>{
  const {id,body,error}=evt.data||{}
  const req=requests.get(id)
  if(!req)return
  clearTimeout(req.timer);requests.delete(id)
  if(error)req.reject(new Error(error));else req.accept(body||'')
})
export function native(command:string,fields:Record<string,string>={}){
  return new Promise<string>((accept,reject)=>{
    if(!desktop){reject(new Error('此操作需要桌面版本'));return}
    const id=uid()
    const timer=window.setTimeout(()=>{requests.delete(id);reject(new Error('桌面操作超时'))},300000)
    requests.set(id,{accept,reject,timer})
    desktop.postMessage({id,command,...fields})
  })
}
function to64(buf:Uint8Array){
  const all:string[]=[]
  for(let i=0;i<buf.length;i+=24576)all.push(btoa(String.fromCharCode(...buf.subarray(i,i+24576))))
  return all.join('')
}
export function safeName(text:string) {
  return text.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,66).trim().replace(/[. ]+$/,'')||'DCIM'
}
export async function download(name:string,raw:string|Uint8Array){
  const bytes=typeof raw==='string'?new TextEncoder().encode(raw):raw
  if(desktop)return (await native('save',{name,data:to64(bytes)}))==='ok'
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:'application/octet-stream'}))
  link.href=url;link.download=name
  document.body.appendChild(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),4000)
  return true
}
export function external(url:string){
  if(!/^https:\/\/(doi\.org|ieeexplore\.ieee\.org)\//i.test(url))throw new Error('未找到可用的出版链接')
  if(desktop)return native('link',{url})
  window.open(url,'_blank','noopener,noreferrer')
}
export function readFile(what:string,cb:(file:File)=>Promise<void>|void,onError:(error:unknown)=>void,limit=32*1024*1024){
  const picker=document.createElement('input')
  picker.type='file';picker.accept=what
  picker.onchange=async()=>{
    const file=picker.files?.[0]
    if(!file)return
    try {
      if(!file.size||file.size>limit)throw new Error('文件为空或超过 '+(limit/1024/1024)+' MB')
      await cb(file)
    }catch(e){onError(e)}
  }
  picker.click()
}
export function parseJson<T>(raw:string):T{
  try {return JSON.parse(raw.replace(/^\uFEFF/,''))}catch{throw new Error('文件不是有效的 JSON。请使用软件导出的原文件。')}
}
