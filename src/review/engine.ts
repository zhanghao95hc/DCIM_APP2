import {claims,metricsInText,conflicts} from './claims.ts'
import data from './catalog.json' with {type:'json'}
import {topics,fallback,type Topic} from './topics.ts'

export interface Paper {
  id:string;title:string;doi:string;venue:string;year:number;no:string;authors:string[];category:string
  family:string;related:string[];locators:string[];source:string;architecture:string[]
  limitations:string[];metrics:string[];analysis:string[];level:string;pages:number;sha:string;version:string
}
export const library:Paper[]=data.map(p=>({...p,category:'公开书目',family:p.id,related:[],locators:[],
  source:'出版元数据',architecture:[],limitations:[],metrics:[],analysis:[],level:'仅题名与书目信息',pages:0,sha:'',version:''}))
export type Hit={paper:Paper;why:string;locator:string;page:number;note:string;raw:string;kind:'compare'|'words'|'manual';keys:string[]}
export type Finding={title:string;body:string;topic:string}
export const edition=(p:Paper)=>[p.venue,p.year||'未标年份'].join(' ')+(p.no?'  ·  '+p.no:'')
export const cite=(p:Paper)=>p.doi?'https://doi.org/'+p.doi:/^\d+$/.test(p.id)?'https://ieeexplore.ieee.org/document/'+p.id:''
export const pageOf=(v:string)=>Number(v.match(/(?:\bp{1,2}\.?|第)\s*(\d+)/i)?.[1]??1)
export const tidy=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()
const vocabulary=new Set('一种 这个 那个 希望 提高 降低 减少 从而 通过 进行 实现 能够 可以 采用 利用 设计 目标 方式 使用 研究 条件 输入 权重 计算 输出 成本 数据 新的 一个 支持 他们 的一 时的 在不 我们 在同 相同 功耗 能耗 低功 效率 方案 在不 不同 使用 现有 而且 具有 在保 以减 通道 延迟 能效 实验 先进 面积 芯片 提升 开销 的情 情况 况下 每个 需要 数字 存内 内计 阵列 单元 结构 机制 dci dcim sram cim mac int8 tops with for and from using than low high the in is an of to'.split(' '))
// Common prose spanning a word boundary must not vote as multiple distinct mechanisms.
for(const phrase of '输入激活 激活输入 更新开销 更新的开销 在不暂停计算的情况下 利用输入 在输入时 降低功耗 降低能耗 一种新的 数字存内计算 提高能效 基于静态随机存储器的 我们提出一种 计算过程中 计算周期 计算结果 相同条件下 下一组权重 同一组权重'.split(' ')){
  for(let n=2;n<=4;n++)for(let i=0;i+n<=phrase.length;i++)vocabulary.add(phrase.slice(i,i+n))
}
function terms(text:string){
  const parts=tidy(text).match(/[\u3400-\u9fff]+|[a-z0-9][a-z0-9-]*/g)||[]
  const items=new Set<string>()
  for (const part of parts){
    if (/^[a-z0-9]/.test(part)){
      if(part.length>=2&&!vocabulary.has(part)&&(!/^\d+$/.test(part)||part.length>=6))items.add(part)
    }else for(const n of [4,3,2])for(let i=0;i<=part.length-n;i++){
      const w=part.slice(i,i+n)
      if(!vocabulary.has(w)&&!/^([的和与及从在为把以]|一个|一种|同一|下一|上一|并且)|[的和与及从在为把以]$/.test(w))items.add(w)
    }
  }
  return items
}
const cached=new WeakMap<Paper,{title:string;full:string;entries:{text:string;words:Set<string>;weight:number}[]}>()
function index(p:Paper){
  let v=cached.get(p)
  if(v)return v
  const entries=[p.title,...p.architecture,...p.limitations,...p.metrics,...p.analysis,...p.locators].map((text,i)=>({text,words:terms(text),weight:i===0?1.2:i<=p.architecture.length?1.1:0.85}))
  v={title:tidy(p.title),full:tidy([p.id,p.no,p.doi,p.venue,p.year,p.category,p.authors.join(' '),...entries.map(x=>x.text)].join('\n')),entries}
  cached.set(p,v)
  return v
}
export function inPaper(p:Paper,q:string){
  if(!q.trim())return true
  const {full}=index(p)
  return tidy(q).split(' ').every(v=>full.includes(v))
}
function lexical(text:string,papers:Paper[]){
  const base=terms(text)
  if(/隐藏.{0,5}(?:更新|重载|加载|装载)|(?:更新|重载|加载|装载).{0,5}隐藏/.test(text))base.add('隐藏更新')
  const keys=Array.from(base)
  const tokens=keys.length<=200?keys:[...keys.slice(0,125),...keys.slice(-75)]
  if(!tokens.length)return []
  const idf=new Map<string,number>()
  for(const t of tokens){
    const count=papers.filter(p=>index(p).full.includes(t)).length
    if(count)idf.set(t,Math.log(1+papers.length/count))
  }
  const tokenList=[...idf.keys()]
  if(!tokenList.length)return []
  const candidates:{score:number,hit:Hit}[]=[]
  for(const paper of papers){
    const entry=index(paper)
    let best=0,note='',bestTerms:string[]=[]
    for(const item of entry.entries){
      const common:string[]=[]
      const shared=tokenList.filter(k=>item.words.has(k)).sort((a,b)=>b.length-a.length)
      for(const term of shared)if(!common.some(t=>t.includes(term)))common.push(term)
      if(!common.length)continue
      if(common.length===1&&/^[\u3400-\u9fff]{2,3}$/.test(common[0])&&!paper.id.startsWith('U-'))continue
      const score=common.reduce((n,k)=>n+idf.get(k)!*(k.length>=3?1.28:1),0)*item.weight/Math.sqrt(1+item.words.size/180)
      if(score>best){best=score;note=item.text;bestTerms=common}
    }
    if(text.includes(paper.id)||paper.doi&&tidy(text).includes(paper.doi.toLowerCase())){best+=50;note=paper.title;bestTerms.push(paper.id)}
    if(best<2.6||bestTerms.length===1&&bestTerms[0].length<3&&!paper.id.startsWith('U-'))continue
    const indexInPages=paper.architecture.indexOf(note)
    const loc=paper.locators.includes(note)?note:paper.level==='导入 PDF'&&indexInPages>=0?paper.locators[indexInPages]:paper.level==='自录笔记'||paper.level==='导入笔记'?paper.locators[0]:''
    const first=bestTerms.map(t=>tidy(note).indexOf(t)).filter(n=>n>=0).sort((a,b)=>a-b)[0]||0
    const from=Math.max(0,first-45)
    candidates.push({score:best,hit:{paper,why:'检索词 '+bestTerms.slice(0,6).join(' / '),locator:loc||'文字相关 · 图页待复核',page:pageOf(loc||''),raw:loc||'',note:(from?'…':'')+note.slice(from,from+150)+(note.length>from+150?'…':''),kind:'words',keys:[]}})
  }
  return candidates.sort((a,b)=>b.score-a.score).map(v=>v.hit)
}
export function matchTopics(text:string){
  const parts=text.normalize('NFKC').split(/[。！;；!?\n]/).map(chunk=>chunk
    .replace(/(?:并未采用|没有采用|未采用|没有使用|未使用|并不采用|不采用|不使用|不依赖|无需使用|取消|避免使用|不做|不用|不涉及|不考虑|放弃|去掉|排除|未引入|不引入|并非使用|无需)(?:(?!而是|改用|改为|但是|但|只用|仅用|只采用|仅采用)[^,，。;]){1,52}/g,' ')
    .replace(/\b(?:without|(?:do|does|did)\s+not\s+(?:use|employ|adopt)|no use of|instead of|not using)\b(?:(?!\b(?:but|instead|while|and use)\b)[^,;.!?]){1,80}/gi,' ')
    .replace(/(?:区别于|不同于|相比于|相比|相较于|对比传统|相对于|compared (?:with|to))[^,，。;]{1,64}[,，]/gi,' ')
    .replace(/\s+/g,' '))
  return topics.flatMap(topic=>{
    const phrase=parts.map(part=>part.match(topic.detect)?.[0]).find(Boolean)
    return phrase?[{topic,phrase,explicit:false}]:[]
  })
}
// Only public titles and explicit user imports are available. These are search
// terms, not a mapping from an experiment to a paper or to a figure.
const searches:Record<string,RegExp>={
  zero:/zero[- ]?(?:skip\w*|gating)|simultaneous.{0,40}write|weight[- ]?(?:update|reload)/i,
  port:/simultaneous.{0,40}write|dual[- ]port|concurrent.{0,35}writ/i,
  align:/pre[- ]?align\w*|float(?:ing)?[- ]?point|BF16/i,
  balance:/load[- ]?balanc\w*|spars\w*|zero[- ]?skip\w*/i,
  fault:/error[- ]?\w*|fault[- ]?\w*|resilien\w*|reliab\w*/i,
  psum:/partial[- ]?sum|write[- ]?back|accumulat\w*/i,booth:/booth|recod\w*/i,
  sign:/signed|bit[- ]?serial|bit[- ]?sli\w*/i,lut:/look[- ]?up|\bLUT\b/i,
  cache:/cache|reus\w*|memoization/i,tree:/adder|reduction|compressor/i,
  outlier:/outlier\w*|mixed[- ]?precision/i,transpose:/transpos\w*|bidirectional/i,
  attention:/attention|transformer\w*/i,decode:/decoder?|KV.{0,6}cache|LLM/i,
  mx:/microscal\w*|block[- ]?float\w*|\bMX\w+/i,gating:/gating|skipping|zero[- ]?skip\w*/i,
  voltage:/voltage|DVFS|low[- ]?power/i,snn:/spik\w*|neuromorph\w*|\bSNN\b/i,
  compiler:/compiler|automat\w*|synthesi\w*/i,approx:/approximat\w*|truncat\w*/i,
  posit:/\bposit\b/i,dynamic:/dynamic[- ]?logic|pre[- ]?charg\w*/i,
  quant:/quantiz\w*|zero[- ]?point/i,systolic:/systolic|pipeline\w*/i
}
export function candidatesFor(topic:Topic,papers:Paper[]):Hit[]{
  const pattern=searches[topic.key]
  const hits:Hit[]=[]
  for(const paper of papers){
    const manual=paper.id.startsWith('U-')
    const fields=[paper.title,...paper.architecture,...paper.analysis]
    for(const [i,line] of fields.entries()){
      const word=pattern?.exec(line)??(manual?topic.detect.exec(line):null)
      if(!word)continue
      const pos=paper.level==='导入 PDF'?i>0&&i<=paper.architecture.length?paper.locators[i-1]:undefined:paper.level==='自录笔记'?paper.locators[0]:undefined
      const locator=manual?(pos||'自录材料 · 待核原文'):'题名匹配 · 待核原文'
      const start=Math.max(0,word.index-40)
      hits.push({paper,kind:'compare',keys:[topic.key],locator,page:pageOf(pos||''),raw:pos||'',
        why:topic.name+' · '+word[0],note:manual?(start?'…':'')+line.slice(start,start+160):
        '题名含 “'+word[0]+'”。请核对该文的触发条件、数据通路和测量边界。'})
      break
    }
    if(hits.length>=3)break
  }
  return hits
}
function caveats(text:string){
  const found:Finding[]=[]
  for (const [detect,title,body] of [
    [/首创|首次|首个|从未|唯一|世界第一|first ever|first to/i,'首创性需要独立检索','内置书目仅覆盖部分出版记录。请补查同义术语、早期会议版本和本库之外的公开工作。'],
    [/零开销|无开销|完全隐藏|完全消除|绝不|不增加|没有.{0,6}开销|100%|所有情况下|任意输入|无条件|任何情况下/,'绝对表述缺少边界','至少给出资源上限、最坏输入、失败回退和不成立的工作区间。'],
    [/(?:tops|tflops|gops|能效|功耗).{0,22}(?:\/w|提高|降低|下降|\d+)|(?:提升|提高|降低|下降|节省).{0,12}\d+[%倍×x]/i,'收益的分母是否一致？','列出精度、稀疏分布、活动、PVT、操作计数、加载与外围边界。分别报告实测、仿真和估算。'],
    [/无损|全精度|完全精确|零误差|精度不变|不损失精度/i,'“精确”相对于哪个算子？','把输入量化、舍入位置、中间位宽、饱和与输出格式写入参考模型。分开核对 bit-exact 与任务质量。'],
    [/芯片实测|流片|silicon/i,'交付测量来源','标明芯片批次、样本数、测试图样、量测平台和校准边界。']
  ] as [RegExp,string,string][]){
    const hit=text.match(detect)
    if(hit)found.push({title,body:`“${hit[0]}”需要补充证据。${body}`,topic:'claim'})
  }
  return found
}
export function review(text:string,extras:Paper[]=[],plus:string[]=[],minus:string[]=[],pinned:string[]=[]){
  const candidates=matchTopics(text)
  const detected=[...candidates,...topics.filter(t=>plus.includes(t.key)&&!candidates.some(m=>m.topic.key===t.key)).map(topic=>({topic,phrase:'手动添加',explicit:true}))].filter(m=>!minus.includes(m.topic.key))
  const papers=[...extras,...library]
  const matches=detected.map(m=>({...m,sources:candidatesFor(m.topic,papers)}))
  const used=new Map<string,Hit>()
  function add(h:Hit){
    const key=h.paper.id,prev=used.get(key)
    if(!prev)used.set(key,{...h})
    else prev.keys=[...new Set([...prev.keys,...h.keys])]
  }
  for(const {sources} of matches)if(sources.length)add(sources[0])
  for(const {sources} of matches)for(const h of sources.slice(1))add(h)
  for(const id of pinned){
    const p=papers.find(p=>p.id===id)
    if(!p)continue
    if(used.has(p.id))continue
    used.set(p.id,{paper:p,kind:'manual',locator:p.locators[0]||'图页待复核',page:pageOf(p.locators[0]||''),note:(p.architecture[0]||p.title).slice(0,160),why:'作者指定对照',raw:p.locators[0]||'',keys:[]})
  }
  let count=0
  const families=new Set([...used.values()].map(h=>h.paper.family))
  for(const hit of lexical(text,papers)){
    if(!families.has(hit.paper.family)&&!pinned.includes(hit.paper.id)&&count<4){
      add(hit);families.add(hit.paper.family);count++
    }
  }
  const hits=[...used.values()]
  const primary=matches[0]?.topic??fallback
  const audit=[...conflicts(text),...caveats(text)]
  const clauses=claims(text)
  const benefit=clauses.find(c=>c.label==='预期收益')?.value
  if(benefit&&!clauses.find(c=>c.label==='对照基线')?.value&&matches.length) audit.push({topic:'claim',title:'这项收益与谁比较？',body:'原文提到“'+benefit+'”。'+primary.baseline})
  const findings:Finding[]=[...matches.length?matches:[{topic:fallback}]].flatMap(({topic:t})=>[
    {topic:t.key,title:t.ask,body:t.why},{topic:t.key,title:t.second,body:t.alternative}
  ])
  if(matches.length>1){
    const [a,b]=matches.map(m=>m.topic)
    if(!(['zero','port'].includes(a.key)&&['zero','port'].includes(b.key)))findings.splice(2,0,{topic:'joint',title:'两项改动的收益能独立复现吗？',body:`在同一组输入上做四次实验，分别关闭两项、单开“${a.name}”、单开“${b.name}”和同时启用。比较争用的端口与重叠时间，单独列出相互影响。`})
  }
  const conditions=metricsInText(text)
  return {hits,primary,matches,candidates,conditions,clauses,
    headline:matches.length?(matches.every(m=>m.explicit)?'已选定对照机制':'机制已识别，仍需核对'):hits.length?'仅找到相关线索':'现有证据不足',
    findings:[...findings.slice(0,2),...audit,...findings.slice(2)]}
}
export type Report=ReturnType<typeof review>
export type Turn={ask:string;reply:string;feedback:string;key:string;extra?:string}
export function questions(r:Report){
  const topic=r.primary
  return [
    {ask:topic.ask,help:topic.why,key:'condition',test:topic.probe},
    {ask:topic.second,help:topic.alternative,key:'stress',test:/最坏|极端|失效|超时|不足|退化|限制|冲突|回退|边界|上限|不利|打散|密集|溢出|相消|压力/},
    {ask:r.hits.length?`面对 ${edition(r.hits[0].paper)} 这条线索，你的关键改动在哪里？`:'最接近的公开方案是什么，为什么选它？',help:'分开描述已有条件、新增机制和只有新设计才会发生的可观测事件。',key:'difference',test:/不同|已有|前者|后者|相比|增加|替代|我们|区别|额外|改为|取消/},
    {ask:'如何排除资源增加或精度放宽带来的收益？',help:topic.baseline,key:'baseline',test:/固定|相同|统一|控制|同样|等效|一致|相等|等面积|不变/},
    {ask:'哪一条数据会让你撤回或收窄这项结论？',help:topic.reject,key:'failure',test:/如果|若|否则|超过|低于|高于|不再|放弃|撤回|失败|退化|无效|阈值|小于|大于/}
  ]
}
export function respond(report:Report,index:number,answer:string):Turn{
  const q=questions(report)[index]
  const reply=answer.trim()
  const has=q.test.test(reply)
  const evidence=/\d|实测|波形|表格|日志|仿真|测试集|数据集|图中|报告/.test(reply)
  const feedback=(!has?'尚未找到针对这个问题的明确条件。'+q.help:!evidence?'回答提到了关键条件。请补一个可以核对的数值、波形或实验记录。':'回答包含相关条件和证据线索。下一步请核实测量边界与对应的原始记录。')
  return {ask:q.ask,reply,feedback,key:q.key}
}
