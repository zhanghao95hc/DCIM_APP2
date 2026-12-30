import {distance,slice,type Experiment,type Track} from './metrics.ts'
import {inputWidth,objectives,phases,type Spec} from './spec.ts'
import {result,labels,units,measures,type Context,type Reading} from './results.ts'

function levels(track:Track,s:Spec){
  const totals=track.rows[0].levels.slice(1).map(()=>0)
  const scale=s.goal==='float'?64:1
  for(let i=1;i<track.rows.length;i++){
    const prev=track.rows[i-1].levels,cur=track.rows[i].levels
    for(let level=1;level<cur.length;level++){
      for(let j=0;j<cur[level].length;j++)totals[level-1]+=distance(scale*prev[level][j],scale*cur[level][j],s.acc)
    }
  }
  return totals
}
// Count x pins only. Clock, valid and static weights are outside this boundary.
export function pinChanges(track:Track,s:Spec){
  if(phases(s)===1)return track.toggle
  let count=0
  const last=Array<number>(s.k).fill(0)
  for(let t=0;t<track.rows.length;t++)for(let j=0;j<phases(s);j++){
    for(let i=0;i<s.k;i++){
      const v=slice(track.rows[t].x[i],s,j)
      if(t||j)count+=distance(v,last[i],inputWidth(s))
      last[i]=v
    }
  }
  return count
}
export function audit(x:Experiment){
  const {s,A,B}=x
  const stagesA=levels(A,s),stagesB=levels(B,s)
  const lines=stagesA.map((a,i)=>({level:i+1,a,b:stagesB[i],diff:stagesB[i]-a}))
  const peak=lines.slice().sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff))[0]
  const pinA=pinChanges(A,s),pinB=pinChanges(B,s)
  const counts=A.rows.map((a,t)=>({beat:t+1,delta:B.rows[t].value-a.value,a:a.value,b:B.rows[t].value}))
  const high=counts.reduce((u,v)=>Math.abs(u.delta)>=Math.abs(v.delta)?u:v)
  const sameZeros=A.rows.filter((r,i)=>r.x.filter(v=>!v).length===B.rows[i].x.filter(v=>!v).length).length
  const [goal,label,unit,definition]=objectives[s.goal]
  const delta=B.score-A.score
  const metric=`${label} A ${A.score}${unit}，B ${B.score}${unit}，差值 B − A 为 ${delta}${unit}。`
  const controls=[
    ['点积相同',x.equal+' / '+s.t+' 拍'],
    ['输入向量多重集',x.same?'完全相同':'不同'],
    ['零元素总数',A.zeros+' / '+B.zeros],
    ['零元素数量相同',sameZeros+' / '+s.t+' 拍'],
    ['完整向量翻转数',A.toggle+' / '+B.toggle],
    ['翻转数相同',x.matchedToggles+' / '+s.t+' 拍'],
    ['分片后 x 引脚翻转数',pinA+' / '+pinB],
    ['两侧引脚时钟数','各 '+s.t*phases(s)+' 拍']
  ]
  const findings:string[]=[definition]
  if(A.score===B.score)findings.push('该设置下没有拉开总分，不能据此得出目标机制不受输入影响。')
  if(high.delta!==0)findings.push(`单拍得分差的绝对值在第 ${high.beat} 拍达到最大，A 为 ${high.a}，B 为 ${high.b}。`)
  if(s.goal==='tree'&&peak&&peak.diff!==0)findings.push(`加法树中差距最大的是 L${peak.level} 层，A 为 ${peak.a} 次、B 为 ${peak.b} 次。各层按位计数，没有乘节点电容或延时。`)
  if(s.goal==='carry')findings.push('两侧的单拍最长进位分别为 '+Math.max(...A.rows.map(v=>v.carry))+' 和 '+Math.max(...B.rows.map(v=>v.carry))+' 位。需在实际进位网络上检查路径是否被激活。')
  if(s.goal==='window')findings.push(`连续 ${s.span} 个零值记作一次独立写入机会，A 有 ${A.window} 次，B 有 ${B.window} 次。共享写口、地址冲突或旧权重尚未读完都可能进一步缩小窗口。`)
  if(s.goal==='float'||s.goal==='sign'||s.goal==='overflow'){
    const mismatches=(v:Track)=>v.rows.filter(r=>r.output!==r.exact).length
    findings.push(`模型输出偏离精确点积的拍数分别为 ${mismatches(A)} 和 ${mismatches(B)}。这是所选算术规则的结果。`)
  }
  if(x.matchedToggles===s.t)findings.push('逐拍固定了完整向量的输入翻转总数。仍需控制哪些通道、哪些位发生变化以及输入到达时间。')
  if(phases(s)>1)findings.push('分片后复用相同的物理引脚。请以分片后的 x 总线计数为准，完整向量等翻转并不保证分片后相等。')
  if(x.equal<s.t)findings.push('存在点积不同的拍次，输出活动可能影响对照。')
  findings.push('首拍无初态代价。上述结果来自逻辑模型，不能替代电路功耗、毛刺和路径延时测量。')
  return {metric,controls,lines,high,goal,findings,pinA,pinB}
}
export function auditMarkdown(x:Experiment,readings:Reading[]=[],context?:Context){
  const {s}=x
  const r=audit(x),m=result(x,readings)
  const out=[
    '# '+(context?.title||r.goal),'',x.id+' · '+r.goal+' · '+x.method+' · 种子 '+s.seed+' · '+x.tries+' 次候选',
    '',(s.goal==='float'?'BF16':'INT'+s.xBits)+' × INT'+s.wBits+'，K = '+s.k+'，T = '+s.t+'，固定权重 ['+s.weights.join(', ')+']。',
    '',r.metric,'','## 配对核查','','| 条件 | 结果（双数为 A / B） |','| --- | --- |',...r.controls.map(row=>'| '+row.join(' | ')+' |'),
    '','## 差异分析','',...r.findings.map(note=>'- '+note)
  ]
  if(r.lines.length)out.push('','## 加法树各层翻转数','','平衡归约，按 '+s.acc+' 位补码统计。L1 是最靠近乘积的一层。浮点辅助量先乘 64。','','| 层 | A | B | B − A |','| --- | ---: | ---: | ---: |',...r.lines.map(v=>`| L${v.level} | ${v.a} | ${v.b} | ${v.diff} |`))
  if(readings.some(v=>v.id===x.id)){
    out.push('','## 外部回读','','工况 '+(context?.condition||'未记录'),'','精确点积核对 '+(m.A.checked+m.B.checked)+' / '+2*s.t+'，不一致 '+m.errors+'。')
    for(const field of measures)out.push('','- '+labels[field]+'（'+units[field]+'） '+(m.A[field]??'未齐')+' / '+(m.B[field]??'未齐'))
  }else out.push('','本实验尚未导入外部测量。')
  if(context?.note)out.push('','## 备注','',context.note)
  return out.join('\n')+'\n'
}
