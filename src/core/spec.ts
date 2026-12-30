export const objectives = {
  toggle: ['输入翻转差异', '翻转', '次', '相邻完整向量输入总线的汉明距离之和。第一拍不计初态。'],
  tree: ['加法树内部活动', '树翻转', '次', '二叉平衡加树每级输出按设置的位宽取补码，相邻向量的位翻转总数。未配对节点直通。静态逻辑代理量，不含毛刺和寄生。'],
  carry: ['进位传播压力', '进位', '位', '每个向量取树中最长的连续进位链（产生位及后续异或传播位），再对向量求和。假定串行进位，不能当成路径延时。'],
  lanes: ['稀疏负载失衡', '轮数', '轮', '每组相邻通道独立压紧非零元素，各组并行，每向量取最忙组的非零数。忽略索引、重排与尾部开销。'],
  window: ['零值写入窗口', '空耗', '拍', '每通道独立。一次完整写入占连续 L 个零值，片段之间不能拼接。统计所有剩余不可用的通道拍。权重保持固定，仅做可用窗口评估。'],
  booth: ['Booth 编码活动', '重编码', '次', '输入做基 4 有符号 Booth 编码，统计各组系数在相邻向量间变化的次数。'],
  sign: ['低片符号错误', '误差', '', '输入按半宽拼接，将本应无符号的低片误当有符号。比较错误点积与精确点积，累计绝对差。'],
  overflow: ['部分和溢出', '溢出', '次', '平衡加树逐级有符号饱和，包括乘积节点。逐拍累加所有饱和事件。'],
  float: ['BF16 对齐与相消', '误差', '', '有限 BF16 输入和整数权重，乘积按组共享最大指数。保留位含最高有效位，就近偶舍入后精确求和，累计绝对误差。刻意构造的小范围数值，非通用浮点 IP。']
} as const
export type Goal = keyof typeof objectives
export type Side = 'A'|'B'
export type Matrix = number[][]
export type Spec = {
  goal: Goal, xBits: number, wBits: number, k: number, t: number,
  zeros: number, weights: number[], matchDot: boolean, sameSet: boolean,
  matchToggle?: boolean, seed: number, period: number, edge: number, vdd: number,
  acc: number, group: number, span: number, keep: number, serial: number,
  latency: number, mode: 'lsb'|'msb'
}
export const defaults: Spec = {
  goal:'toggle', xBits:8, wBits:8, k:4, t:8, zeros:50, weights:[1,1,1,1],
  matchDot:true, sameSet:true, seed:0, period:2000, edge:40, vdd:0.8,
  acc:16, group:2, span:2, keep:8, serial:0, latency:0, mode:'lsb'
}
export const bits = [2,4,8,16]
export const stateless = (g: Goal) => ['lanes','carry','sign','overflow','float'].includes(g)
export function resizeWeights(w: number[], k: number) {
  return Array.from({length:k},(_,i)=>w[i]??1)
}
export function preset(goal: Goal): Spec {
  const s: Spec = {...defaults, goal, sameSet:!stateless(goal)}
  if (goal==='float') Object.assign(s,{xBits:16, k:8, zeros:25, group:4})
  if (goal==='lanes') Object.assign(s,{k:16,group:4})
  if (goal==='sign') Object.assign(s,{k:8,zeros:25})
  if (goal==='overflow') Object.assign(s,{k:8,zeros:25,acc:7})
  if (goal==='carry') Object.assign(s,{k:8,zeros:25})
  if (goal==='tree' || goal==='booth') Object.assign(s,{k:8,zeros:25,matchToggle:true})
  if (goal==='carry') s.matchToggle=true
  s.weights=resizeWeights([],s.k)
  return s
}
export const goalTitle = (g: Goal)=>({
  toggle:'输入翻转对照', tree:'加法树内部活动对照',carry:'进位传播对照',lanes:'稀疏调度对照',
  window:'零值写入窗口对照', booth:'Booth 编码对照', sign:'低片符号对照', overflow:'部分和溢出对照', float:'浮点对齐对照'
})[g]
export function request(ok:unknown, why:string): asserts ok { if(!ok)throw new Error(why) }
export function inInt(v:number,n:number) { return Number.isInteger(v)&&v>=-(2**(n-1))&&v<2**(n-1) }
export const roundedZeros = (s:Spec) => Math.round(s.zeros*s.k*s.t/100)
export function validate(s:Spec) {
  request(s&&Object.hasOwn(objectives,s.goal),'未知实验目标')
  for(const [key,name,min,max] of [
    ['k','通道数',1,256],['t','向量数',2,512],['seed','随机种子',0,2147483647],
    ['acc','累加位宽',2,48],['period','时钟周期',8,10000000],['edge','边沿时间',1,1000000],
    ['group','分组大小',1,256],['span','连续写入拍数',1,512],['keep','保留位数',1,24],['latency','流水延迟',0,1024]
  ] as const){
    const v=s[key]
    request(Number.isInteger(v)&&v>=min&&v<=max,`${name}需为 ${min}–${max} 的整数`)
  }
  request(Number.isFinite(s.zeros)&&s.zeros>=0&&s.zeros<=100,'零值比例应在 0–100% 之间')
  request(bits.includes(s.xBits)&&bits.includes(s.wBits),'输入和权重位宽必须是 2、4、8 或 16')
  request(s.matchToggle==null||typeof s.matchToggle==='boolean','输入翻转约束无效')
  request(!s.matchToggle||s.goal!=='toggle','优化输入翻转差异时不能同时锁定输入翻转')
  request(typeof s.matchDot==='boolean'&&typeof s.sameSet==='boolean','缺少配对约束')
  request(Number.isFinite(s.vdd)&&s.vdd>=0.05&&s.vdd<=5,'VDD 范围为 0.05–5 V')
  request(s.edge*4<s.period,'边沿时间应小于周期的四分之一')
  request([0,1,2,4,8,16].includes(s.serial)&&s.serial<=s.xBits&&['lsb','msb'].includes(s.mode),'请检查串行分片位宽和位序')
  request(s.goal!=='float'||(s.xBits===16 && s.wBits<=8 && s.serial===0),'BF16 实验使用整字输入和不超过 8 位的整数权重')
  request(Array.isArray(s.weights)&&s.weights.length===s.k,`请填写 ${s.k} 个权重，当前共 ${s.weights?.length??0} 个`)
  s.weights.forEach((v,i)=>request(inInt(v,s.wBits),`权重 w${i} 超出 INT${s.wBits} 范围或格式不正确`))
}
export const inputWidth = (s:Spec) => s.serial||s.xBits
export const phases = (s:Spec) => s.xBits/inputWidth(s)
export function phrases(text:string, current:Spec=defaults,fixedGoal?:Goal) {
  const line=text.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')
  const hints: string[]=[]
  const explicit=[...line.matchAll(/(?:^|[^a-z])int\s*(\d+)/g)].map(m=>Number(m[1]))
  request(explicit.every(n=>bits.includes(n)),'整数输入和权重支持有符号 INT2、INT4、INT8、INT16。')
  request(!/(?:^|[^a-z])uint\d+|无符号(?:输入|激活|权重)/.test(line),'当前整数模型采用有符号补码。无符号数据请先转换并确认量化零点。')
  if(/(?:^|[^a-z])(?:fp|float)\s*\d+/.test(line))hints.push('浮点压力模型仅支持 BF16 子集，请勿把此结果归入原浮点格式。')
  const goal=fixedGoal??([
    ['float',/bf16|浮点|对齐|相消|共享指数/],['window',/写入|写权重|权重更新|重载|窗口/],
    ['overflow',/溢出|饱和/],['sign',/低片|符号(?:位|扩展|错误)|拼接/],['booth',/booth|布斯/],
    ['lanes',/负载|失衡|不均|调度|压紧/],['carry',/进位|carry|传播链/],
    ['tree',/加法树|毛刺|内部|glitch|adder/],['toggle',/翻转|开关|活动|toggle|功耗|能量/]
  ] as [Goal,RegExp][]).find(([,re])=>re.test(line))?.[0]
  const s={...(goal && current.goal!==goal?preset(goal):current)}
  if(goal && goal!==current.goal){
    const source=preset(current.goal)
    if(current.k!==source.k||current.weights.some(v=>v!==1))Object.assign(s,{k:current.k,weights:current.weights.slice()})
    if(current.zeros!==source.zeros)s.zeros=current.zeros
    if(current.t!==source.t)s.t=current.t
    Object.assign(s,{period:current.period,edge:current.edge,vdd:current.vdd,latency:current.latency,mode:current.mode})
    if(goal!=='float'&&current.goal!=='float')Object.assign(s,{xBits:current.xBits,wBits:current.wBits,serial:current.serial})
  }
  const grab=(re:RegExp)=>{const v=line.match(re)?.[1];return v==null?undefined:Number(v)}
  const scaled=(re:RegExp,baseUnit:string,factor:number)=>{
    const m=line.match(re)
    if(!m)return undefined
    const raw=Number(m[1])*(m[2]===baseUnit?1:factor)
    return Math.round(raw*1e9)/1e9
  }
  const period=scaled(/(?:时钟周期|周期|period)\s*[=:为]?\s*(\d*\.?\d+)\s*(ns|ps)/,'ps',1000)
  const edge=scaled(/(?:边沿时间|边沿|edge)\s*[=:为]?\s*(\d*\.?\d+)\s*(ns|ps)/,'ps',1000)
  const vdd=scaled(/(?:vdd|电源电压|供电电压)\s*[=:为]?\s*(\d*\.?\d+)\s*(mv|v)/,'v',.001)
  const seed=grab(/(?:种子|seed)\s*[=:为]?\s*(\d+)/)
  if(period!==undefined)s.period=period
  if(edge!==undefined)s.edge=edge
  if(vdd!==undefined)s.vdd=vdd
  if(seed!==undefined)s.seed=seed
  const x=grab(/(?:输入|激活|input)\s*(?:为|采用|=|:)?\s*(?:int)?(16|8|4|2)(?!\d)/)??grab(/(?:int|^)(16|8|4|2)\s*(?:bit|b)?\s*(?:输入|激活|input)/)??grab(/int\s*(16|8|4|2)\b(?!\s*(?:权重|weight))/)
  const w=grab(/(?:权重|weight)\s*(?:为|采用|=|:)?\s*(?:int)?(16|8|4|2)(?!\d)/)??grab(/(?<!\d)(?:int)?(16|8|4|2)\s*(?:bit|b|位)?\s*(?:权重|weight)/)
  const zero=grab(/(?:稀疏度|零值比例|零率|零值率|sparsity)\s*[=:为]?\s*(\d+(?:\.\d+)?)/)??grab(/(\d+(?:\.\d+)?)\s*%\s*(?:的)?(?:输入为零|稀疏|零|sparsity)/)??grab(/^(\d+(?:\.\d+)?)\s*%$/)
  const k=grab(/(?:\bk\s*(?:=|:)|通道数(?:为|=|:)?)\s*(\d+)/)??grab(/(\d+)\s*(?:路|通道|lane)/)
  const t=grab(/(?:\bt\s*[=:]|向量数(?:为|=|:)?)\s*(\d+)/)??grab(/(\d+)\s*(?:个向量|拍输入|拍激励)/)
  const slice=grab(/(\d+)\s*(?:位|bit|b)\s*串行/)??(/两位串行|二位串行/.test(line)?2:undefined)
  const lat=grab(/(\d+)\s*级流水/)??(/三级流水/.test(line)?3:undefined)
  const sets=/同一组输入|输入集合相同|集合一致|相同(?:的)?输入集合|向量集合相同|相同向量集合/.test(line)
  const toggles=/(?:输入|引脚|总线)?翻转(?:数|次数|量)?(?:完全)?(?:相同|相等|一致|不变)|(?:固定|相同|相等|一致|锁定)(?:的|每拍|逐拍)?(?:输入|引脚|总线)?翻转/.test(line)
  const weightList=line.match(/(?:权重|weights?|\bw)\s*[=:为]?\s*\[([^\]]+)\]/)?.[1]
  const lock=/不(?:锁定|限制|要求).{0,5}翻转/.test(line)
  const dots=/点积相同|结果相同|相同输出|结果不变|保持.*输出|等点积/.test(line)
  const batch=grab(/(\d+)\s*组(?!大小|长)/)??(/十组/.test(line)?10:undefined)
  request(goal||[x,w,zero,k,t,slice,lat,batch,period,edge,vdd,seed].some(a=>a!==undefined)||sets||dots||toggles||weightList,'未识别实验条件。试试“INT8 输入，50% 稀疏度，保持点积相同，放大加法树翻转”。')
  if (x&&s.goal!=='float')s.xBits=x
  if (w)s.wBits=w
  if (zero!==undefined)s.zeros=zero
  else if(line.includes('%'))hints.push('未标为零率或稀疏度的百分数不用于设置零率。')
  if (k!==undefined&&k>=1&&k<=256){s.k=k;s.weights=resizeWeights(s.weights,k)}
  else if(k!==undefined)throw new Error('通道数应为 1–256')
  if(weightList){
    const ws=weightList.trim().split(/[,\s]+/)
    request(ws.every(v=>/^[+-]?\d+$/.test(v)),'权重列表需要有符号整数')
    if(k!=null)request(ws.length===k,'通道数与权重个数不一致')
    s.k=ws.length;s.weights=ws.map(Number)
  }
  if(t!==undefined)s.t=t
  if(slice!=null)s.serial=slice
  if(lat!=null)s.latency=lat
  if(sets)s.sameSet=true
  if(dots)s.matchDot=true
  if(toggles&&s.goal!=='toggle')s.matchToggle=true
  if(lock)s.matchToggle=false
  if(/(?:不限|不要求|取消|关闭).{0,4}(?:输入集合|向量集合|集合)/.test(line))s.sameSet=false
  if(/(?:不限|不要求|取消|关闭).{0,4}(?:点积|输出)/.test(line))s.matchDot=false
  if(/lsb|低位先/.test(line))s.mode='lsb'
  const group=grab(/(?:组长|分组大小|group)\s*[=:为]?\s*(\d+)/)??grab(/(\d+)\s*(?:个通道|路|通道)?一组/)
  const acc=grab(/(?:累加位宽|acc)\s*[=:为]?\s*(\d+)/)
  const span=grab(/(?:连续|写入需要|写入耗时|写入占用)\s*(\d+)\s*拍/)
  const keep=grab(/保留\s*(\d+)\s*位/)
  if(group!==undefined)s.group=group
  if(acc!==undefined)s.acc=acc
  if(span!==undefined)s.span=span
  if(keep!==undefined)s.keep=keep
  if(/msb|高位先/.test(line))s.mode='msb'
  if(/毛刺|功耗|能量|延迟|时序|glitch/.test(line))hints.push('仅按逻辑活动筛选候选。毛刺、功耗和延时需要外部仿真回读。')
  if(/\d+t\b|位单元|晶体管|nm/.test(line))hints.push('位单元结构和工艺不改变数字激励，留给外部网表。')
  if(/权重分片|权重切片|权重拆分/.test(line))hints.push('权重位宽按单个有符号整字解释。导出仅对输入分片，权重切片及补偿请在外部包装模块实现。')
  if(s.serial)hints.push('分片位序用于引脚文件。内部评分仍按完整向量计算。')
  if(s.latency)hints.push('流水延迟按完整向量的额外时钟数计，仅用于 DUT 采样。')
  validate(s)
  if(batch!==undefined) request(batch>=1&&batch<=64,'每批支持 1–64 组')
  return {s,hints,batch}
}
