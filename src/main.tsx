import {createRoot} from 'react-dom/client'
import {Component,type ReactNode} from 'react'
import {current,read,desktop} from './host'
import {NoticeProvider} from './ui'
import './style.css'

class Guard extends Component<{children:ReactNode},{failed:boolean}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<section className="startup">当前界面无法显示。数据保存在本机，请重新打开应用。<button onClick={()=>location.reload()}>重新打开</button></section>:this.props.children}
}
const root=createRoot(document.getElementById('root')!)
async function start(){
  const [{default:App},saved]=await Promise.all([
    import('./review/Reviewer'),
    read<Record<string,unknown>>(current+':state'),
  ])
  root.render(<Guard><NoticeProvider><App initial={saved}/></NoticeProvider></Guard>)
  desktop?.postMessage({command:'ready'})
}
start().catch(()=>root.render(<section className="startup">本地数据或应用文件无法读取，请确认磁盘空间后重试。<button onClick={()=>location.reload()}>重试</button></section>))
