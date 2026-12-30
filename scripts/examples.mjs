import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {inspect} from '../src/core/metrics.ts'
import {preset} from '../src/core/spec.ts'
import {receipt} from '../src/core/transfer.ts'
import {encode} from '../src/core/exchange.ts'
import {freshReview,analyze,exportCase} from '../src/review/report.ts'
export function examples(root){
  const dest=join(root,'示例')
  mkdirSync(dest,{recursive:true})
  const save=(name,text)=>writeFileSync(join(dest,name),text,'utf8')
  const d=freshReview(0)
  d.id='example-window-v1'
  d.updated=Date.UTC(2026,11,29)
  const x=[1,1,0,0],y=[0,0,1,1]
  const demo=inspect({s:preset('window'),a:[x,x,x,x,y,y,y,y],b:[x,y,x,y,x,y,x,y],method:'合成教学向量',tries:1})
  const result=receipt(demo,d.title,d.id,[],'')
  d.tests=[result]
  d.memo='合成练习。只比较连续零机会，不包含真实写口仲裁或芯片测量。'
  save('01-零值写入预审.json',exportCase(d,analyze(d,[]),[]))
  save('02-独立实验附件.json',encode('twins',result))
  save('示例说明.txt','\uFEFF在「创新预审 → 导入」选择 01 查看含合成实验的预审，或选择 02 将实验附到自己的稿件。示例未使用真实测量和论文 PDF。\r\n')
}
