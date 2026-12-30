import {topics,type Topic} from './topics.ts'
import {type Paper} from './engine.ts'

// These are testable questions written for the workspace, not claims in the papers.
const links:[string,string,string,string][]=[
  ['zero','balance','均衡负载会消耗原本可用的连续零窗口吗？','冻结非零位置的多重集，分别开关压紧和预写。在相同写入截止时间下比较净停顿、每批提交次数和尾组长度。'],
  ['zero','fault','一次纠错重读能否撞上同址预写？','在权重生效边界前后各触发一次重读。记录请求版本、实际读出版本、回滚周期和重放的能量。'],
  ['port','psum','部分和写回与下一层权重写入能共用一个写口吗？','改变两路请求的相位和突发长度，固定总存储位与总带宽。核对每个部分和地址、请求延时分布和净吞吐。'],
  ['align','outlier','异常值旁路能否缩短共享对齐窗口，同时保护相消后的有效位？','保持输入和总尾数存储位一致，比较整组扩位与单项旁路。交换异常值位置，记录符号翻转、最坏绝对误差和旁路开销。'],
  ['balance','gating','跨通道迁移会打散时钟门控所需的长空闲段吗？','固定同一组稀疏张量，分别改变重排深度和门控粒度。比较被门控周期、唤醒次数、最大组负载和能量。'],
  ['booth','sign','位片边界需要重复符号补偿吗？','让负数最高位和低片符号位分别翻转，比较整字编码与拆片编码。逐组核对重叠位、补偿项和最终点积。'],
  ['lut','cache','查表项和乘积缓存争用的存储位是否值得保留？','在同一面积和写带宽下扫输入重复距离与权重切换频率。把预计算和失效重填计入总访问周期。'],
  ['tree','voltage','相同输入翻转下，局部归约活动会改变最低可用电压吗？','保持输入翻转、点积和频率一致，交错激活不同子树。扫电源与输入偏斜，记录首错位置并分开比较电路与系统边界。'],
  ['transpose','systolic','转置换向能和阵列流水排空重叠多少拍？','固定矩阵与访存次数，扫长宽比和换向时刻。跟踪首尾 token、冲突 bank 以及填充与排空周期。'],
  ['attention','decode','预填充时合适的分块在单 token 解码中仍然合适吗？','保持 KV 容量、带宽和数值格式一致，扫上下文长度。分开记录首 token 延时、稳态逐词延时和归约误差。'],
  ['mx','posit','不同动态范围编码付出的移位代价集中在哪里？','用同一输入范围、存储预算和误差目标，分别统计极端指数、解码路径延时、共享对齐开销和最坏误差。'],
  ['snn','zero','没有脉冲的时间步都能安全挪给预写吗？','对保持同一脉冲计数的不同序列，核对膜电位衰减、突触权重版本和提交截止时间。'],
  ['compiler','tree','自动拼接的归约树是否会放大局部活动热点？','固定算子、时钟和有效计算数，只改变拼接形状。按层记录翻转，再用相同布局约束比较拥塞和路径。'],
  ['approx','quant','截断误差和非对称零点偏移会互相放大吗？','分别启用截断和零点修正，并单独测量同时启用的组合。跨零输入时，记录均值偏移、极值与符号改变次数。'],
  ['dynamic','voltage','预充不足会限制低压读出和归约共用的时间吗？','比较长时间静止后翻转与连续交替。固定采样时刻，在电路仿真中扫预充宽度和电源，记录最差判决余量。'],
  ['quant','zero','量化编码的全零是否真是可以省略的乘法？','分别输入编码零和实数零对应的零点值。核对校正项、写掩码和下一组权重版本，并检查最终结果。']
]
const tags=new WeakMap<Paper,Set<string>>()
function classify(paper:Paper){
  let set=tags.get(paper)
  if(set)return set
  const body=[paper.title,...paper.architecture,...paper.analysis,...paper.limitations].join('\n').normalize('NFKC').toLowerCase().slice(0,85000)
  set=new Set(topics.filter(t=>t.detect.test(body)).map(t=>t.key))
  tags.set(paper,set)
  return set
}
export function crossings(main:Topic,papers:Paper[]){
  return links.filter(([x,y])=>x===main.key||y===main.key).map(([x,y,ask,plan])=>{
    const peer=topics.find(t=>t.key===(main.key===x?y:x))!
    const shared=papers.filter(p=>{const set=classify(p);return set.has(x)&&set.has(y)})
    const families=new Set(shared.map(p=>p.family))
    return {peer,ask,plan,shared,families:families.size}
  }).sort((a,b)=>a.families-b.families)
}
