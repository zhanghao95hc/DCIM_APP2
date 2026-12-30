// Work on original clauses so the author can locate every extracted phrase.
export interface Clause {label:string; value:string; prompt:string}
export function claims(text:string){
  const chunks=text.split(/[。！？!?\n；;，,]|(?<!\d)\.(?=\s|$)/).map(v=>v.trim()).filter(Boolean)
  const tests:[string,RegExp,string][]=[
    ['成立条件', /当|若|如果|仅在|只在|每当|周期|达到|条件|触发|为零|非零|超过|小于|低于|大于|足够|when\b|under\b|if\b|during\b/i,'哪个输入、地址或时序事件触发操作？'],
    ['设计动作',/写入|预取|存储|更新|融合|并行|对齐|重排|拼接|选择|替代|移位|门控|跳过|抵消|编码|复用|划分|切换|轮换|合并|迁移|补偿|拆分|采用|引入|预测|设置|分组|reuse|align|reorder|write|gate|skip|compute/i,'数据从哪里来，哪个状态改变，又在哪里生效？'],
    ['预期收益',/提高|实现|提升|节约|节省|减少|减小|下降|降低|抑制|避免|缩短|隐藏|消除|加速|节能|减半|增加.{0,5}(?:吞吐|并行度|频率)|降低|improv|reduc|save|faster|increase|speedup|hide/i,'预期改变哪个可测量指标？'],
    ['对照基线',/比起|基准|基线|相比|相较|对比|相对于|同(?:面积|精度|容量|频率|工艺)|固定.{0,4}(?:面积|精度|容量|频率|工艺)|原设计|传统方案|baseline|compared|versus|\bvs\b/i,'在哪种相同约束下，与哪一个实现比较？'],
    ['新增成本',/(?:额外|新增|增加|付出|引入|代价|开销为|需要).{0,18}(?:写口|寄存器|端口|译码|缓存|仲裁|缓冲|面积|功耗|周期|逻辑|比较器|时钟|元数据)|area overhead|additional hardware/i,'新增器件、控制、布线和等待时间分别是多少？'],
    ['失效与回退',/退化|最坏|无效|上限|冲突时|超时|失败|不足|不成立|撤回|回退|阻塞|例外|超出|溢出时|fallback|worst.?case|stall|exception/i,'遇到极端数据或资源争用，哪项收益先消失？']
  ]
  const fields:Clause[]=tests.map(([label,re,prompt])=>{
    const found=chunks.filter(line=>re.test(line)).slice(0,2)
    return {label,value:found.map(v=>v.slice(0,160)+(v.length>160?'…':'')).join('，'),prompt}
  })
  return fields
}

export function metricsInText(text:string){
  const values=text.match(/(?:INT|BF|MXFP|FP)\s*\d+|(?:[0-9]+(?:\.[0-9]+)?)\s*(?:%|％|倍|nm|GHz|MHz|kHz|ns|ps|mV|V\b|µm²?|mm²|fJ|pJ|mW|kib|kb|TOPS(?:\/mm2|\/mm²|\/W)?|TFLOPS(?:\/W)?|bit|位|个通道|拍|T\b)/gi)??[]
  return [...new Set(values)]
}

export function conflicts(text:string){
  const issues:{title:string;body:string;topic:string}[]=[]
  const p=(title:string,body:string)=>issues.push({title,body,topic:'claim'})
  const fp=/bf16|mxfp|浮点|尾数/i.test(text)
  if(/精确|无损|全精度|无误差|零误差/i.test(text)&&/截断|低位丢弃|近似|舍入|丢弃低位/.test(text)){
    p('丢弃信息后，在哪一层仍然精确？',fp?'用大数异号相消、仅剩最低有效尾数的向量，逐项记录对齐前后及舍入后的数值。说明精确性指哪个输入域和输出格式。':'请给出截断位置、补偿路径和反例搜索范围。用只有被丢弃位非零的最小输入，分别记录参考点积和电路输出。')
  }
  if(/(?:50|75|90|95|99|100)\s*[%％]|零率|稀疏度/.test(text)&&/零|稀疏|跳|跳过/.test(text)&&/隐藏|加速|节能|能效|功耗|吞吐|速度/.test(text)){
    p('相同的零率能否得到相同的收益？','请保持零元素总数、权重和输出一致，比较连续零、交错零和通道集中的输入。给出每组完成时刻、空耗、回退次数与总周期。')
  }
  return issues
}
