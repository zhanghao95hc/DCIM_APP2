import {GlobalWorkerOptions,getDocument,type PDFDocumentProxy} from 'pdfjs-dist'
import workerPath from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {request} from '../core/spec'
import type {Paper} from './engine'

GlobalWorkerOptions.workerSrc=workerPath
export async function loadPdf(bytes:Uint8Array){
  request(bytes.length>7&&bytes.length<50*1024*1024&&new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-'),'请选择小于 50 MB 的 PDF 文件')
  const task=getDocument({
    data:Uint8Array.from(bytes),isEvalSupported:false,useSystemFonts:true,disableFontFace:false,
    cMapUrl:location.origin+'/cmaps/',cMapPacked:true,standardFontDataUrl:location.origin+'/standard_fonts/',
    wasmUrl:location.origin+'/wasm/',useWasm:false,maxImageSize:28000000,stopAtErrors:false
  })
  return await task.promise
}
async function pageText(doc:PDFDocumentProxy,n:number){
  const page=await doc.getPage(n)
  const lines=(await page.getTextContent()).items.map(i=>'str' in i?i.str:'').join(' ').replace(/\s+/g,' ').replace(/([\u4e00-\u9fa5])\s+(?=[\u4e00-\u9fa5])/g,'').trim()
  page.cleanup()
  return lines
}
export async function readArticle(bytes:Uint8Array,fileName:string,sha:string,progress:(n:number,t:number)=>void){
  const doc=await loadPdf(bytes)
  try{
    request(doc.numPages<=150,'单篇导入最多 150 页，请按论文拆分。')
    const title=(await doc.getMetadata()).info as {Title?:string}
    const name=title?.Title&&!/^(untitled|无标题)/i.test(title.Title)?title.Title:fileName.replace(/\.pdf$/i,'')
    const id='U-'+sha
    const text:string[]=[],loc:string[]=[]
    for(let n=1;n<=doc.numPages;n++){
      const line=(await pageText(doc,n)).slice(0,14000)
      if(line){text.push(line);loc.push('PDF p. '+n)}
      progress(n,doc.numPages)
    }
    const doi=text[0]?.match(/10\.\d{4,9}\/[a-z0-9_./-]+/i)?.[0]?.replace(/[.,]+$/,'')||''
    const article:Paper={id,sha,version:'导入',pages:doc.numPages,category:'我的文献',level:'导入 PDF',
      title:name.slice(0,420),doi,venue:'本地',year:0,no:'',family:id,authors:[],related:[],source:fileName,
      architecture:text,limitations:[],locators:loc,metrics:[],analysis:[]}
    return article
  }finally{await doc.destroy()}
}
