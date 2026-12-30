import {useState,useEffect,useRef} from 'react'
import {Bookmark,ArrowUpRight,Paperclip,ArrowLeft,ArrowRight,Search,Plus,FilePlus2,ChevronRight,BookOpen,X,Minus,ExternalLink} from 'lucide-react'
import {Icon,Modal,Select,Tabs} from '../ui'
import {external,message,read,readGroup,writeGroup,readFile} from '../host'
import {type Paper,library,edition,cite, type Hit,inPaper,pageOf} from './engine'
import { request } from '../core/spec'
import type {PDFDocumentProxy} from 'pdfjs-dist'
type FileStatus=Record<string,string>
export type EvidenceTools={
  hide:()=>void;edit:(p:Paper)=>void;discard:(p:Paper)=>void;status:FileStatus;papers:Paper[];stars:string[]; pins:string[];
  star:(p:Paper)=>void;pin:(p:Paper)=>void;details:(p:Paper,focus?:Hit)=>void;
  pdf:(p:Paper,page:number)=>void;file:()=>void;note:()=>void;library:()=>void
}
export const verified='指纹一致',different='指纹与台账不同',added='已导入原文'
export async function hash(bytes:Uint8Array){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',Uint8Array.from(bytes)))).map(i=>i.toString(16).padStart(2,'0')).join('')
}
export async function loadFiles(extra:Paper[]):Promise<FileStatus>{
  const status:FileStatus={}
  const papers=[...library,...extra].filter(p=>p.sha)
  const keys=await readGroup(papers.map(p=>'attached:'+p.id))
  papers.forEach((p,i)=>{if(keys[i]===p.sha)status[p.id]=p.level==='导入 PDF'?added:verified})
  return status
}
export const attach=async(p:Paper,bytes:Uint8Array)=>{
  await writeGroup([['pdf:'+p.id,Uint8Array.from(bytes)],['attached:'+p.id,p.sha]])
}
function StarButton({p,t}:{p:Paper;t:EvidenceTools}){
  const on=t.stars.includes(p.id)
  return <Icon label={on?'取消收藏':'收藏文献'} active={on} onClick={()=>t.star(p)}><Bookmark fill={on?'currentColor':'none'}/></Icon>
}
export function SourceButton({p,t,page=1}:{p:Paper;t:EvidenceTools;page?:number}){
  if(t.status[p.id])return <button onClick={()=>t.pdf(p,page)}>查看原文 <ArrowUpRight/></button>
  const url=cite(p)
  if(!url)return null
  return <button title="通过默认浏览器访问出版方" onClick={()=>external(url)}>出版页 <ArrowUpRight/></button>
}
export function Margin({hits,tools:t}:{hits:Hit[];tools:EvidenceTools}){
  const [filter,pick]=useState('all')
  const filtered=hits.map((h,index)=>({...h,index})).filter(h=>filter==='all'||(filter==='star'?t.stars.includes(h.paper.id):filter==='pdf'?!!t.status[h.paper.id]:h.kind!=='words'))
  return <aside className="evidenceRail">
    <button className="sideClose" aria-label="收起侧栏" onClick={t.hide}><X/>收起证据</button>
    <div className="lineBetween evidenceHead"><h2><Paperclip/> 相关证据</h2><Select label="证据筛选" value={filter} options={[['all','全部文献'],['primary','机制对照'],['pdf','可读全文'],['star','已收藏']]} onChange={pick}/></div>
    {!filtered.length&&<div className="blankEvidence"><p>{hits.length?'当前筛选没有命中。':'开始预审后，这里会列出对照论文及出处。'}</p><button onClick={t.library}><BookOpen/>浏览文献库</button></div>}
    {filtered.map(h=>{
      const p=h.paper
      return <article className="citation" key={p.id} id={'ref-'+h.index}>
        <div className="lineBetween"><button className="citeName" onClick={()=>t.details(p,h)}>[{h.index+1}]　{edition(p)}</button><StarButton p={p} t={t}/></div>
        <h3 lang="en">{p.title}</h3>
        <blockquote>
          <em>{h.kind==='words'||h.kind==='manual'?h.why:h.locator}</em>
          <p>{h.note}</p>
        </blockquote>
        <div className="inline"><SourceButton p={p} t={t} page={h.page}/><button onClick={()=>t.details(p,h)}>证据详情</button></div>
        {h.kind==='words'&&<small>仅文字相关，需进一步核对。</small>}
        {t.status[p.id]===different&&<small>本机 PDF 与台账指纹不同，图页需复核。</small>}
        {!t.status[p.id]&&<small>{p.level==='导入 PDF'?'仅有导入文本':p.level} · 未关联本机 PDF</small>}
      </article>
    })}
  </aside>
}
export function PaperDetail({p,h,t,close}:{p:Paper;h?:Hit;t:EvidenceTools;close:()=>void}){
  const [tab,change]=useState(0)
  const [query,find]=useState('')
  const [warning,err]=useState('')
  const linked=p.related.map(id=>library.find(l=>l.id===id)).filter(Boolean) as Paper[]
  const lines=[p.locators,p.architecture,p.metrics,p.limitations,p.analysis][tab]
  const isPinned=t.pins.includes(p.id)
  const imported=p.level==='导入 PDF'
  const custom=p.id.startsWith('U-')
  const [attached,local]=useState(false)
  useEffect(()=>{let active=true;read('attached:'+p.id).then(v=>{if(active)local(!!v)}).catch(()=>{});return ()=>{active=false}},[p.id])
  return <Modal title="证据详情" close={close} width={890} footer={<>
    <button onClick={()=>t.pin(p)}>{isPinned?'移出指定对照':'指定为对照'}</button>
    <SourceButton p={p} t={t} page={h?.page}/>
    {cite(p)&&t.status[p.id]&&<button onClick={()=>Promise.resolve(external(cite(p))).catch(e=>err(message(e)))}>出版页<ExternalLink/></button>}
  </>}>
    <div className="stack paperDetail">
      <div className="lineBetween"><strong>{edition(p)} · {p.category}</strong><StarButton p={p} t={t}/></div>
      <h2>{p.title}</h2>
      <div className="wrap muted">{p.authors.join(', ')}{p.doi&&<p>DOI {p.doi}</p>}</div>
      <p className={t.status[p.id]===different?'hint':'muted'}>{p.level} · {t.status[p.id]||'本机未关联 PDF'}{p.version?' · '+p.version:''}　{p.source}</p>
      {h&&<div className="hint"><b>{h.why}</b><br/>{h.note}{h.raw&&<p>{h.raw}</p>}</div>}
      {linked.length>0&&<div className="inline">同族版本{linked.map(v=><button key={v.id} onClick={()=>t.details(v)}>{edition(v)}<ChevronRight/></button>)}</div>}
      {(custom||attached)&&<div className="inline">
        {custom&&p.level!=='导入笔记'&&<button onClick={()=>t.edit(p)}>编辑文献与笔记</button>}
        <button className="danger" onClick={()=>t.discard(p)}>{custom?'移除自录文献':'移除导入的 PDF 副本'}</button>
      </div>}
      {warning&&<p className="negative">{warning}</p>}
      {p.sha&&<details><summary>查看 SHA-256</summary><p className="mono wrap muted">{p.sha}</p></details>}
      {custom?<><Tabs items={['图页定位',imported?'全文文本':'机制','测量条件','限制','阅读分析']} value={tab} change={v=>{change(v);find('')}}/>
      {imported&&tab===1&&<input type="search" placeholder="按页筛选全文" aria-label="按页筛选全文" value={query} onChange={e=>find(e.target.value)}/>}
      {lines.length?lines.map((s,i)=>s.toLowerCase().includes(query.trim().toLowerCase())&&<div className="paperLine" key={i}>
        <p>{imported&&tab===1?p.locators[i]+' · ':''}{s}</p>
        {t.status[p.id]&&(tab===0||imported&&tab===1)&&<button onClick={()=>t.pdf(p,pageOf(p.locators[i]))}>第 {pageOf(p.locators[i])} 页</button>}
      </div>):<p className="muted">这项资料尚未收录。</p>}</>:<p className="hint">这条记录仅提供公开书目信息。请在「文献库」导入有权使用的 PDF 或录入笔记，核对原文后再作结论。</p>}
    </div>
  </Modal>
}

export function Collection({t}:{t:EvidenceTools}){
  const [q,type]=useState('')
  const [filter,pick]=useState('全部文献')
  const [venue,select]=useState('全部来源')
  const [year,choose]=useState(0)
  const [related,group]=useState(false)
  const [max,more]=useState(24)
  const matches=t.papers.filter(p=>(filter==='全部文献'||(filter==='收藏'?t.stars.includes(p.id):filter==='有 PDF'?t.status[p.id]:filter==='我的文献'?p.id.startsWith('U-'):!t.status[p.id]))&&(venue==='全部来源'||p.venue===venue)&&(!year||p.year===year)&&inPaper(p,q))
  const seen=new Set<string>()
  const visible=matches.filter(p=>{if(!related)return true;if(seen.has(p.family))return false;seen.add(p.family);return true})
  return <main className="research">
    <div className="lineBetween"><h1>文献库</h1><div className="inline"><button onClick={t.note}><FilePlus2/>录入笔记</button><button className="primary" onClick={t.file}><Plus/>导入 PDF</button></div></div>
    <p className="muted">内置 {library.length} 条公开书目，含出版信息，不含全文和笔记。当前可打开 {Object.keys(t.status).length} 份 PDF。会议和期刊版本分别保留。</p>
    <div className="filterRow"><div className="searchBox"><Search/><input aria-label="搜索文献" type="search" value={q} onChange={e=>type(e.target.value)} placeholder="题名、图号、机制、作者、DOI 或笔记关键词"/></div>
      <Select label="文献范围" value={filter} options={['全部文献','收藏','有 PDF','缺 PDF','我的文献']} onChange={pick}/>
      <Select label="会议或期刊" value={venue} options={['全部来源',...new Set(t.papers.map(p=>p.venue))]} onChange={select}/>
      <Select label="年份" value={year} options={[[0,'全部年份'],...[...new Set(t.papers.map(p=>p.year).filter(Boolean))].sort((a,b)=>b-a)]} onChange={choose}/>
    </div>
    <div className="lineBetween"><strong>匹配 {matches.length} 篇{related?' · '+visible.length+' 组':''}</strong>{t.papers.some(p=>p.related.length>0)&&<label className="check"><input type="checkbox" checked={related} onChange={e=>group(e.target.checked)}/>合并同族版本</label>}</div>
    <div className="libraryList">
      {visible.slice(0,max).map(p=><article className="record" key={p.id}>
        <div><button className="citeName" onClick={()=>t.details(p)}>{edition(p)}</button><div className="muted">{p.category}</div>
          {related&&p.related.length>0&&<small>同族共 {p.related.length+1} 篇</small>}
        </div>
        <div><button className="recordName" onClick={()=>t.details(p)}>{p.title}</button><p className="muted">{p.level} · {t.status[p.id]||'未关联 PDF'}</p></div>
        <div className="inline"><StarButton t={t} p={p}/><button onClick={()=>t.details(p)}>详情</button></div>
      </article>)}
      {!matches.length&&<div className="empty">当前条件下没有匹配的文献。请减少关键词或调整筛选。</div>}
      {max<visible.length&&<button onClick={()=>more(max+24)}>继续显示</button>}
    </div>
  </main>
}
export function AddPaper({init,save,close,all,editing=false}:{init?:Paper;editing?:boolean;save:(p:Paper)=>Promise<void>;close:()=>void;all:Paper[]}){
  const [v,update]=useState<Paper>(()=>init??{id:'U-'+crypto.randomUUID(),title:'',doi:'',venue:'本地',year:new Date().getFullYear(),no:'',category:'我的文献',source:'用户录入',family:'',related:[],authors:[],locators:[],metrics:[],analysis:[],architecture:[],limitations:[],level:'自录笔记',pages:0,sha:'',version:''})
  const [error,fail]=useState('')
  const [saving,set]=useState(false)
  const pdf=init?.level==='导入 PDF'
  const [notes,take]=useState(editing?(pdf?v.analysis[0]:v.architecture[0])||'':'')
  const link=v.doi&&all.find(w=>v.id!==w.id&&w.doi&&w.doi.toLowerCase()===v.doi.trim().toLowerCase())
  async function submit(){
    try{
      set(true)
      request(v.title.trim()&&v.venue.trim(),'请填写题名和来源')
      request(Number.isInteger(v.year)&&(v.year===0||v.year>=1900&&v.year<3000),'年份无效，未知请留空')
      request(!v.doi||/^10\.\d{4,9}\/\S+$/i.test(v.doi.trim()),'DOI 格式应为 10.xxxx/xxxx')
      if(!pdf)request(notes.trim(),'请填写机制笔记')
      await save({...v,title:v.title.trim(),doi:v.doi.trim(),family:v.id,authors:v.authors.map(a=>a.trim()).filter(Boolean),
        architecture:pdf?v.architecture:[notes.trim()],analysis:pdf?(notes.trim()?[notes.trim()]:[]):v.analysis})
    }catch(e){fail(message(e))}finally{set(false)}
  }
  return <Modal title={editing?'编辑文献与笔记':init?'确认论文信息':'新增文献笔记'} close={close} width={730} footer={<><button onClick={close}>取消</button><button className="primary" disabled={saving} onClick={submit}>{editing?'保存修改':'加入本地文献库'}</button></>}>
    <div className="stack">
      {pdf&&init&&<p className="hint">{init.pages} 页 · 可检索文本 {init.architecture.length} 页。{!init.architecture.length?'未发现文本层。可保留 PDF 并填写笔记，或先做文字识别。':'请确认自动提取的题名和 DOI。'}</p>}
      <label className="field">题名<textarea rows={2} value={v.title} maxLength={420} onChange={e=>update({...v,title:e.target.value})}/></label>
      <label className="field">作者（可选，用分号分隔）<input value={v.authors.join('；')} maxLength={1900} onChange={e=>update({...v,authors:e.target.value.split(/[;；]/)})}/></label>
      <div className="formGrid">
        <label className="field">来源<input value={v.venue} maxLength={45} onChange={e=>update({...v,venue:e.target.value})}/></label>
        <label className="field">年份<input type="number" value={v.year||''} onChange={e=>update({...v,year:Number(e.target.value)})}/></label>
        <label className="field">DOI（可选）<input value={v.doi} maxLength={150} onChange={e=>update({...v,doi:e.target.value})}/></label>
        {!pdf&&<label className="field">页码 / 图号<input value={v.locators[0]||''} onChange={e=>update({...v,locators:e.target.value?[e.target.value]:[]})} maxLength={250}/></label>}
      </div>
      {link&&<small>同 DOI 已有记录 “{link.title}”。新记录会作为补充材料独立保留。</small>}
      <label className="field">机制笔记{pdf?'（可选）':''}<textarea value={notes} maxLength={5800} onChange={e=>take(e.target.value)}/></label>
      <label className="field">待验证的限制<textarea maxLength={2500} value={v.limitations[0]||''} onChange={e=>update({...v,limitations:e.target.value?[e.target.value]:[]})}/></label>
      {error&&<p className="negative">{error}</p>}
    </div>
  </Modal>
}
export function Reader({paper:p,go,status,close}:{paper:Paper;go:number;status:string;close:()=>void}){
  const [doc,loaded]=useState<PDFDocumentProxy>()
  const [page,setPage]=useState(go)
  const [zoom,change]=useState(1)
  const [error,fail]=useState('')
  const [actual,mark]=useState('')
  const canvas=useRef<HTMLCanvasElement>(null)
  const box=useRef<HTMLDivElement>(null)
  const [busy,setBusy]=useState(true)
  useEffect(()=>{
    let alive=true,book:PDFDocumentProxy|undefined
    ;(async()=>{
      const lib=await import('./pdf')
      const bytes=await read<Uint8Array>('pdf:'+p.id)
      request(bytes,'请先导入本地 PDF 文件')
      const sha=await hash(bytes)
      if(alive)mark(sha)
      book=await lib.loadPdf(bytes)
      if(!alive){book.destroy();return}
      loaded(book);setPage(Math.max(1,Math.min(go,book.numPages)))
    })().catch(e=>{if(alive)fail(message(e))})
    return ()=>{alive=false;book?.destroy()}
  },[p.id,go])
  useEffect(()=>{
    if(!doc)return
    let valid=true,cancel:(()=>void)|undefined
    setBusy(true)
    ;(async()=>{
      const pdfPage=await doc.getPage(page)
      if(!valid)return
      const viewport=pdfPage.getViewport({scale:1})
      const scale=Math.min(2.8,2400/viewport.width,3300/viewport.height)
      const view=pdfPage.getViewport({scale})
      const node=canvas.current!
      node.height=Math.ceil(view.height);node.width=Math.ceil(view.width)
      const rendering=pdfPage.render({canvas:node,viewport:view})
      cancel=()=>rendering.cancel()
      await rendering.promise
      if(valid){setBusy(false);box.current?.scrollTo(0,0)}
    })().catch(e=>{if(valid)fail('无法渲染此页。'+message(e))})
    return ()=>{valid=false;cancel?.()}
  },[doc,page])
  return <Modal title={edition(p)+' · 本地 PDF'} close={close} width={1140}>
    <div className="stack">
      <div className="lineBetween">
        <div className="inline"><Icon label="上一页" disabled={!doc||page===1} onClick={()=>setPage(page-1)}><ArrowLeft/></Icon>
          <span>第 {page} / {doc?.numPages||'…'} 页</span>
          <Icon label="下一页" disabled={!doc||page>=doc.numPages} onClick={()=>setPage(page+1)}><ArrowRight/></Icon></div>
        <div className="inline"><Icon label="缩小原文" disabled={zoom<=.75} onClick={()=>change(zoom-.25)}><Minus/></Icon>{zoom*100}%
          <Icon label="放大原文" disabled={zoom>=2.5} onClick={()=>change(zoom+.25)}><Plus/></Icon></div>
      </div>
      {actual&&actual!==p.sha?<p className="hint">文件指纹与台账不同，请按图号复核。当前 SHA-256 <span className="mono wrap">{actual}</span></p>:<small>{status}</small>}
      {error?<p className="negative">{error}</p>:<div className="pdfBox" ref={box}>
        {busy&&<p className="muted">正在渲染第 {page} 页…</p>}
        <canvas ref={canvas} aria-label={'论文第 '+page+' 页'} style={{width:zoom*100+'%',opacity:busy?0:1}}/>
      </div>}
    </div>
  </Modal>
}
