import {defaults,objectives,request} from './spec.ts'
import {core,inspect,identity,type Stimulus} from './metrics.ts'
import {parseReadings,readingCsv,restore,type Reading} from './results.ts'
import {receipt,type TestReceipt,type TestRequest} from './transfer.ts'

export const schema='dcim.exchange/1'
export type Product='twins'|'review'
type Payload=TestRequest|TestReceipt
type FileData={schema:string;from:Product;to:Product;payload:Payload;id?:string}
const other=(target:Product)=>target==='twins'?'review':'twins'
const settingKeys=new Set([...Object.keys(defaults),'matchToggle'])
function checkedText(value:unknown,max:number){
  request(typeof value==='string'&&value.length<=max,'互导文件文本缺失或过长')
  return value
}
function checkData(data:Stimulus,id:unknown,readings:Reading[]=[]){
  request(data?.s&&typeof data.s.goal==='string'&&Object.keys(data.s).every(k=>settingKeys.has(k)),'实验参数格式不兼容')
  const x=inspect(data)
  request(id===x.id,'实验编号与向量或设置不一致，请重新导出')
  request(Array.isArray(readings)&&readings.length<=2*x.s.t,'回读数量不符')
  for(const row of readings){
    request(row?.id===x.id&&(row.side==='A'||row.side==='B')&&Number.isInteger(row.cycle),'回读编号或拍次不符')
    const values=[row.observed,row.glitches,row.delay_ps,row.energy_pj]
    request(values.some(n=>n!=null)&&values.every(n=>n===undefined||Number.isFinite(n)),'回读包含空行或非数值')
  }
  const rows=readings.length?parseReadings(readingCsv(readings),[x]):[]
  return {x,rows}
}
export function isTransfer(value:unknown){
  if(!value||typeof value!=='object')return false
  const v=value as Partial<FileData>&{token?:unknown}
  return v.schema?.startsWith?.('dcim.exchange/')||(!v.schema&&typeof v.token==='string'&&!!v.payload)
}
export function receive(value:unknown,to:'twins'):TestRequest
export function receive(value:unknown,to:'review'):TestReceipt
export function receive(value:unknown,to:Product):Payload
export function receive(value:unknown,to:Product):Payload{
  request(!!value&&typeof value==='object','请选择互导 JSON')
  const v=value as FileData
  // A 1.0 experiment export is itself sufficient evidence to recompute a receipt.
  if(to==='review'&&v.schema==='dcim.twins/1'){
    const {x,context,readings}=restore(JSON.stringify(value))
    const {rows}=checkData(x,x.id,readings)
    return receipt(x,context.title?.slice(0,120)||x.id,context.origin??'',rows,context.condition??'')
  }
  // A user-supplied legacy mailbox item is accepted without opening the old database.
  const legacy=!v.schema&&isTransfer(v)
  request(legacy||v.schema===schema,'互导文件版本不受支持')
  const p=v.payload
  request(!!p&&typeof p==='object','互导文件缺少内容')
  if(!legacy)request(v.to===to&&v.from===other(to),'此文件应由另一款应用导入')
  const title=checkedText(p.title,120),origin=checkedText(p.origin,10000)
  const id=legacy&&p.experiment?identity(p.experiment):v.id
  if(to==='review'){
    request('experiment' in p&&p.experiment&&'summary' in p,'请选择双生导出的实验附件')
    const {x,rows}=checkData(p.experiment,id,p.readings)
    return receipt(x,title,origin,rows,checkedText(p.condition,10000))
  }
  request('goal' in p&&typeof p.goal==='string'&&Object.hasOwn(objectives,p.goal),'任务的实验目标不受支持')
  const goal=p.goal,claim=checkedText(p.claim,8000),plan=checkedText(p.plan,10000)
  if(!p.experiment){
    request(!id&&p.readings==null&&p.condition==null,'无向量任务不能包含回读或工况')
    return {title,origin,goal,claim,plan}
  }
  const {x,rows}=checkData(p.experiment,id,p.readings)
  request(x.s.goal===goal,'任务目标与实验配置不一致')
  return {title,origin,goal,claim,plan,experiment:core(x),readings:rows,condition:checkedText(p.condition??'',10000)}
}
export function encode(from:Product,payload:Payload){
  const to=other(from),id=payload.experiment?identity(payload.experiment):undefined
  const record={schema,from,to,id,payload}
  return JSON.stringify({...record,payload:receive(record,to)},null,2)
}
