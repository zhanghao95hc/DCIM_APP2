import test from 'node:test'
import assert from 'node:assert/strict'
import {encode,isTransfer,receive} from '../src/core/exchange.ts'
import {inspect} from '../src/core/metrics.ts'
import {preset} from '../src/core/spec.ts'
import {receipt} from '../src/core/transfer.ts'
import {backup,restore} from '../src/core/results.ts'

const task={title:'互导测试',goal:'toggle',claim:'保持点积，改变输入翻转',plan:'比较两组向量',origin:'synthetic-1'}
const u=[1,1,0,0],v=[0,0,1,1]
const x=inspect({s:{...preset(task.goal),t:4},a:[u,u,v,v],b:[u,v,u,v],method:'QA',tries:1})
const readings=[{id:x.id,side:'A',cycle:1,observed:2,energy_pj:1.25,glitches:0}]
const data=receipt(x,task.title,task.origin,readings,'合成测试')
const wrap=(src,obj)=>JSON.parse(encode(src,obj))
test('request, attachment and exact replay preserve experiment, origin and measured fields',()=>{
  const a=wrap('review',{...task,secretNote:'never copied'})
  assert(isTransfer(a))
  assert.deepEqual(receive(a,'twins'),task)
  const b=wrap('twins',data)
  b.payload.summary='untrusted'
  b.payload.question='untrusted'
  const copy=receive(b,'review')
  assert.deepEqual(copy,data)
  const replay={...task,experiment:copy.experiment,readings:copy.readings,condition:copy.condition}
  assert.deepEqual(receive(wrap('review',replay),'twins'),replay)
})
test('a legacy mailbox item and v1 experiment can be read explicitly',()=>{
  assert.deepEqual(receive({token:'qa',payload:task},'twins'),task)
  assert.deepEqual(receive({token:'qa',payload:data},'review'),data)
  const legacy=backup(x,readings,{title:task.title,origin:task.origin,note:'local only',condition:data.condition})
  assert.equal(restore(legacy).x.id,x.id)
  assert.deepEqual(receive(JSON.parse(legacy),'review'),data)
})
test('wrong destination, damaged data and unsupported schemas fail before applying',()=>{
  assert.throws(()=>receive(wrap('review',task),'review'))
  assert.throws(()=>receive({...wrap('review',task),schema:'dcim.exchange/2'},'twins'))
  for(const change of [
    a=>a.id='mismatch',a=>a.payload.experiment.a[0][0]=200,
    a=>a.payload.readings[0].id='wrong',a=>a.payload.readings[0].side='A,B',
    a=>a.payload.readings[0].cycle=0,a=>a.payload.readings[0].energy_pj=-1,
    a=>a.payload.readings.push(a.payload.readings[0]),a=>a.payload.experiment.s.privateNote='must not travel'
  ]){
    const a=wrap('twins',data);change(a)
    assert.throws(()=>receive(a,'review'))
  }
  assert.throws(()=>encode('review',{...task,goal:'__proto__'}))
  assert.throws(()=>encode('review',{...task,goal:'tree',experiment:data.experiment}))
})
