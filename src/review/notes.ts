import {type Paper} from './engine.ts'
import {validatePaper} from './report.ts'
import {request} from '../core/spec.ts'

// User-selected 1.0 catalog only. Keep the original file paths and manifests out
// of the workspace. Existing annotations always win when a catalog is re-added.
export function personalNotes(raw:string,stored:Paper[]){
  const catalog=JSON.parse(raw.replace(/^\uFEFF/,''))
  request(Array.isArray(catalog?.papers)&&catalog.papers.length<=2500,'请选择 1.0 版阅读笔记索引（library.json）')
  const known=new Set(stored.map(p=>p.id))
  const rows:Paper[]=[]
  for(const p of catalog.papers){
    request(typeof p?.id==='string'&&/^\d{5,12}$/.test(p.id),'缺少有效的出版编号')
    const id='U-'+p.id.padStart(24,'0')
    if(known.has(id))continue
    const notes=(v:unknown)=>{
      request(Array.isArray(v)&&v.length<=1000&&v.every(n=>typeof n==='string'&&n.length<=50000),'笔记内容无效')
      return v as string[]
    }
    const paper=validatePaper({id,family:id,related:[],title:p.title,doi:p.doi??'',venue:p.venue,year:p.year,no:p.no??'',
      authors:notes(p.authors??[]),category:'个人索引',level:'导入笔记',version:'',pages:p.pages??0,
      sha:typeof p.sha==='string'&&/^[a-f0-9]{64}$/.test(p.sha)?p.sha:'',
      source:'本机索引 · '+p.id,locators:notes(p.locators??[]),architecture:notes(p.architecture??[]),
      limitations:notes(p.limitations??[]),metrics:notes(p.metrics??[]),analysis:notes(p.analysis??[])})
    if(paper.architecture.length+paper.analysis.length+paper.metrics.length+paper.limitations.length+paper.locators.length){
      known.add(id);rows.push(paper)
    }
  }
  return rows
}
