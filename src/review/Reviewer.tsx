import {personalNotes} from './notes'
import {receive,isTransfer} from '../core/exchange'
import {useState,useRef,useMemo,useEffect} from 'react'
import {Download,Upload,FileText,Printer,ArrowRight,BookMarked,RotateCw,PanelLeftOpen} from 'lucide-react'
import {native,desktop,download,readFile,uid,message,safeName,removeGroup} from '../host'
import {Header,Modal,usePersist,useSend,useShortcut,useNotice,WorkLinks} from '../ui'
import {library,type Paper,type Hit} from './engine'
import {bibliography} from './bibliography'
import {type Topic,examples} from './topics'
import {analyze,copyReport,snapshot,modelInput,labelQuestion,freshReview,exportCase,reviewBackup,type ReviewDesk,type DraftReview} from './report'
import {Reader,PaperDetail,AddPaper,Collection,Margin,loadFiles,hash,attach,type EvidenceTools} from './Evidence'
import {Sidebar,Manuscript,Defense,Directions} from './Manuscript'
import {receipt,type TestRequest,type TestReceipt} from '../core/transfer'
import {inspect} from '../core/metrics'
import {request} from '../core/spec'
import './reviewer.css'

function init():ReviewDesk{return {draft:freshReview(0),list:[],extra:[],stars:[],cpu:false}}
function changed(d:DraftReview){
  const index=Number(d.origin.replace('example-',''))
  return !!(d.memo||d.tests.length||d.critique||d.turns.length||d.answer||d.plus.length||d.minus.length||d.pinned.length||d.checks.length||d.text&&(!d.origin.startsWith('example-')||examples[index]?.text!==d.text||d.title!==examples[index]?.title))
}
function PrintDoc({text}:{text:string}){
  const blocks:string[][]=[]
  text.split('\n').forEach(line=>{
    if(!line.trim())return
    if(!blocks.length||/^#{1,3} /.test(line))blocks.push([])
    blocks[blocks.length-1].push(line)
  })
  const render=(line:string,i:number)=>{
    if(line.startsWith('# '))return <h1 key={i}>{line.slice(2)}</h1>
    if(line.startsWith('## '))return <h2 key={i}>{line.slice(3)}</h2>
    if(line.startsWith('### '))return <h3 key={i}>{line.slice(4)}</h3>
    const work=line.match(/^- \[([ x])\] \*\*(.+?)\*\*  (.+)$/)
    if(work)return <p className="printTask" key={i}><span>{work[1]==='x'?'☑':'☐'}</span><b>{work[2]}　</b>{work[3]}</p>
    const kind=/^台账或导入文件 SHA-256|^同族版本| · [^ ]+\.json$|^https:\/\//.test(line)?'printMeta':''
    return <p className={kind} key={i}>{line.replace(/^- /,'• ').replaceAll('**','')}</p>
  }
  return <div className="printSheet">{blocks.map((b,i)=>{
    const isRef=/^### \[\d+\]/.test(b[0])
    const joinNext=b[0]==='## 证据索引'||(b.length===1&&b[0].startsWith('## '))
    return <div key={i} className={isRef?'printRef':joinNext?'printSubtitle':''}>{b.map(render)}</div>
  })}</div>
}
type Box=undefined|'notes'|'settings'|'save'|'export'|'text'|'remove'|'add'|'deleteDoc'|'deletePaper'|'resetAnswer'|'archive'
export default function Reviewer({initial}:{initial?:Record<string,unknown>}){
  const [v,set]=useState<ReviewDesk>(()=>initial?initial as unknown as ReviewDesk:init())
  const [tab,go]=useState(0),[section,swap]=useState(0)
  const [nav,drawer]=useState(false),[margin,side]=useState(false)
  const [name,type]=useState('')
  const [modal,open]=useState<Box>()
  const [info,detail]=useState<{p:Paper;h?:Hit}>()
  const [pdf,showPdf]=useState<{p:Paper;page:number}>()
  const [status,files]=useState<Record<string,string>>({})
  const [progress,busy]=useState('')
  const [model,enable]=useState(false)
  const [modelMode,asking]=useState(false)
  const fileToken=useRef(0)
  const [notes,stageNotes]=useState<Paper[]>([])
  const [pending,add]=useState<{bytes:Uint8Array;init:Paper}>()
  const [paperSelection,selectPaper]=useState<Paper>()
  const [toDelete,target]=useState<DraftReview>()
  const [incoming,setReceipt]=useState<TestReceipt>()
  const dismiss=()=>setReceipt(undefined)
  const [alert,problem]=useState('')
  const [config,setCfg]=useState('')
  const stop=useRef(false)
  const tell=useNotice(),send=useSend()
  const {draft:d,extra,list,stars}=v
  const report=useMemo(()=>analyze(d,extra),[d.submitted,d.minus,d.plus,d.pinned,extra])
  const paperList=useMemo(()=>[...extra,...library],[extra])
  const resetPosition=useRef(0)
  usePersist('state',v)
  function update(part:Partial<ReviewDesk>){set(old=>({...old,...part}))}
  function patch(part:Partial<DraftReview>){set(old=>({...old,draft:{...old.draft,...part,updated:Date.now()}}))}
  const warn=(e:unknown)=>{problem(message(e));if(!modal)tell(message(e),true)}
  const close=()=>{open(undefined);problem('')}
  function route(n:number,view=0){
    go(n);drawer(false);side(false);swap(view);close()
    cancelAnimationFrame(resetPosition.current)
    resetPosition.current=requestAnimationFrame(()=>document.querySelector('.sheet,.research')?.scrollTo(0,0))
  }
  function preserve(){
    if(!changed(d))return list
    const last=list[0]
    if(last&&JSON.stringify({...last,id:0,updated:0,origin:0,savedReport:''})===JSON.stringify({...d,id:0,updated:0,origin:0,savedReport:''}))return list
    return [snapshot(d,report,status),...list]
  }
  function replace(draft:DraftReview,view=0){
    update({draft,list:preserve()});route(0,view)
  }
  function refresh(){
    const token=++fileToken.current
    loadFiles(extra).then(s=>{if(token===fileToken.current)files(s)}).catch(e=>tell('关联失败，仍可查阅笔记。'+message(e),true))
  }
  useEffect(()=>{refresh()},[extra])
  useEffect(()=>{if(desktop)native('model').then(res=>enable(res==='yes')).catch(()=>enable(false))},[])
  useEffect(()=>{
    if(!nav&&!margin)return
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){drawer(false);side(false)}}
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[nav,margin])
  function save(){
    type(d.title);open('save')
  }
  function submit(){
    if(!d.text.trim()||progress)return
    const diff=d.text!==d.submitted
    const title=d.title==='新的预审'||(diff&&examples.some(e=>e.title===d.title))?d.text.trim().split(/[。！？,，；\n]/)[0].slice(0,32)||'新的预审':d.title
    const newDraft={...d,title,submitted:d.text,updated:Date.now()}
    if(diff){
      Object.assign(newDraft,{checks:[],turns:[],critique:'',answer:'',minus:d.minus,plus:d.plus})
      const saved=d.submitted&&changed(d)?[snapshot({...d,text:d.submitted},report,status),...list]:list
      update({draft:newDraft,list:saved})
    }else update({draft:newDraft})
    route(0);tell('预审完成 · 已在本地检索 '+paperList.length+' 篇')
  }
  useShortcut(save,tab===0?submit:undefined)
  function toggleMechanism(topic:Topic){
    const had=report.matches.some(m=>m.topic.key===topic.key)
    const minus=d.minus.filter(k=>k!==topic.key),plus=d.plus.filter(k=>k!==topic.key)
    if(had)minus.push(topic.key);else plus.push(topic.key)
    if(d.turns.length||d.answer||d.critique)update({list:preserve()})
    patch({minus,plus,turns:[],answer:'',critique:'',checks:d.checks.filter(c=>!c.startsWith(topic.key+'-'))})
  }
  async function ask(mode:'critique'|'defense'){
    stop.current=false
    busy('正在用本机模型阅读原稿与证据摘述…');asking(true)
    try {
      const input=modelInput(d,report,mode)
      const text=labelQuestion(await native('ask',{...input,cpu:v.cpu?'1':'0'}),input.context)
      if(stop.current)return
      request(text.trim(),'模型没有返回有效追问，请稍后重试')
      if(mode==='critique')patch({critique:text.trim()})
      else patch({turns:d.turns.map((a,i)=>i===d.turns.length-1?{...a,extra:text.trim()}:a)})
      tell('本机追问已加入当前评审')
    }catch(e){if(!stop.current)tell(message(e),true)}
    finally{busy('');asking(false)}
  }
  function link(topic:Topic,i?:number){
    const test=i!==undefined?d.tests[i]:undefined
    const payload:TestRequest={origin:d.id,goal:test?.experiment.s.goal??topic.goal,title:test?.title??d.title,claim:d.submitted.slice(0,600),plan:topic.sweep+topic.metric,experiment:test?.experiment,condition:test?.condition,readings:test?.readings}
    send(payload)
  }
  async function importDoc(file:File){
    const text=(await file.text()).replace(/^\uFEFF/,'')
    if(file.name.toLowerCase().endsWith('.json')){
      const data=JSON.parse(text)
      if(isTransfer(data)||data?.schema==='dcim.twins/1'){
        const attachment=receive(data,'review')
        close();setReceipt(attachment);return
      }
      const incoming=reviewBackup(text)
      const joined=[...new Map([...incoming.extra,...extra].map(p=>[p.id,p])).values()]
      update({draft:incoming.docs[0],list:[...incoming.docs,...preserve()],extra:joined,stars:[...new Set([...stars,...incoming.stars])]})
      route(0);tell('已合并 '+incoming.docs.length+' 份记录')
    }else{
      request(text.trim().length>0&&text.length<=8000,'请导入不超过 8000 字符的研究方案')
      replace({...freshReview(),title:file.name.replace(/\.(md|txt)$/i,'').slice(0,72),text})
    }
  }
  function importNotes(){
    readFile('.json',async file=>{
      const rows=personalNotes(await file.text(),extra)
      if(!rows.length){setCfg('没有可新增的笔记，已导入的条目会保留当前内容。');return}
      stageNotes(rows);open('notes')
    },warn,16*1024*1024)
  }
  async function importPDF(file:File){
    selectPaper(undefined)
    busy('正在核对 PDF…')
    try{
      const bytes=new Uint8Array(await file.arrayBuffer())
      const sha=await hash(bytes)
      const known=paperList.find(p=>p.sha===sha)
      if(known){await attach(known,bytes);refresh();detail({p:known});tell('已关联已有记录');return}
      const {readArticle}=await import('./pdf')
      const init=await readArticle(bytes,file.name,sha,(i,n)=>busy('正在提取本机 PDF 文本 · '+i+' / '+n+' 页'))
      add({bytes,init});open('add')
    }finally{busy('')}
  }
  const tools:EvidenceTools={hide:()=>{drawer(false);side(false)},status,papers:paperList,stars,pins:d.pinned,
    star:p=>update({stars:stars.includes(p.id)?stars.filter(id=>id!==p.id):[...stars,p.id]}),
    pin:p=>{
      patch({pinned:d.pinned.includes(p.id)?d.pinned.filter(id=>id!==p.id):[...d.pinned,p.id]})
      detail(undefined);route(0,1)
    },
    details:(p,h)=>detail({p,h}),pdf:(p,page)=>showPdf({p,page}),library:()=>route(3),
    file:()=>readFile('.pdf',importPDF,warn,49*1024*1024),note:()=>{add(undefined);selectPaper(undefined);open('add')},
    edit:p=>{selectPaper(p);add(undefined);detail(undefined);open('add')},
    discard:p=>{selectPaper(p);detail(undefined);open('deletePaper')}
  }
  async function addPaper(p:Paper){
    if(pending)await attach(p,pending.bytes)
    update({extra:paperSelection?extra.map(e=>e.id===p.id?p:e):[p,...extra]});add(undefined);close();tell((paperSelection?'已更新 ':'已添加 ')+p.title.slice(0,38));selectPaper(undefined)
  }
  async function discardPaper(p:Paper){
    try{
      await removeGroup(['pdf:'+p.id,'attached:'+p.id])
      if(p.id.startsWith('U-')){
        const clean=(doc:DraftReview)=>({...doc,pinned:doc.pinned.filter(id=>id!==p.id)})
        update({extra:extra.filter(e=>e.id!==p.id),stars:stars.filter(id=>id!==p.id),draft:clean(d),list:list.map(clean)})
      }else refresh()
      selectPaper(undefined);close();tell('已移除应用内的副本，原文件保留')
    }catch(e){problem(message(e))}
  }
  function output(suffix:string,text:string){
    close()
    download(safeName(d.title)+'-'+suffix,text).then(ok=>{if(ok)tell('已导出 '+suffix)}).catch(warn)
  }
  const preview=useMemo(()=>copyReport(d,report,status),[d,report,status])
  const common={d,report,patch,tools,able:model,ask,warn}
  const sidebar=()=>drawer(true)
  const chooseTopic=(topic:Topic,peer?:Topic,idea?:string)=>replace({...freshReview(),
    title:peer?topic.name+' × '+peer.name:topic.name+' · 待验证',
    text:idea??'针对'+topic.name+'，我想验证以下问题。'+topic.ask+'\n\n初步对照  '+topic.baseline+'\n\n需要观察  '+topic.metric,
    plus:peer?[topic.key,peer.key]:[topic.key]})
  function acceptTest(){
    if(!incoming)return
    if(d.tests.length>=200){tell('请先归档或移除部分实验，单篇稿件最多容纳 200 个实验。',true);return}
    const rec=receipt(inspect(incoming.experiment),incoming.title,incoming.origin,incoming.readings,incoming.condition)
    const tests=d.tests.filter(t=>t.summary!==rec.summary)
    if(!d.submitted&&!d.text.trim())patch({tests:[...tests,rec],title:incoming.title,text:rec.summary})
    else patch({tests:[...tests,rec]})
    dismiss();route(0,2);tell('实验已附在验证计划下方')
  }
  return <><div className="reviewApp">
    <Header tabs={[[ '创新预审'],['模拟答辩'],['选题线索'],['文献库']]} tab={tab} go={route} save={save} settings={()=>{setCfg('');open('settings')}} onExport={()=>open('export')}/>
    <div className={'reviewWork'+(tab>1?' wide':'')}>
      {(nav||margin)&&<button aria-hidden="true" tabIndex={-1} className="veil" onClick={()=>{drawer(false);side(false)}}/>}
      <Sidebar d={d} list={list} t={tools} create={i=>replace(freshReview(i))} restore={v=>replace({...v,id:uid()})} remove={s=>{target(s);open('deleteDoc')}} show={nav}/>
      {tab===0?<Manuscript {...common} submit={submit} tab={section} swap={swap} link={link} change={toggleMechanism} sidebar={sidebar} openMargin={()=>side(true)} focus={()=>open('text')} turn={()=>route(1)} load={importDoc}/>:
        tab===1?<Defense {...common} back={()=>route(0)} reset={()=>open('resetAnswer')}/>:tab===2?<Directions t={tools} start={chooseTopic}/>:<Collection t={tools}/>}
      {tab<2&&<div className={'marginWrap'+(margin?' drawer':'')}><Margin tools={tools} hits={d.submitted?report.hits:[]}/></div>}
    </div>
    {info&&<PaperDetail key={info.p.id} t={tools} p={info.p} h={info.h} close={()=>detail(undefined)}/>}
    {pdf&&<Reader paper={pdf.p} go={pdf.page} status={status[pdf.p.id]} close={()=>showPdf(undefined)}/>}
    {modal==='add'&&<AddPaper editing={!!paperSelection} init={paperSelection??pending?.init} all={paperList} save={addPaper} close={()=>{add(undefined);close()}}/>}
    {modal==='deletePaper'&&paperSelection&&<Modal title="移除应用内的文献资料？" close={close} footer={<><button onClick={close}>取消</button><button className="danger" onClick={()=>discardPaper(paperSelection)}>确认移除</button></>}>
      <div className="stack"><h3>{paperSelection.title}</h3><p>原始文件不会被修改。{paperSelection.id.startsWith('U-')?'自录笔记、提取文本和导入的副本将从本机库移除。会同时解除稿件中的指定对照。':'保留原有书目信息。'}</p><small>此前保存或导出的评审可能仍包含引用摘述。</small>{alert&&<p className="negative">{alert}</p>}</div>
    </Modal>}
    {modal==='save'&&<Modal title="保存预审" close={close} footer={<><button onClick={close}>取消</button>
      <button className="primary" disabled={!name.trim()} onClick={()=>{const draft={...d,title:name.trim(),updated:Date.now()};const saved=snapshot(draft,report,status);update({draft:{...draft,savedReport:saved.savedReport},list:[saved,...list]});close();tell('预审已保存') }}>保存记录</button></>}>
      <div className="stack"><label className="field">预审标题<input autoFocus maxLength={72} value={name} onChange={e=>type(e.target.value)}/></label>
        <small>作为独立版本保留。包含 {d.turns.length} 轮答辩、{d.tests.length} 个实验以及当前备忘。</small></div>
    </Modal>}
    {modal==='deleteDoc'&&toDelete&&<Modal title="删除这版预审？" close={close} footer={<><button onClick={close}>取消</button><button className="danger" onClick={()=>{update({list:list.filter(x=>x.id!==toDelete.id)});close();target(undefined)}}>确认删除</button></>}>
      <p>仅删除“{toDelete.title}”的这条历史记录，当前稿件不会改变。</p>
    </Modal>}
    {modal==='resetAnswer'&&<Modal title="从第一问重新开始？" close={close} footer={<><button onClick={close}>取消</button><button className="primary" onClick={()=>{update({list:preserve()});patch({answer:'',turns:[]});close()}}>保留旧版并重开</button></>}><p>这一轮的答复会保留为独立预审记录。</p></Modal>}
    {modal==='notes'&&<Modal title="导入个人阅读笔记" close={()=>{stageNotes([]);open('settings')}} footer={<>
      <button onClick={()=>{stageNotes([]);open('settings')}}>取消</button>
      <button className="primary" onClick={()=>{
        update({extra:[...notes,...extra]});stageNotes([]);route(3);tell('已新增 '+notes.length+' 条本机笔记')
      }}>确认导入</button></>}>
      <div className="stack"><p>即将新增 {notes.length} 条笔记。已有条目和公开书目保持原样。</p>
        <p className="hint">笔记会保存在本机，工作区备份和命中的评审导出可能包含笔记内容。请确认你有权使用这些材料。不会查找或打开任何原文。</p>
        {notes.slice(0,4).map(p=><small key={p.id}>{p.title}</small>)}</div>
    </Modal>}
    {modal==='settings'&&<Modal title="设置与数据" close={close} width={710}>
      <div className="stack"><WorkLinks/><hr/>
        <h3>本机推理</h3>
        <p>{model?'已找到本机 Qwen3-4B-Instruct 组件。只有点击模型追问时才启动，完成后释放资源。':'当前使用离线机制词、条件规则和笔记检索。桌面版放置本机模型包后可用深入追问。'}</p>
        {model&&<label className="check"><input type="checkbox" checked={v.cpu} onChange={e=>update({cpu:e.target.checked})}/>仅使用 CPU，避免占用显存</label>}
        <h3>本机文献</h3>
        <p>{library.length} 条公开书目，{extra.length} 条自录，{Object.keys(status).length} 份本地 PDF。内置书目只用于查找候选对照，不含论文正文和私人笔记。检索与推理仅在本机进行，只有主动访问出版页时打开外部链接。</p>
        <div className="inline">
          <button onClick={importNotes}><Upload/>导入阅读笔记</button>
          <button onClick={()=>{refresh();setCfg('已重新核对文件状态。')}}><RotateCw/>重新核对</button><button onClick={()=>{close();tools.file()}}>导入 PDF</button></div>
        {(config||alert)&&<p className={alert?'negative':'muted'}>{alert||config}</p>}
        <h3>工作区备份</h3>
        <p>包括稿件、答复、收藏、实验和自录笔记。导入的 PDF 只备份提取文本，原文件请单独保管。备份可能含研究内容和文献全文，仅供本人使用。</p>
        <div className="inline"><button onClick={()=>output('工作区.json',JSON.stringify({schema:'dcim.reviewer.workspace/1',data:v}))}><Download/>备份全部</button>
        <button onClick={()=>readFile('.json',importDoc,warn,128*1024*1024)}><Upload/>合并备份</button></div>
      </div>
    </Modal>}
    {modal==='export'&&<Modal title="导出评审" close={close}>
      <div className="stack reportExports">
        <h3>{d.title}</h3>
        <p className="muted">{d.submitted?report.hits.length:0} 条相关证据 · {d.turns.length} 轮答辩 · {d.tests.length} 个实验</p>
        {d.text!==d.submitted&&<p className="hint">当前有尚未预审的改动。已出具的意见对应上次预审稿。</p>}
        <button className="primary" onClick={()=>output('评审.md',preview)}><Download/>导出 Markdown</button>
        <button onClick={()=>{close();if(desktop)native('print',{name:safeName(d.title)+'-评审.pdf'}).then(ok=>{if(ok)tell('评审 PDF 已保存')}).catch(warn);else window.print()}}><Printer/>{desktop?'保存 PDF':'打印或另存为 PDF'}</button>
        <button onClick={()=>output('预审.json',exportCase(d,report,extra,status))}>可恢复预审 · JSON</button>
          {d.submitted&&report.hits.length>0&&<>
            <button onClick={()=>output('文献索引.bib',bibliography(report.hits.map(h=>h.paper)))}><BookMarked/>证据文献 · BibTeX</button>
            <small>按证据顺序导出元数据。作者、页码等缺失字段留空，投稿前请与出版记录核对。</small>
          </>}
        <button onClick={()=>open('text')}><FileText/>查看完整评审</button>
        {d.savedReport&&<button onClick={()=>open('archive')}><BookMarked/>查看存档时的评审</button>}
        <small>JSON 可在“导入”中重新打开，含命中的自录文献文本及实验数据。Markdown 和 PDF 仅列相关摘述。</small>
      </div>
    </Modal>}
    {modal==='archive'&&d.savedReport&&<Modal title="保存时的评审" close={close} width={860} footer={<><button onClick={()=>open('text')}>查看当前评审</button><button className="primary" onClick={()=>output('存档评审.md',d.savedReport!)}><Download/>导出存档</button></>}>
      <div className="preview"><p className="hint">下文是当时保存或导入的静态文本。当前稿件与文献库可能已变化。</p><PrintDoc text={d.savedReport}/></div>
    </Modal>}
    {modal==='text'&&<Modal title="完整评审" close={close} width={860} footer={<button className="primary" onClick={()=>open('export')}>导出评审 <ArrowRight/></button>}>
      <div className="preview"><PrintDoc text={preview}/></div>
    </Modal>}
    {incoming&&!progress&&<Modal title="收到双生实验" close={dismiss} width={720} footer={<><button onClick={dismiss}>忽略</button><button className="primary" onClick={acceptTest}>附到当前稿件</button></>}>
      <div className="stack"><h3>{incoming.title}</h3><p className="wrap">{incoming.summary}</p>
        <p className="hint">当前稿件 “{d.title}”。{incoming.origin!==d.id?'请确认这组数据与当前主张相符。':'本实验由当前稿件发起。'}</p></div>
    </Modal>}
    {progress&&<Modal title={modelMode?'深入追问':'处理文献'} close={()=>{if(modelMode){stop.current=true;native('cancel').catch(warn)}}}
      footer={modelMode?<button onClick={()=>{stop.current=true;native('cancel').catch(warn)}}>停止生成</button>:undefined}>
      <div className="stack"><p>{progress}</p>{modelMode&&<p className="muted">加载和推理可能需要一些时间。请核实模型提出的条件，模型文字不会自动写入文献库。</p>}</div>
    </Modal>}
  </div><div className="printOnly"><PrintDoc text={preview}/></div></>
}
