import {useEffect,useRef,useState,useMemo} from 'react'
import {ArrowRight,ArrowUpRight,ChevronRight,Clock3,BookOpen,Search,Paperclip,FileText,Plus,MessageSquarePlus,FlaskConical,Trash2,History,ArrowLeft,ChevronDown} from 'lucide-react'
import {Icon,EditableTitle,Tabs,Select} from '../ui'
import {readFile,message} from '../host'
import {examples,topics,type Topic} from './topics'
import {candidatesFor,questions,respond,edition,type Report} from './engine'
import {challenge,plans,type DraftReview} from './report'
import type {EvidenceTools} from './Evidence'
import {crossings} from './intersections'
import {objectives} from '../core/spec'
export function Sidebar({d,list,t,create,restore,remove,show}:{d:DraftReview;list:DraftReview[];t:EvidenceTools;create:(i?:number)=>void;restore:(v:DraftReview)=>void;remove:(v:DraftReview)=>void;show:boolean}){
  const [visible,toggle]=useState(false)
  const [txt,type]=useState('')
  const rows=list.filter(x=>(x.title+x.text).toLowerCase().includes(txt.toLowerCase()))
  return <aside className={'reviewSide'+(show?' drawer':'')}>
    <button className="sideClose" aria-label="收起侧栏" onClick={t.hide}><ArrowLeft/>返回预审</button>
    <button className="newCase" onClick={()=>create()}><Plus/>新建预审</button>
    <div className="lineBetween recentHead"><h3><Clock3/> 最近的预审</h3><Icon label="查找预审" onClick={()=>{toggle(!visible);type('')}}><Search/></Icon></div>
    {visible&&<input aria-label="查找历史" autoFocus type="search" value={txt} onChange={e=>type(e.target.value)} placeholder="标题或内容"/>}
    <div className="recent">
      {rows.map(item=><div className="pastRow" key={item.id}>
        <button title={item.title} onClick={()=>restore(item)}><span className="ellipsis">{item.title}</span><small>{new Date(item.updated).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})}</small></button>
        <Icon label="删除预审" onClick={()=>remove(item)}><Trash2/></Icon>
      </div>)}
      {rows.length===0&&<div className="empty">{txt?'没有相关预审':'暂无保存记录'}</div>}
    </div>
    <h3>示例课题</h3>
    <div className="exampleList">
      {examples.map((e,i)=><button key={i} className={d.origin==='example-'+i&&d.submitted===e.text?'active':''} onClick={()=>create(i)}><FileText/>{e.title}</button>)}
    </div>
    <button className="sideLibrary" onClick={t.library}><BookOpen/> 本地文献&nbsp; {t.papers.length} 篇 <ChevronRight/></button>
  </aside>
}

type Common={d:DraftReview;report:Report;patch:(v:Partial<DraftReview>)=>void;tools:EvidenceTools;ask:(mode:'defense'|'critique')=>void;able:boolean}
export function Manuscript({d,report:r,patch,tools:t,ask,able,submit,tab,swap,link,change,sidebar,openMargin,focus,turn,warn,load}:{submit:()=>void;tab:number;swap:(n:number)=>void;link:(topic:Topic,i?:number)=>void;change:(topic:Topic)=>void;sidebar:()=>void;openMargin:()=>void;focus:()=>void;turn:()=>void;warn:(e:unknown)=>void;load:(file:File)=>Promise<void>} & Common){
  const stale=d.text!==d.submitted
  const jump=useRef<HTMLElement>(null)
  const showing=useRef(false)
  useEffect(()=>{
    if(d.critique&&showing.current){jump.current?.scrollIntoView({block:'center'});showing.current=false}
  },[d.critique])
  const probe=()=>{showing.current=true;ask('critique')}
  return <main className="sheet">
    <div className="smallReviewNav"><button onClick={sidebar}><History/>预审记录</button><button onClick={openMargin}><Paperclip/>相关证据 {r.hits.length||''}</button></div>
    <EditableTitle title={d.title} change={title=>patch({title})}/>
    <div className="ideaBox">
      <textarea aria-label="研究方案" placeholder="写下你想改变的电路、触发条件，以及预计得到的收益…" maxLength={8000} value={d.text} onChange={e=>patch({text:e.target.value})}/>
      <span>{d.text.length} / 8000</span>
    </div>
    <div className="lineBetween primaryRow">
      <button onClick={()=>readFile('.txt,.md,.json',load,warn)} title="导入文本、Markdown、预审 JSON 或双生实验附件"><Paperclip/>导入</button>
      {able&&d.submitted&&!stale&&<button className="localAsk" onClick={()=>{swap(0);if(d.critique)window.requestAnimationFrame(()=>jump.current?.scrollIntoView({block:'center'}));else probe()}} title="在本机生成三条针对原稿的问题"><MessageSquarePlus/>{d.critique?'查看追问':'本机追问'}</button>}
      <button className="primary" title="Ctrl + Enter" onClick={submit} disabled={!d.text.trim()}>开始预审 <ArrowRight/></button>
    </div>
    <Tabs items={['评审意见','机制拆解','验证计划']} value={tab} change={swap}/>
    {stale&&<p className="hint">稿件已修改。{d.submitted?'下方是上一次预审的结果。':''}点击“开始预审”更新，并保留上一版记录。</p>}
    {!d.submitted?<div className="startPaper"><h2>先把创新点写具体</h2><p>哪个信号触发了变化？原有实现要做几次访问？你的方案多用了哪些端口或状态？先写一两句就可以开始。</p><button onClick={()=>patch({text:'当……时，原设计需要……。我用……替代……，希望在相同……下减少……。'})}>插入写作提纲</button></div>:<>
      {tab===0&&<>
        <div className="decision"><div className="lineBetween"><h2>{r.headline}</h2><Icon label="展开完整评审" onClick={focus}><ArrowUpRight/></Icon></div>
          {r.matches.length?<p>{r.matches[0].explicit?'已选择':'识别到'} <mark>{r.primary.name}</mark>
            {r.matches[0].sources.length>0&&<button className="sup" title="查看首条候选" onClick={()=>t.details(r.hits[0].paper,r.hits[0])}>[1]</button>}。
            {r.matches[0].sources[0]?.note||'当前书目没有找到相应题名，请补充论文或笔记。'} 请说明设计在触发条件、时序或硬件成本上的可验证差异。</p>:<p>{challenge(r)}</p>}
          {r.hits.length>0&&r.hits[0].paper.related.length>0&&<small>本条来自 {edition(r.hits[0].paper)}，另有同族版本。请按原版核对条件。</small>}
          {r.conditions.length>0&&<small>原稿参数 · {r.conditions.join(' / ')}（待核实）</small>}
        </div>
        <div className="findings">
          {r.findings.map((item,i)=><article key={i}>
            <div className="sequence">{String(i+1).padStart(2,'0')}</div>
            <div><h3>{item.title}</h3><p>{item.body}</p></div>
          </article>)}
        </div>
        <section ref={jump} className="smart">
          <div className="lineBetween"><h3>深入追问</h3><button disabled={!able||stale} onClick={probe}><MessageSquarePlus/>{d.critique?'重新追问':'请模型追问'}</button></div>
          {d.critique&&<p className="wrap">{d.critique}</p>}
          <small>{able?'Qwen3 · 本机推理。模型补充的问题需要自行核实，不作为文献证据。':'使用含本地模型组件的桌面版可追加针对原稿的追问。'}</small>
        </section>
        <div className="inline"><button onClick={()=>swap(2)}>制定验证计划<ChevronRight/></button><button onClick={turn}>进入模拟答辩<ArrowRight/></button></div>
      </>}
      {tab===1&&<div className="subsheet">
        <h2>从原稿拆出可检验的主张</h2>
        <p className="muted">高亮部分取自提交的原稿。未找到明确表述的项目给出补写问题。</p>
        <dl className="clauses">{r.clauses.map(c=><div key={c.label}><dt>{c.label}</dt><dd>{c.value?<mark>{c.value}</mark>:<span>{c.prompt}</span>}</dd></div>)}</dl>
        <h2>机制与证据</h2>
        <p>按触发条件和数据操作检索。可去掉误匹配或添加漏识别的机制。修改选择后将保留旧版答辩记录。</p>
        {r.matches.map(({topic,phrase,sources})=><section className="reason" key={topic.key}>
          <div className="lineBetween"><h3>{topic.name}</h3><button onClick={()=>change(topic)}>移除</button></div>
          <p><mark>{phrase}</mark></p>
          {sources.map(h=><div key={h.paper.id+h.locator}>
            <button className="hitLine" onClick={()=>t.details(h.paper,h)}>[{r.hits.findIndex(v=>v.paper.id===h.paper.id)+1}] {edition(h.paper)} · {h.locator}<ArrowUpRight/></button>
            <p>{h.note}</p>
          </div>)}
          <p>{topic.why}</p>
        </section>)}
        <select className="addTopic" aria-label="补充机制" value="" onChange={e=>{const next=topics.find(k=>k.key===e.target.value);if(next)change(next)}}>
          <option value="">＋ 补充对照机制</option>
          {topics.filter(p=>!r.matches.some(v=>v.topic.key===p.key)).map(p=><option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
        <h3>作者指定的对照</h3>
        {d.pinned.map(id=>{const paper=t.papers.find(p=>p.id===id);return paper?<div key={id} className="reason"><p>{paper.title}</p><button onClick={()=>t.pin(paper)}>移出对照</button></div>:null})}
        <button onClick={t.library}>从文献库选择</button>
        <p className="muted">本地检索将机制词与定向笔记匹配，再按词项在库中的稀有度补充文字线索。文字检索按同族去重。对照到不同图页时分别保留出处，另版可以从详情展开。匹配无法判定首创性。</p>
      </div>}
      {tab===2&&<section className="subsheet">
        <h2>最小验证计划</h2>
        <p>勾选已完成的工作，把真实测量条件写进备忘。任务 JSON 含标题、原稿前 600 字符及验证计划。可在双生的「实验记录」导入，完成后在本页顶部导入实验附件。</p>
        {plans(r).map(({topic,steps})=><div className="reason" key={topic.key}>
          <h3>{topic.name}</h3>
          {steps.map(([name,desc],i)=>{
            const id=topic.key+'-'+i,yes=d.checks.includes(id)
            return <label key={i} className="check step"><input type="checkbox" checked={yes} onChange={()=>patch({checks:yes?d.checks.filter(s=>s!==id):[...d.checks,id]})}/><span><b>{name}</b><br/>{desc}</span></label>
          })}
          <button className="primary" disabled={stale} onClick={()=>link(topic)}><FlaskConical/>导出双生任务<ArrowRight/></button>
          <small>对应激励 · {objectives[topic.goal][0]}</small>
        </div>)}
      </section>}
    </>}
    {!!d.tests.length&&<section className="subsheet">
      <h3>双生实验 · {d.tests.length}</h3>
      {d.tests.map((test,i)=><article className="reason" key={i}><strong>{test.title}</strong><p className="wrap">{test.summary}</p>{test.question&&<p className="hint">{test.question}</p>}
        <div className="inline"><button onClick={()=>link(r.primary,i)}>导出复算任务</button>
        <button onClick={()=>patch({tests:d.tests.filter((_,j)=>i!==j)})}>移除附件</button></div></article>)}
    </section>}
    <label className="field memo">作者备忘<textarea maxLength={15000} value={d.memo} onChange={e=>patch({memo:e.target.value})} placeholder="记录关键判断、实验条件或待补的图表。"/></label>
  </main>
}
export function Defense({d,report:r,patch,tools,ask,able,warn,back,reset}:Common&{warn:(e:unknown)=>void;back:()=>void;reset:()=>void}){
  const qs=questions(r)
  const i=d.turns.length,q=qs[i]
  const [history,show]=useState(false)
  const valid=d.submitted&&d.submitted===d.text
  const last=d.turns[i-1]
  function submit(){
    if(!q||!d.answer.trim())return
    patch({answer:'',turns:[...d.turns,respond(r,i,d.answer)]})
    show(false)
  }
  return <main className="sheet defense">
    <h1>模拟答辩</h1><div className="lineBetween"><h3>{d.title}</h3><span>{i} / {qs.length} 轮</span></div>
    <div className="progress">{qs.map((v,j)=><i key={j} className={j<i?'done':''}/>)}</div>
    {!valid?<><p>请先对当前稿件执行预审，以便按原稿生成问题。</p><button onClick={back}>返回预审</button></>:<>
      {last&&<div className="reason">
        <small>上一轮 · 证据核对</small><p>{last.feedback}</p>
        {last.extra&&<p className="hint wrap">{last.extra}</p>}
        {able&&<button onClick={()=>ask('defense')}><MessageSquarePlus/>让模型追问这条答复</button>}
      </div>}
      {q?<div className="question stack">
        <div className="sequence">Q{String(i+1).padStart(2,'0')}</div>
        <h2>{q.ask}</h2>
        <details><summary>查看答题提示</summary><p>{q.help}</p></details>
        <textarea aria-label="答辩内容" rows={6} maxLength={3600} placeholder="输入回答，尽量给出可验证的限制或证据。" value={d.answer} onChange={e=>patch({answer:e.target.value})}/>
        <div className="lineBetween"><small>提示只检查回答线索，不判定技术真伪。</small><button className="primary" disabled={!d.answer.trim()} onClick={submit}>提交回答<ArrowRight/></button></div>
      </div>:<div className="stack"><h2>本轮答辩完成</h2><p>五轮问题和答复已加入当前预审。请检查仍未给出数据和原始记录的部分，再导出评审。</p></div>}
      {i>0&&<><div className="lineBetween"><button onClick={()=>show(!history)}>答辩记录 <ChevronDown/></button><button onClick={reset}>存档并重新答辩</button></div>
      {(history||!q)&&d.turns.map((v,k)=><div key={k} className="reason"><h3>{k+1}. {v.ask}</h3><p className="wrap">{v.reply}</p><p className="muted">{v.feedback}</p>{v.extra&&<p>{v.extra}</p>}</div>)}</>}
    </>}
  </main>
}
export function Directions({t,start}:{t:EvidenceTools;start:(topic:Topic,peer?:Topic,idea?:string)=>void}){
  const [key,pick]=useState('zero')
  const target=topics.find(p=>p.key===key)!
  const ideas=useMemo(()=>crossings(target,t.papers),[target,t.papers])
  const hit=useMemo(()=>candidatesFor(target,t.papers)[0],[target,t.papers])
  const [q,find]=useState('')
  return <main className="research directions">
    <div className="lineBetween"><h1>选题线索</h1><div className="searchBox"><Search/><input value={q} onChange={e=>find(e.target.value)} type="search" placeholder="按机制检索" aria-label="检索选题"/></div></div>
    <p className="muted">从题名、导入的笔记和实验限制出发。以下问题用于形成可证伪的假设，未做全球查新。</p>
    <div className="topicLayout">
      <div className="topicIndex">{topics.filter(p=>!q||p.name.includes(q)||p.detect.test(q)).map(p=><button key={p.key} className={p===target?'on':''} onClick={()=>pick(p.key)}>{p.name}<ChevronRight/></button>)}
        {q&&!topics.some(p=>p.name.includes(q)||p.detect.test(q))&&<p className="muted">未找到机制。<button onClick={()=>find('')}>清除</button></p>}
      </div>
      <article className="stack"><h2>{target.ask}</h2><p>{target.why}</p>
        {hit?<><button className="hitLine" onClick={()=>t.details(hit.paper,hit)}>{edition(hit.paper)} · {hit.locator} <ArrowUpRight/></button>
        <p className="hint">{hit.note}</p></>:<p className="hint">当前书目未匹配到对照，建议补充原文或手动指定对照。</p>}
        <h3>可以先做的对照实验</h3><p>{target.baseline}{target.sweep}</p>
        <h3>如何识别无收益条件</h3><p>{target.reject}</p>
        <div><button className="primary" onClick={()=>start(target)}>以此创建预审<ArrowRight/></button></div>
        <h2 className="crossTitle">两个机制放在一起会怎样？</h2>
        <small>以下为待验证的交叉假设。统计只检查单条记录的标题、机制与笔记中是否出现两类词，每篇最多取前 85,000 字。共现不代表已联合验证，未命中也不能说明首创。</small>
        {ideas.map(({peer,ask,plan,shared,families})=><section className="reason" key={peer.key}>
          <small>{target.name} × {peer.name}</small>
          <h3>{ask}</h3><p>{plan}</p>
          <details><summary>词项同时命中 {shared.length} 篇，合计 {families} 组</summary>
            {!shared.length&&<p className="muted">请扩大同义词和文献范围后复查。</p>}
            {shared.map(p=><button key={p.id} className="hitLine" onClick={()=>t.details(p)}>{edition(p)} · {p.title.slice(0,52)}<ArrowUpRight/></button>)}
          </details>
          <div><button onClick={()=>start(target,peer,ask+'\n\n'+plan)}>以交叉假设创建预审<ArrowRight/></button></div>
        </section>)}
      </article>
    </div>
  </main>
}
