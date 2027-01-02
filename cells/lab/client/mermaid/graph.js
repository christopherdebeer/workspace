// A deliberately small, data-only Mermaid reader. No HTML, script, style or link evaluation.
const directions = 'LR|RL|TD|TB|BT'
const boxes = [['(((',')))'],['([','])'],['[[',']]'],['[(',')]'],['((','))'],['{{','}}'],['[',']'],['(',')'],['{','}'],['> ',']']]
const clean = s => s.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/<br\s*\/?>/gi,' ').replace(/\s+/g,' ')
function lines(src) {
  const parts=[]
  let start=0, quote=false, line=1
  src=src.trim().replace(/^\x60{3}mermaid\s*\n/i,'').replace(/\n\x60{3}$/,'')
  for(let i=0;i<=src.length;i++){
    if(src[i]==='"') quote=!quote
    if(i===src.length||src[i]==='\n'||(!quote&&src[i]===';')){
      const raw=src.slice(start,i)
      if(raw.trim()&&!raw.trim().startsWith('%%')) parts.push({line,s:raw.trim(),indent:raw.search(/\S/)})
      if(src[i]==='\n') {line++;quote=false}
      start=i+1
    }
  }
  return parts
}
export function parse(src) {
  if(src.length>24000) throw Error('Keep the source under 24,000 characters.')
  const parts=lines(src), head=parts.shift()?.s||''
  const flow=head.match(new RegExp('^(?:flowchart|graph)(?:\\s+('+directions+'))?$','i'))
  const state=/^stateDiagram(?:-v2)?$/i.test(head), mind=/^mindmap$/i.test(head)
  if(!flow&&!state&&!mind) throw Error('Start with flowchart LR, graph TD, stateDiagram-v2 or mindmap.')
  let dir=flow?(flow[1]||'TD').toUpperCase():'LR'
  const map=new Map(),nodes=[],edges=[],stack=[],groups=[],scope=[],rules=[]
  src.split(/\r?\n/).forEach((s,i)=>{
    const m=s.trim().match(/^%%\s*@(time|join|fork|choice)\s+([\w.-]+)(?:\s+(\S+))?$/)
    if(m)rules.push({kind:m[1],id:m[2],value:m[3],line:i+1})
    else if(/^%%\s*@(time|join|fork|choice)\b/.test(s.trim()))throw Error('Line '+(i+1)+' · Check the mechanism directive.')
  })
  let line=1
  function fail(msg){throw Error('Line '+line+' · '+msg)}
  function node(id,label,shape='') {
    if(!map.has(id)){
      if(nodes.length>=100) fail('Limit of 100 nodes.')
      const n={id,i:nodes.length,label:id,shape,ins:[],outs:[]}
      map.set(id,n);nodes.push(n);n.group=scope.at(-1);for(const group of scope)group.members.push(n)
    }
    const n=map.get(id)
    if(label!==undefined){n.label=clean(label)||id;n.shape=shape}
    return n
  }
  function link(a,b,op='-->',label='') {
    if(edges.length>=220)fail('Limit of 220 connections.')
    const e={a,b,label:clean(label),dash:op.includes('.'),heavy:op.includes('='),forward:op.endsWith('>'),back:op.startsWith('<'),i:edges.length}
    a.outs.push(e);b.ins.push(e);edges.push(e)
  }
  for(const part of parts){
    line=part.line
    let s=part.s,m
    if(mind){
      while(stack.length&&part.indent<=stack.at(-1).indent)stack.pop()
      if(nodes.length&&!stack.length)fail('Indent branches under one root.')
      const shape=s.match(/^[\w-]*([({\[]+)(.*?)[\]})]+$/)
      const n=node('@'+nodes.length,shape?shape[2]:s)
      if(stack.length)link(stack.at(-1).n,n,'---')
      stack.push({n,indent:part.indent});continue
    }
    if(state){
      if((m=s.match(/^state\s+([\w.-]+)\s+<<(fork|join|choice)>>$/i))){
        node(m[1]).role=m[2].toLowerCase()
      }else if((m=s.match(/^state\s+([\w.-]+)$/)))node(m[1])
      else if((m=s.match(/^direction (LR|RL|TD|TB|BT)$/i)))dir=m[1].toUpperCase()
      else if((m=s.match(/^state\s+"(.+)"\s+as\s+(\S+)$/)))node(m[2],m[1])
      else if((m=s.match(/^([\w.-]+|\[\*\])\s*-->\s*([\w.-]+|\[\*\])(?:\s*:\s*(.*))?$/)))link(m[1]==='[*]'?node('@start','Start'):node(m[1]),m[2]==='[*]'?node('@end','End'):node(m[2]),'-->',m[3])
      else if((m=s.match(/^([\w.-]+)\s*:\s*(.+)$/)))node(m[1],m[2])
      else if(/^[\w.-]+$/.test(s))node(s)
      else fail('Use a state name or A --> B : transition.')
      continue
    }
    if((m=s.match(/^subgraph\s+(.+)$/))){
      const group={name:clean(m[1].replace(/^[\w-]+\s*\[(.*)\]$/,'$1')),members:[]}
      scope.push(group);groups.push(group);continue
    }
    if(s==='end'){if(!scope.pop())fail('Unmatched end.');continue}
    if(/^(classDef\s|class\s|style\s|linkStyle\s|direction\s)/.test(s))continue
    function group(){
      const list=[]
      do{
        const id=s.match(/^[\p{L}\p{N}_.]+(?:-(?![-.>])[\p{L}\p{N}_.]+)*/u)?.[0]
        if(!id)fail('Expected a node near “'+s.slice(0,22)+'”.')
        s=s.slice(id.length).trimStart()
        const box=boxes.find(([open])=>s.startsWith(open))
        let label
        if(box){
          const [open,close]=box
          let j=open.length, quoted=false
          for(;j<s.length;j++){
            if(s[j]==='"')quoted=!quoted
            if(!quoted&&s.startsWith(close,j))break
          }
          if(j>=s.length)fail('Missing '+close+' after '+id+'.')
          label=s.slice(open.length,j);s=s.slice(j+close.length).trimStart()
        }
        list.push(node(id,label,box?.[0]));s=s.replace(/^:::[\w-]+/,'').trimStart()
        if(!s.startsWith('&'))break
        s=s.slice(1).trimStart()
      }while(true)
      return list
    }
    let left=group()
    while(s){
      let op,label=''
      if((m=s.match(/^(<?(?:-{2,}>|-{3,}|={2,}>|={3,}|-\.+->?))/))){
        op=m[1];s=s.slice(op.length).trimStart()
        if(s.startsWith('|')){
          const j=s.indexOf('|',1)
          if(j<0)fail('Close the edge label with |.')
          label=s.slice(1,j);s=s.slice(j+1).trimStart()
        }
      }else if((m=s.match(/^(--|==|-\.)\s*(.+?)\s*(-->|==>|\.->)/))){
        op=m[3];label=m[2];s=s.slice(m[0].length).trimStart()
      }else fail('Expected an arrow near “'+s.slice(0,22)+'”.')
      const right=group()
      for(const a of left)for(const b of right)link(a,b,op,label)
      left=right
    }
  }
  if(!nodes.length)fail('Add a node or connection.')
  // Remove DFS back edges for ranking only. Keep every edge in the drawing.
  const order=[]
  function visit(n){
    if(n.mark)return
    n.mark=1
    for(const e of n.outs) {e.loop=e.b.mark===1;visit(e.b)}
    n.mark=2;order.push(n)
  }
  for(const n of nodes)if(!n.ins.length)visit(n)
  nodes.forEach(visit)
  const ranks=[]
  for(const n of order.reverse()){
    n.rank=Math.max(0,...n.ins.filter(e=>!e.loop).map(e=>e.a.rank+1))
    ;(ranks[n.rank]??=[]).push(n)
  }
  for(const row of ranks)row.sort((a,b)=>a.i-b.i)
  const pairs=new Map()
  for(const e of edges){
    const k=e.a.i+'-'+e.b.i
    if(!pairs.has(k))pairs.set(k,[])
    pairs.get(k).push(e)
  }
  for(const list of pairs.values())list.forEach((e,i)=>e.lane=i-(list.length-1)/2)
  if(scope.length)fail('Close the subgraph with end.')
  for(const rule of rules){
    line=rule.line
    const n=map.get(rule.id)
    if(!n)fail('Unknown part '+rule.id+'.')
    if(rule.kind==='time'){
      const duration=Number(rule.value)
      if(!(duration>=.25&&duration<=15))fail('Time must be between 0.25 and 15 seconds.')
      n.duration=duration
    }else n.role=rule.kind
  }
  const starts=nodes.filter(n=>n.id==='@start'||(!state&&!n.ins.length))
  if(!starts.length)starts.push(...nodes.filter(n=>!n.ins.length))
  if(!starts.length)starts.push(nodes[0])
  for(const n of nodes){
    n.role??=n.id==='@start'?'feed':n.id==='@end'?'out':
      n.outs.length>1?(state||n.shape==='{'?'choice':'fork'):
      !n.outs.length?'out':n.ins.length===0&&!n.duration?'feed':'wheel'
    if(n.role==='join'&&!n.ins.length)throw Error('A join needs an incoming route.')
    if((n.role==='fork'||n.role==='choice')&&!n.outs.length)throw Error(n.label+' needs an outgoing route.')
    n.duration??=({feed:.66,wheel:1.75,join:.62,fork:.72,choice:.85,out:.48})[n.role]
  }
  return {nodes,edges,ranks,dir,groups,starts}
}
