import {useEffect,useRef,useState,createContext,useContext,useCallback,type ReactNode,type ComponentType} from 'react'
import {createPortal} from 'react-dom'
import {X,CheckCircle2,AlertTriangle,Settings,ChevronDown,Download} from 'lucide-react'
import {current,desktop,download,safeName,message,write} from './host'
import {encode} from './core/exchange'
import type {TestRequest} from './core/transfer'
type Action=()=>unknown
export type Notify=(text:string,error?:boolean)=>void
const NotifyContext=createContext<Notify>(()=>{})
export const useNotice=()=>useContext(NotifyContext)
export function NoticeProvider({children}:{children:ReactNode}){
  const [msg,show]=useState<{text:string,err:boolean}>()
  const delay=useRef(0)
  const [box,setBox]=useState<Element>(document.body)
  useEffect(()=>{
    if(!msg)return
    const update=()=>{
      const active=Array.from(document.querySelectorAll('dialog[open]')).at(-1)
      if(active&&!msg.err){show(undefined);return}
      setBox(active??document.body)
    }
    const observer=new MutationObserver(update)
    observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open'],childList:true})
    update()
    return ()=>observer.disconnect()
  },[msg])
  const notify=useCallback((text:string,err=false)=>{
    clearTimeout(delay.current);show({text,err})
    delay.current=window.setTimeout(()=>show(undefined),err?6800:2900)
  },[])
  return <NotifyContext.Provider value={notify}>{children}
    {msg&&createPortal(<div className={'notice'+(msg.err?' bad':'')} role="alert">{msg.err?<AlertTriangle/>:<CheckCircle2/>}<span>{msg.text}</span><Icon label="关闭提示" onClick={()=>show(undefined)}><X/></Icon></div>,box)}
  </NotifyContext.Provider>
}
export function Icon({label,children,onClick,disabled,active,className=''}:{label:string,children:ReactNode,onClick?:Action,disabled?:boolean,active?:boolean,className?:string}){
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={'icon '+(active?'active ':'')+className}>{children}</button>
}
export function Modal({title,children,close,width=620,footer}:{title:string;children:ReactNode;close:()=>void;width?:number;footer?:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const d=ref.current!
    d.showModal()
    return ()=>d.close()
  },[])
  return <dialog ref={ref} className="modal" aria-label={title} style={{width}} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget){const b=e.currentTarget.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}}}>
    <div className="modalHead"><h2>{title}</h2><Icon label="关闭" onClick={close}><X/></Icon></div>
    <div className="modalBody">{children}</div>
    {footer&&<div className="modalFoot">{footer}</div>}
  </dialog>
}
export function Header({tabs,tab,go,save,onExport,settings}:{tabs:[string,ComponentType<{size?:number}>?][],tab:number,go:(i:number)=>void,save:Action,onExport:Action,settings:Action}){
  return <header className="bar">
    <div className="brand"><svg viewBox="0 0 46 46" stroke="currentColor" fill="none" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 43L31 15M9 36Q8 25 24 11C35 1 46 0 42 10Q40 17 33 22L26 24L29 25L19 33Z"/></svg>
      <strong>审稿人二号</strong><span>Reviewer #2</span>
    </div>
    <nav aria-label="主导航">{tabs.map(([name,Pic],i)=><button key={name} onClick={()=>go(i)} className={tab===i?'selected':''} aria-current={tab===i?'page':undefined}>{Pic&&<Pic/>}{name}</button>)}</nav>
    <div className="barActions">
      <button title="保存 (Ctrl+S)" aria-label="保存" onClick={save}><span>保存</span></button>
      <button className="black" onClick={onExport}><Download/>导出评审</button>
      <Icon label="设置" onClick={settings}><Settings/></Icon>
    </div>
  </header>
}
export function Select<T extends string|number>({value,options,onChange,label,disabled=false}:{value:T,options:readonly (T|readonly [T,string])[],onChange:(v:T)=>void,label:string,disabled?:boolean}){
  return <span className="selectBox"><select aria-label={label} disabled={disabled} value={value} onChange={e=>onChange((typeof value==='number'?Number(e.target.value):e.target.value) as T)}>
    {options.map(o=>typeof o==='object'?<option key={o[0]} value={o[0]}>{o[1]}</option>:<option key={o} value={o}>{o}</option>)}
  </select><ChevronDown size={16}/></span>
}
export function Tabs({items,value,change}:{items:string[],value:number,change:(v:number)=>void}){
  return <div className="tabs">{items.map((name,i)=><button key={name} onClick={()=>change(i)} aria-pressed={value===i} className={value===i?'selected':''}>{name}</button>)}</div>
}
export function EditableTitle({title,change}:{title:string,change:(t:string)=>void}){
  const [editing,set]=useState(false)
  const [text,edit]=useState(title)
  const cancel=useRef(false)
  if(editing)return <input className="titleInput" aria-label="标题" autoFocus maxLength={72} value={text} onChange={e=>edit(e.target.value)} onBlur={()=>{if(!cancel.current&&text.trim())change(text.trim());set(false)}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)e.currentTarget.blur();if(e.key==='Escape'){cancel.current=true;e.currentTarget.blur()}}}/>
  return <div className="titleRow"><h1 title={title}>{title}</h1><Icon label="编辑标题" onClick={()=>{edit(title);cancel.current=false;set(true)}}><svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" strokeLinejoin="round"><path d="M3 21l5-1 13-13a1 1 0 0 0 0-1L18 3a1 1 0 0 0-1 0L4 16Z M14 6l4 4"/></svg></Icon></div>
}
export function useShortcut(save:Action,enter?:Action){
  const latest=useRef({save,enter})
  latest.current={save,enter}
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.isComposing||document.querySelector('dialog[open]')||!(e.ctrlKey||e.metaKey))return
      if(e.key.toLowerCase()==='s'){e.preventDefault();latest.current.save()}
      if(e.key==='Enter'&&latest.current.enter){e.preventDefault();latest.current.enter()}
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[])
}
export function usePersist(key:string,data:unknown){
  const tell=useNotice()
  useEffect(()=>{
    desktop?.postMessage({command:'busy'})
    write(current+':'+key,data).catch(e=>tell('本机写入失败，请导出备份。'+message(e),true)).finally(()=>desktop?.postMessage({command:'idle'}))
  },[key,data,tell])
}
export function useSend(){
  const tell=useNotice()
  return async(payload:TestRequest)=>{
    try{
      const file=safeName(payload.title)+'-Reviewer-task.json'
      if(await download(file,encode(current,payload)))tell('已导出。请在《双生》的「实验记录」中打开。')
    }catch(e){tell(message(e),true)}
  }
}
export function WorkLinks(){
  return <div className="stack"><strong>审稿人二号 · 1.0 独立版</strong>
    <p>在「验证计划」导出双生任务，文件包含稿件标题和主张节选。用「导入」打开实验附件并选择是否附到稿件。 文件仅保存在你选择的位置，请按研究数据管理要求保管。</p>
  </div>
}
