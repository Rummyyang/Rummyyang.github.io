/* Text anchors are stored with comments. Highlight wrappers exist only in the reader. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PTQTPAnnotations=api;})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const normalize=value=>String(value||'').replace(/\s+/g,' ').trim();
  function locate(text,anchor,quote,revision){
    const exact=anchor?.exact||normalize(quote);if(!exact)return null;
    if(anchor&&anchor.pageRevision===revision&&Number.isInteger(anchor.start)&&text.slice(anchor.start,anchor.end)===exact)return {start:anchor.start,end:anchor.end,method:'position'};
    const candidates=[];let from=0,at;
    while((at=text.indexOf(exact,from))!==-1){candidates.push(at);from=at+1;if(candidates.length>5000)return null;}
    if(!candidates.length)return null;
    if(candidates.length===1)return {start:candidates[0],end:candidates[0]+exact.length,method:'quote'};
    if(!anchor)return null;
    const prefix=anchor.prefix||'',suffix=anchor.suffix||'';
    function score(position){let before=0,after=0;while(before<prefix.length&&position-before>0&&text[position-before-1]===prefix[prefix.length-before-1])before++;while(after<suffix.length&&text[position+exact.length+after]===suffix[after])after++;return before+after;}
    const scored=candidates.map(start=>({start,score:score(start)})).sort((a,b)=>b.score-a.score);
    if(scored[0].score===0||scored[0].score===scored[1].score)return null;
    return {start:scored[0].start,end:scored[0].start+exact.length,method:'context'};
  }
  function index(section){
    const doc=section.ownerDocument,walker=doc.createTreeWalker(section,4),nodes=[];let node,raw='';
    while((node=walker.nextNode())){nodes.push({node,start:raw.length,end:raw.length+node.data.length});raw+=node.data;}
    let text='';const starts=[],ends=[];
    for(let i=0;i<raw.length;){const start=i;if(/\s/.test(raw[i])){while(i<raw.length&&/\s/.test(raw[i]))i++;text+=' ';starts.push(start);ends.push(i);}else{text+=raw[i++];starts.push(start);ends.push(i);}}
    return {section,raw,text,starts,ends,nodes};
  }
  function capture(section,range,pageRevision){
    if(!section.contains(range.startContainer)||!section.contains(range.endContainer))return null;
    const quote=range.toString().trim();if(!quote)return null;if(quote.length>4000)throw new RangeError('请选择 4000 字以内的文字添加批注。');
    const map=index(section),before=section.ownerDocument.createRange();before.selectNodeContents(section);before.setEnd(range.startContainer,range.startOffset);const rawStart=before.toString().length;before.setEnd(range.endContainer,range.endOffset);const rawEnd=before.toString().length;
    let start=map.ends.findIndex(end=>end>rawStart),end=map.starts.findIndex(at=>at>=rawEnd);if(start<0)return null;if(end<0)end=map.text.length;
    while(start<end&&map.text[start]===' ')start++;while(end>start&&map.text[end-1]===' ')end--;
    const exact=map.text.slice(start,end);if(!exact||exact!==normalize(quote))return null;
    return {quote,anchor:{version:1,exact,prefix:map.text.slice(Math.max(0,start-64),start),suffix:map.text.slice(end,end+64),start,end,pageRevision:pageRevision||null}};
  }
  function clear(section){
    const marks=[...section.querySelectorAll('mark[data-co-annotation]')];
    for(const mark of marks)mark.replaceWith(...mark.childNodes);
    const runs=[...section.querySelectorAll('[data-co-text-run]')];for(const run of runs)run.replaceWith(...run.childNodes);
    if(marks.length||runs.length)section.normalize();
  }
  function paint(section,comments,revision){
    clear(section);const map=index(section),found=new Map(),missed=new Set(),intervals=[];
    for(const item of comments){const match=locate(map.text,item.anchor,item.quote,revision);if(!match){missed.add(item.id);continue;}found.set(item.id,match);intervals.push({...item,rawStart:map.starts[match.start],rawEnd:map.ends[match.end-1]});}
    for(const entry of map.nodes){const overlapping=intervals.filter(item=>item.rawStart<entry.end&&item.rawEnd>entry.start);if(!overlapping.length)continue;
      const boundaries=[...new Set([0,entry.node.data.length,...overlapping.flatMap(item=>[Math.max(0,item.rawStart-entry.start),Math.min(entry.node.data.length,item.rawEnd-entry.start)])])].sort((a,b)=>a-b),fragment=section.ownerDocument.createDocumentFragment();
      for(let i=0;i<boundaries.length-1;i++){const start=boundaries[i],end=boundaries[i+1],items=overlapping.filter(item=>item.rawStart<entry.start+end&&item.rawEnd>entry.start+start),value=entry.node.data.slice(start,end);
        if(!items.length){fragment.append(section.ownerDocument.createTextNode(value));continue;}
        const mark=section.ownerDocument.createElement('mark');mark.className='co-highlight'+(items.every(item=>item.draft)?' co-highlight-draft':'');mark.dataset.coAnnotation=items.map(item=>item.id).join(' ');mark.textContent=value;
        if(items.some(item=>!item.draft)){mark.tabIndex=0;mark.setAttribute('role','button');mark.setAttribute('aria-description','有批注，按回车查看讨论');}
        fragment.append(mark);
      }
      const display=section.ownerDocument.defaultView?.getComputedStyle(entry.node.parentElement).display||'';
      // A bare text node is one anonymous flex/grid item. Keep it as one item
      // when splitting its text into marks, so highlights cannot change layout.
      if(/flex|grid/.test(display)){const run=section.ownerDocument.createElement('span');run.dataset.coTextRun='';run.append(fragment);entry.node.replaceWith(run);}else entry.node.replaceWith(fragment);
    }
    return {found,missed};
  }
  return {normalize,locate,index,capture,clear,paint};
});
