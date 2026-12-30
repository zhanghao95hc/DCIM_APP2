import type {Paper} from './engine.ts'

function escapeField(str:string) {
  // Metadata is plain text. Do not emit raw commands from PDF titles or user notes.
  return str.replace(/[\u0000-\u0020]+/g,' ').trim().replace(/[\\{}$%&_#^~]/g,c=>
    ({'\\':'\\textbackslash{}','^':'\\textasciicircum{}','~':'\\textasciitilde{}'} as Record<string,string>)[c]??'\\'+c)
}
export function bibliography(papers:Paper[]){
  const keys=new Set<string>()
  const blocks=['% DCIM Reviewer | Local metadata. Check author order, pages and publication details against the original.']
  papers.forEach((p,i)=>{
    const source=p.venue.toUpperCase()
    const type=['JSSC','SSC-L','TCAD'].includes(source)?'article':['ISSCC','CICC','VLSI','ESSCIRC','DATE'].includes(source)?'inproceedings':'misc'
    const base='dcim'+(p.id.replace(/[^a-z0-9-]/gi,'')||i)
    let key=base
    for(let j=2;keys.has(key);j++)key=base+'-'+j
    keys.add(key)
    const authors=p.authors.flatMap(v=>p.id.startsWith('U-')?[v]:v.split(/\s*,\s*/)).map(escapeField).filter(Boolean)
    const fields=[`  title = {{${escapeField(p.title)}}}`]
    if(authors.length)fields.push(`  author = {${authors.join(' and ')}}`)
    if(p.venue&&p.venue!=='本地')fields.push(`  ${type==='article'?'journal':type==='inproceedings'?'booktitle':'howpublished'} = {${escapeField(p.venue)}}`)
    if(p.year)fields.push('  year = {'+p.year+'}')
    if(p.doi)fields.push('  doi = {'+escapeField(p.doi)+'}')
    if(p.no)fields.push('  note = {Paper '+escapeField(p.no)+'}')
    blocks.push('% ['+(i+1)+']'+(authors.length?'':' Authors missing in local index.')+'\n@'+type+'{'+key+',\n'+fields.join(',\n')+'\n}')
  })
  return blocks.join('\n\n')+'\n'
}
