import {type Experiment,inspect,core, type Stimulus} from './metrics.ts'
import {request,type Side} from './spec.ts'
export const measures=['energy_pj','delay_ps','glitches'] as const
export type Measure=(typeof measures)[number]
export const units={energy_pj:'pJ',delay_ps:'ps',glitches:'次'}
export const labels={energy_pj:'总能量',delay_ps:'最慢延时',glitches:'毛刺总数'}
export type Reading={id:string,side:Side,cycle:number,observed?:number,energy_pj?:number,delay_ps?:number,glitches?:number}
export const header='experiment,side,cycle,observed,energy_pj,delay_ps,glitches'
export function parseReadings(text:string,experiments:Stimulus[],existing:Reading[]=[]){
  request(text.length<12000000,'回读文件过大，请拆分为小于 12 MB 的文件')
  const shapes=new Map(experiments.map(x=>{const d=inspect(x);return [d.id,d.s.t]}))
  const rows=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(x=>x.trim()&&!x.trim().startsWith('#'))
  request(rows.length>1,'需要表头和至少一行测量值')
  const cols=rows.shift()!.toLowerCase().split(',').map(v=>v.trim())
  const known=header.split(',')
  request(new Set(cols).size===cols.length&&cols.every(k=>known.includes(k))&&known.slice(0,3).every(k=>cols.includes(k)),'请使用回读模板中的列名，至少要有 experiment、side、cycle')
  const key=(r:Reading)=>r.id+':'+r.side+':'+r.cycle
  const out=new Map(existing.map(r=>[key(r),{...r}]))
  const seen=new Set<string>()
  rows.forEach((row,j)=>{
    const parts=row.split(',').map(v=>v.trim())
    const line=`第 ${j+2} 行`
    request(parts.length===cols.length,line+' 列数不符')
    const ref=(k:string)=>parts[cols.indexOf(k)]||''
    const id=ref('experiment').toUpperCase(),side=ref('side').toUpperCase(),cycle=Number(ref('cycle'))
    request(shapes.has(id),line+' 不属于本次实验或当前批次，请先恢复相应记录')
    request(side==='A'||side==='B',line+' side 只能是 A 或 B')
    request(/^\d+$/.test(ref('cycle'))&&Number.isInteger(cycle)&&cycle>=1&&cycle<=shapes.get(id)!,line+' 拍号越界')
    const reading:Reading={id,side,cycle}
    let any=false
    for(const field of ['observed',...measures] as const){
      if(!ref(field))continue
      const v=Number(ref(field))
      request(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(ref(field))&&Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER&&(field==='observed'||v>=0)&&(field!=='glitches'||Number.isInteger(v)),line+' '+field+' 数值无效')
      reading[field]=v;any=true
    }
    if(!any)return
    const k=key(reading)
    request(!seen.has(k),line+' 存在重复拍次')
    seen.add(k)
    out.set(k,{...out.get(k),...reading})
  })
  request(seen.size>0,'模板没有测量值，至少填写一项实测数据')
  return [...out.values()]
}
export function readingCsv(rows:Reading[]){
  return [header,...rows.map(r=>[r.id,r.side,r.cycle,r.observed??'',r.energy_pj??'',r.delay_ps??'',r.glitches??''].join(','))].join('\n')+'\n'
}
export function result(x:Experiment,readings:Reading[]){
  const rows=readings.filter(r=>r.id===x.id)
  function one(side:Side){
    const list=rows.filter(r=>r.side===side)
    const checked=list.filter(r=>r.observed!==undefined)
    const fail=checked.filter(r=>r.observed!==x[side].rows[r.cycle-1].exact)
    function aggregate(field:Measure){
      if(list.length!==x.s.t||list.some(r=>r[field]===undefined))return undefined
      return field==='delay_ps'?Math.max(...list.map(r=>r[field]!)):list.reduce((a,r)=>a+r[field]!,0)
    }
    return {checked:checked.length,fail,energy_pj:aggregate('energy_pj'),delay_ps:aggregate('delay_ps'),glitches:aggregate('glitches')}
  }
  const A=one('A'),B=one('B')
  return {A,B,errors:A.fail.length+B.fail.length,complete:A.checked+B.checked===x.s.t*2}
}
export function measured(x:Experiment,readings:Reading[],field:Measure,mode:'delta'|'max'='delta'){
  const r=result(x,readings)
  const a=r.A[field],b=r.B[field]
  if(a==null||b==null||r.errors||!r.complete)return undefined
  return mode==='max'?Math.max(a,b):Math.abs(b-a)
}
export type Context={title:string;note:string;origin:string;condition:string}
export function backup(x:Stimulus,readings:Reading[]=[],context?:Context) {
  const id=inspect(x).id
  return JSON.stringify({schema:'dcim.twins/1',experiment:core(x),id,context,readings:readings.filter(r=>r.id===id)})
}
export function restore(text:string){
  const obj=JSON.parse(text)
  request(obj?.schema==='dcim.twins/1','请选择双生导出的实验 JSON')
  const x=inspect(obj.experiment)
  request(!obj.id||obj.id===x.id,'实验编号与向量或设置不一致')
  const context:Partial<Context>={}
  if(obj.context){
    for(const key of ['title','note','origin','condition'] as const){
      const value=obj.context[key]
      request(typeof value==='string'&&value.length<=10000,'实验记录缺少有效的文本信息')
      context[key]=value
    }
  }
  request(obj.readings==null||Array.isArray(obj.readings),'无法解析回读字段')
  return {x,context,readings:obj.readings?.length?parseReadings(readingCsv(obj.readings),[x]):[]}
}
