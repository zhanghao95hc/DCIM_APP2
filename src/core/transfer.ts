import type { Goal,Spec } from './spec.ts'
import {objectives,phrases,preset} from './spec.ts'
import {audit} from './audit.ts'
import {core,type Experiment,type Stimulus} from './metrics.ts'
import {result,type Reading,measures,labels,units} from './results.ts'

export interface TestRequest {goal:Goal;title:string;claim:string;plan:string;origin:string;experiment?:Stimulus;readings?:Reading[];condition?:string}
export interface TestReceipt {experiment:Stimulus;title:string;origin:string;summary:string;readings:Reading[];condition:string;question?:string}
export function prepareTest(goal:Goal,claim:string):{s:Spec,hint:string}{
  const base=preset(goal)
  try{
    const r=phrases(claim,base,goal)
    const hints=r.hints.slice()
    if(goal==='float'&&!/BF16/i.test(claim))hints.push('此处用 BF16 子集作压力对照，不能直接验证原格式。')
    return {s:r.s,hint:hints.join(' ')}
  }catch(e){return {s:base,hint:'部分参数无法自动转换，改用目标的标准预设。'+(e instanceof Error?e.message:'请核对原稿数值。')}}
}
function followUp(x:Experiment,readings:Reading[]){
  const {s,A,B}=x
  const r=result(x,readings)
  const wrong=[...r.A.fail,...r.B.fail].sort((a,b)=>a.cycle-b.cycle)[0]
  if(wrong)return '先查正确性。'+wrong.side+' 组第 '+wrong.cycle+' 拍的回读为 '+wrong.observed+'，精确点积为 '+x[wrong.side].rows[wrong.cycle-1].exact+'。这是预期的近似，还是接口、位序或流水对齐出了偏差？'
  if(A.score===B.score)return '这组输入没有拉开模型得分。请放宽一项约束并加入新的压力条件，再判断设计是否存在边界。'
  if(r.complete&&r.A.energy_pj!=null&&r.B.energy_pj!=null){
    const diff=Number((r.B.energy_pj-r.A.energy_pj).toPrecision(7))
    return '两侧输出已全部核对，回读总能量差 B − A 为 '+diff+' pJ。若保持相同的时钟、供电、负载与采样窗口，换一组输入后差异是否仍在？'
  }
  if(x.equal!==s.t)return '输出本身已有差异，如何用等点积向量隔离输出级带来的负载变化？'
  if(s.goal==='window')return '按连续 '+s.span+' 拍写入，A、B 各有 '+A.window+' 和 '+B.window+' 次独立机会。加入单写口、同地址冲突和下一层截止时间后，真正能提交几次？'
  if(s.goal==='tree'){
    const peak=audit(x).lines.slice().sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff))[0]
    if(peak)return '加法树 L'+peak.level+' 层的翻转数相差 '+Math.abs(peak.diff)+' 次。换成真实单元延时和负载后，这一层仍是主因吗？'
  }
  if(s.goal==='float'||s.goal==='overflow'||s.goal==='sign'){
    const i=B.rows.findIndex(v=>v.output!==v.exact)
    if(i>=0)return 'B 组第 '+(i+1)+' 拍的精确值为 '+B.rows[i].exact+'，所选模型给出 '+B.rows[i].output+'。你的实现在哪一级避免或容许了这项差异？'
  }
  const questions:Record<Goal,string>={
    lanes:'加入压紧、索引和重排气泡后，最忙分组仍决定总时间吗？',
    carry:'在实际进位网络上，最长逻辑传播链对应哪一对时序端点？',
    booth:'重编码次数的变化能抵消负部分积补偿与选择器的开销吗？',
    toggle:'在同一组权重、时钟和 PVT 条件下，输入活动差异能传播到哪一级？',
    tree:'忽略节点毛刺后，逻辑翻转和实际动态能耗的排序是否一致？',
    float:'相消发生后，哪一位舍入决定最终输出？',
    overflow:'中间结果饱和后，后续加法能否掩盖数值错误？',
    sign:'低片的符号位由谁解释，负数补偿在哪一拍加入？',
    window:'在截止时间前，哪些写入能够提交？'
  }
  return questions[s.goal]
}
export function receipt(x:Experiment,title:string,origin:string,readings:Reading[],condition:string):TestReceipt{
  const s=x.s
  const r=result(x,readings)
  const [name,,unit,note]=objectives[s.goal]
  const pair=measures.filter(m=>r.A[m]!=null&&r.B[m]!=null).map(m=>labels[m]+' A '+r.A[m]+' / B '+r.B[m]+' '+units[m])
  const summary=[
    `${name} · ${x.id} · ${s.goal==='float'?'BF16':'INT'+s.xBits} × INT${s.wBits}，K = ${s.k}，T = ${s.t}。`,
    `模型 A ${x.A.score}${unit}，B ${x.B.score}${unit}。点积相同 ${x.equal}/${s.t} 拍，输入集合${x.same?'一致':'不同'}。输入翻转总数 A ${x.A.toggle} / B ${x.B.toggle}，其中 ${x.matchedToggles} / ${s.t} 拍翻转数相同。两侧各含 ${x.A.zeros} 个零元素。`,note,
    readings.some(y=>y.id===x.id)?`外部回读（用户提供） ${condition||'工况未记录'}。输出覆盖 ${r.A.checked+r.B.checked}/${2*s.t}，${r.errors} 个不符。${pair.join('，')}`:'尚无外部测量。',
  ].join('\n')
  return {experiment:core(x),title,origin,summary,question:followUp(x,readings),readings:readings.filter(r=>r.id===x.id),condition}
}
