import {personalNotes} from '../src/review/notes.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {topics,examples} from '../src/review/topics.ts'
import {review,library,candidatesFor,questions,respond,matchTopics,inPaper,cite} from '../src/review/engine.ts'
import {analyze,reviewBackup,freshReview,snapshot,modelInput,labelQuestion,exportCase,copyReport,plans} from '../src/review/report.ts'
import {crossings} from '../src/review/intersections.ts'
import {bibliography} from '../src/review/bibliography.ts'
import {receipt} from '../src/core/transfer.ts'
import {inspect} from '../src/core/metrics.ts'
import {preset} from '../src/core/spec.ts'
const keys=text=>matchTopics(text).map(m=>m.topic.key)

function fixture(){
  const a=[1,1,0,0],b=[0,0,1,1]
  return {s:{...preset('window'),t:4},a:[a,a,b,b],b:[a,b,a,b],tries:1,method:'synthetic'}
}
test('catalog contains only publication metadata and no annotated evidence',()=>{
  const raw=JSON.parse(readFileSync(new URL('../src/review/catalog.json',import.meta.url)))
  assert.equal(raw.length,library.length)
  assert.equal(new Set(raw.map(x=>x.id)).size,raw.length)
  for(const p of raw){
    assert.deepEqual(Object.keys(p).sort(),['authors','doi','id','no','title','venue','year'])
    assert.match(p.id,/^\d+$/)
    assert.match(cite(p),/^https:\/\/doi\.org\/10\./)
  }
  assert(library.every(p=>!p.sha&&!p.locators.length&&!p.architecture.length&&inPaper(p,p.id)))
})
test('every topic can stand alone, even when no title matches',()=>{
  for(const t of topics){
    assert.equal(candidatesFor(t,[]).length,0)
    const d=freshReview()
    d.plus=[t.key];d.submitted=d.text='QA'
    const r=analyze(d,[])
    assert.equal(r.primary.key,t.key)
    assert.equal(questions(r).length,5)
    assert.equal(plans(r)[0].topic.key,t.key)
    assert(copyReport(d,r).includes(t.ask))
    assert(r.hits.every(h=>!h.raw&&h.kind!=='direct'))
    for(const link of crossings(t,library))assert(link.peer?.name&&link.ask&&link.plan)
  }
  for(const e of examples)assert(review(e.text).matches.length)
})
test('no invented precedent from a negative clause, a vague goal, or a word-only overlap',()=>{
  for(const phrase of ['我没有采用 Booth，只是对进位链做优化','不做 Booth，改用 LUT','We do not use Booth recoding, only an unsigned multiplier','与其采用查表，不用 Booth 而是直接累加']){
    assert(!keys(phrase).includes('booth'),phrase)
  }
  assert(keys('不做 Booth，改用 LUT').includes('lut'))
  assert(!keys('We do not use Booth recoding, only an unsigned multiplier').includes('sign'))
  assert.equal(keys('一种低功耗高计算密度的 SRAM DCIM 架构').length,0)
  assert.equal(review('羽毛笔和混凝土搅拌').matches.length,0)
  assert.notEqual(review('0.55 V 7nm 数字存内计算').headline,'已有相近机制')
  assert.equal(review('9365766').hits[0].kind,'words')
  assert.equal(review('9365766').hits[0].paper.id,'9365766')
})
test('claims, conditions, author overrides and language model input boundaries',()=>{
  const d=freshReview()
  d.submitted=d.text='首个 BF16 计算方案，对齐前尾数截断且全精度无损，0.75V 下能效提升 30%。'
  const r=analyze(d,[])
  assert(r.findings.some(f=>f.title.includes('丢弃信息')))
  assert(r.findings.some(f=>f.title.includes('首创性')))
  assert(r.conditions.includes('BF16')&&r.conditions.includes('30%')&&r.conditions.includes('0.75V'))
  assert(!r.clauses.find(c=>c.label==='对照基线').value)
  d.plus=['booth'];d.minus=['align'];d.pinned=['9731762','9968289']
  const next=analyze(d,[])
  assert(!next.matches.some(m=>m.topic.key==='align'))
  assert(next.matches.some(m=>m.topic.key==='booth'))
  assert(next.hits.some(h=>h.paper.id==='9731762')&&next.hits.some(h=>h.paper.id==='9968289'))
  const long={...d,submitted:'A'.repeat(8000)}
  const m=modelInput(long,next,'critique')
  assert(m.context.length<5000)
  assert(!m.context.includes('%PDF-'))
  assert(m.system.includes('禁止编造'))
})
test('five defense turns, feedback, frozen reports and edited drafts survive JSON',()=>{
  const d=freshReview(0),r=analyze(d,[])
  assert.match(respond(r,0,'不知道').feedback,/尚未找到/)
  for(const [i,answer] of ['2 个 bank，写掩码为列粒度','最坏情况打散零段，压力测试 16 轮','相比已有 2 端口做法，改为单口','相同 32 kB 下对照','若总周期降幅低于 1% 则撤回'].entries())d.turns.push(respond(r,i,answer))
  d.turns[0].extra='模型问题'
  d.memo='留给明天复核'
  d.checks=['zero-0']
  d.critique='模型补充'
  d.tests=[receipt(inspect(fixture()),'测试',d.id,[],'')]
  const doc=snapshot(d,r)
  assert(doc.savedReport.includes('公开书目'))
  assert.notEqual(doc.id,d.id)
  const ser=exportCase(d,r,[])
  const data=JSON.parse(ser)
  data.draft.tests[0].summary='被修改的结果'
  const restored=reviewBackup(JSON.stringify(data)).docs[0]
  assert.equal(restored.turns.length,5)
  assert.equal(restored.tests[0].summary,d.tests[0].summary)
  assert.equal(restored.savedReport,data.report)
  for(const f of ['若总周期','模型问题','模型补充','双生实验','留给明天复核','[x]','截止时间','仅题名与书目信息'])assert(data.report.includes(f))
  data.draft.tests[0].experiment.a[0][0]=9000
  assert.throws(()=>reviewBackup(JSON.stringify(data)))
  assert.throws(()=>reviewBackup('{}'))
})
test('manual notes and PDF excerpts keep their own identity and page number',()=>{
  const id='U-'+('0'.repeat(64))
  const doc={...library[0],id,family:id,related:[],doi:'',level:'导入 PDF',locators:['PDF p. 6'],architecture:['orchidvector stairmapping'],title:'Synthetic local test note'}
  const r=review('orchidvector stairmapping',[doc])
  assert.equal(r.hits[0].paper.id,id)
  assert.equal(r.hits[0].page,6)
  assert.equal(r.hits[0].kind,'words')
  assert.equal(cite(doc),'')
  const d=freshReview()
  d.text=d.submitted='orchidvector stairmapping'
  const restored=reviewBackup(exportCase(d,r,[doc]))
  assert.equal(restored.extra.length,1)
  assert.equal(restored.extra[0].id,id)
})
test('long model excerpts preserve defense answer, distinguish invented numeric thresholds',()=>{
  const d=freshReview(0)
  const r=analyze(d,[])
  d.submitted='起始'+d.text.repeat(180)+'末尾'
  d.turns=[{ask:'相同稀疏率下如何？',reply:'控制零率 50%，'+ '连续零与交错零'.repeat(320)+'，记录最后一次提交'}]
  const msg=modelInput(d,r,'defense')
  assert(msg.context.length<5000)
  assert(msg.context.includes('起始')&&msg.context.includes('末尾')&&msg.context.endsWith('记录最后一次提交'))
  assert.equal(labelQuestion('（追问）：50% 零率下呢？',msg.context),'50% 零率下呢？')
  assert(labelQuestion('零率为 85.4% 时满足 8 位吗？',msg.context).includes('仅作假设'))
  assert(labelQuestion('零率为 50 V 呢？',msg.context).includes('仅作假设'))
})

test('BibTeX preserves separate editions, escapes titles and avoids invented authors',()=>{
  const all=bibliography(library)
  assert.equal(all.match(/^@/gm).length,73)
  assert.equal(all.match(/^  doi = /gm).length,73)
  assert.equal(all.match(/^  author = /gm).length,56)
  assert(all.includes('Yu-Der Chih and Po-Hao Lee'))
  assert(all.includes('@inproceedings{dcim9365766,')&&all.includes('@article{dcim9373949,'))
  const one=bibliography([{...library[0],id:'U-1',title:'SRAM_1 50% area \\input{test}',authors:['Li, Ming','Lee, Sam']}])
  assert(one.includes('Li, Ming and Lee, Sam')&&!one.includes('\\input{')&&one.includes('SRAM\\_1 50\\%'))
})


test('v1 workspace can be merged with personal drafts and saved replies',()=>{
  const d=freshReview(0)
  const v=reviewBackup(JSON.stringify({schema:'dcim.reviewer.workspace/1',data:{draft:d,list:[snapshot(d)],stars:[library[0].id],extra:[]}}))
  assert.equal(v.docs.length,2)
  assert.notEqual(v.docs[0].id,d.id)
  assert.deepEqual(v.stars,[library[0].id])
})
test('explicitly imported personal notes never carry file locations and cannot replace existing data',()=>{
  const p={...library[0],source:'private source',architecture:['Synthetictoken'],files:[{path:'secret'}]}
  const raw=JSON.stringify({papers:[p,p]})
  const notes=personalNotes(raw,[])
  assert.equal(notes.length,1)
  assert.equal(notes[0].source,'本机索引 · '+p.id)
  assert(!JSON.stringify(notes).includes('secret'))
  assert.equal(personalNotes(raw,notes).length,0)
  assert.equal(review('Synthetictoken',notes).hits[0].paper.id,notes[0].id)
  assert.throws(()=>personalNotes('{"papers":[{"id":"bad"}]}',[]))
})
