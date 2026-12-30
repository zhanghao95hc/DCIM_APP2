import { inputWidth, phases, validate, request, type Spec,type Matrix, type Side, inInt, roundedZeros } from './spec.ts'

export const dot=(x:number[],w:number[])=>x.reduce((sum,n,i)=>sum+n*w[i],0)
const repr=new DataView(new ArrayBuffer(4))
export function bf16(n:number){
  if(n===0)return 0
  repr.setFloat32(0,n,false)
  return repr.getUint16(0,false)
}
export function isBf16(n:number){
  repr.setFloat32(0,n,false)
  return Number.isFinite(n)&&Math.abs(n)<=128&&Number.isInteger(n*64)&&repr.getUint16(2,false)===0&&repr.getFloat32(0,false)===n
}
export function word(n:number,b:number){
  const base=2**b
  return ((n%base)+base)%base
}
export const code=(n:number,s:Spec)=>s.goal==='float'?bf16(n):word(n,s.xBits)
export function slice(v:number,s:Spec,p:number){
  const shift=inputWidth(s)*(s.mode==='lsb'?p:phases(s)-1-p)
  return (code(v,s)>>>shift)&(2**inputWidth(s)-1)
}
function pop(n:number){
  n=n-((n>>>1)&0x55555555)
  n=(n&0x33333333)+((n>>>2)&0x33333333)
  return (((n+(n>>>4))&0x0f0f0f0f)*0x01010101)>>>24
}
export function distance(a:number,b:number,width:number){
  if(width<=32)return pop((a^b)&(width===32?-1:2**width-1))
  return pop(a^b)+pop((Math.floor(a/2**32)^Math.floor(b/2**32))&(2**(width-32)-1))
}
export function booth(x:number,n:number){
  const r:number[]=[]
  for(let i=0;i<n;i+=2)r.push((i?((x>>(i-1))&1):0)+((x>>i)&1)-2*((x>>(i+1))&1))
  return r
}
export function carryRun(a:number,b:number,n:number){
  let run=0,best=0
  for(let i=0;i<n;i++) {
    const sum=(a&1)+(b&1)
    run=sum===2?1:(sum===1&&run?run+1:0)
    if(run>best)best=run
    a=Math.floor(a/2);b=Math.floor(b/2)
  }
  return best
}
function nearestEven(v:number){
  const m=Math.floor(v),d=v-m
  return d<0.5||d===0.5&&m%2===0?m:m+1
}
export function aligned(products:number[],s:Spec){
  const aligned:number[]=[],steps:number[]=[]
  for(let i=0;i<products.length;i+=s.group){
    const parts=products.slice(i,i+s.group)
    const peak=Math.max(...parts.map(Math.abs))
    const step=peak===0?0:2**(Math.floor(Math.log2(peak))-s.keep+1)
    steps.push(step)
    for(const p of parts)aligned.push(step===0?0:nearestEven(p/step)*step)
  }
  return {aligned,steps}
}
export function rowInfo(x:number[],s:Spec){
  const products=x.map((v,i)=>v*s.weights[i])
  const exact=products.reduce((a,b)=>a+b,0)
  const scale=s.goal==='float'?64:1
  const limit=2**(s.acc-1)
  let overflow=0,carry=0
  function clip(v:number){
    if(v<-limit||v>=limit)overflow++
    return Math.min(limit-1,Math.max(-limit,v))
  }
  const levels:number[][]=[products]
  let sat=products.map(clip)
  let row=products
  while(row.length>1){
    const r=[],sc=[]
    for(let i=0;i<row.length;i+=2){
      const a=row[i],b=row[i+1]??0
      r.push(a+b)
      sc.push(clip(sat[i]+(sat[i+1]??0)))
      if(i+1<row.length)carry=Math.max(carry,carryRun(a*scale,b*scale,s.acc))
    }
    row=r;levels.push(row);sat=sc
  }
  const loads:number[]=[]
  for(let i=0;i<x.length;i+=s.group)loads.push(x.slice(i,i+s.group).filter(v=>v!==0).length)
  const rounds=Math.max(...loads)
  const half=s.xBits/2
  const wrong=x.map(v=>(v&(1<<(half-1)))?v-2**half:v)
  const sliced=dot(wrong,s.weights)
  const fp=s.goal==='float'?aligned(products,s):undefined
  const restored=fp?.aligned.reduce((a,b)=>a+b,0)??exact
  const output=s.goal==='float'?restored:s.goal==='sign'?sliced:s.goal==='overflow'?sat[0]:exact
  const error=Math.abs(exact-output)
  const inputs=x.map(v=>code(v,s))
  return {x,inputs,products,levels,exact,overflow,carry,output,error,loads,rounds,fp}
}
export type Row=ReturnType<typeof rowInfo>
export function transitions(prev:Row|undefined,cur:Row,s:Spec) {
  let toggle=0,tree=0,recoded=0
  if(prev){
    for(let i=0;i<s.k;i++){
      toggle+=distance(prev.inputs[i],cur.inputs[i],s.xBits)
      if(s.goal!=='float'){
        const a=prev.inputs[i],b=cur.inputs[i]
        for(let j=0;j<s.xBits;j+=2) {
          const fa=(j?((a>>(j-1))&1):0)+((a>>j)&1)-2*((a>>(j+1))&1)
          const fb=(j?((b>>(j-1))&1):0)+((b>>j)&1)-2*((b>>(j+1))&1)
          if(fa!==fb)recoded++
        }
      }
    }
    const scale=s.goal==='float'?64:1
    for(let d=1;d<cur.levels.length;d++){
      const a=prev.levels[d],b=cur.levels[d]
      for(let j=0;j<a.length;j++)tree+=distance(a[j]*scale,b[j]*scale,s.acc)
    }
  }
  return {toggle,tree,booth:recoded}
}
export function stream(m:Matrix,s:Spec,cache=new Map<number[],Row>()){
  let prev:Row|undefined
  let score=0,toggle=0,window=0,zeros=0
  const runs=Array<number>(s.k).fill(0)
  const rows=m.map((x,t)=>{
    let r=cache.get(x)
    if(!r){r=rowInfo(x,s);cache.set(x,r)}
    const diff=transitions(prev,r,s)
    prev=r
    let lost=0,completed=0
    for(let i=0;i<x.length;i++){
      if(!x[i]){
        runs[i]++;zeros++
        if(runs[i]===s.span){completed++;runs[i]=0}
      }
      if(x[i]!==0||t===m.length-1){lost+=runs[i];runs[i]=0}
    }
    window+=completed
    const value=({toggle:diff.toggle,tree:diff.tree,booth:diff.booth,sign:r.error,overflow:r.overflow,
      carry:r.carry,lanes:r.rounds,float:r.error,window:lost})[s.goal]
    score+=value;toggle+=diff.toggle
    return {...r,...diff,lost,completed,value}
  })
  return {rows,score,toggle,window,zeros}
}
export type Track=ReturnType<typeof stream>
export type Frame=Track['rows'][number]
export type Stimulus={s:Spec,a:Matrix,b:Matrix,tries:number,method:string}
export type Experiment=Stimulus&{A:Track,B:Track,equal:number,same:boolean,matchedToggles:number,id:string}
function checkMatrix(m:Matrix,s:Spec,side:Side){
  request(Array.isArray(m)&&m.length===s.t,side+' 向量数不符')
  m.forEach((x,i)=>{
    request(Array.isArray(x)&&x.length===s.k,`${side} 第 ${i+1} 行通道数不符`)
    for (const v of x) request(s.goal==='float'?isBf16(v):inInt(v,s.xBits),`${side} 第 ${i+1} 行输入值不符合格式`)
  })
}
function signature(text:string){
  let h=2166136261,g=1779033703
  for(let i=0;i<text.length;i++){
    const c=text.charCodeAt(i)
    h=Math.imul(h^c,16777619)
    g=Math.imul(g^c,0x5bd1e995)
  }
  return [h,g].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('').toUpperCase()
}
export const identity=(x:Stimulus)=>'TW-'+signature(JSON.stringify([Object.entries(x.s).sort(([a],[b])=>a<b?-1:a>b?1:0),x.a,x.b]))
export function core(x:Stimulus):Stimulus {const {s,a,b,tries,method}=x;return {s,a,b,tries,method}}
export function inspect(data:Stimulus):Experiment {
  const {s,a,b,method,tries}=data
  validate(s)
  request(typeof method==='string'&&method.length<=150&&Number.isInteger(tries)&&tries>=0,'实验来源信息有误')
  checkMatrix(a,s,'A');checkMatrix(b,s,'B')
  const memo=new Map<number[],Row>()
  const A=stream(a,s,memo),B=stream(b,s,memo)
  const same=a.map(x=>x.join(',')).sort().join('|')===b.map(x=>x.join(',')).sort().join('|')
  const equal=A.rows.filter((r,i)=>r.exact===B.rows[i].exact).length
  const matchedToggles=A.rows.filter((r,i)=>r.toggle===B.rows[i].toggle).length
  request(!s.matchToggle||matchedToggles===s.t,'输入翻转数不同，首处分歧在第 '+(A.rows.findIndex((r,i)=>r.toggle!==B.rows[i].toggle)+1)+' 拍')
  request(!s.matchDot||equal===s.t,`点积不等，首处分歧在第 ${1+A.rows.findIndex((r,i)=>r.exact!==B.rows[i].exact)} 拍`)
  request(!s.sameSet||same,'输入向量多重集不同，不能作为同集合对照')
  const count=roundedZeros(s)
  request(A.zeros===count&&B.zeros===count,`零元素数不符，约束为每侧 ${count} 个，实际为 A ${A.zeros} / B ${B.zeros}`)
  return {...core(data),A,B,equal,same,matchedToggles,id:identity(data)}
}
