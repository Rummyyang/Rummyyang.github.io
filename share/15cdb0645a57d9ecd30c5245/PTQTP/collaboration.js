(() => {
  'use strict';
  const API = 'https://ptqtp-collaboration.vercel.app/api/collaboration/ptqtp';
  const NS = 'ptqtp.collaboration.v1.';
  const $ = id => document.getElementById(id);
  const read = (name, fallback = '') => { try { return localStorage.getItem(NS + name) || fallback; } catch { return fallback; } };
  const write = (name, value) => { try { localStorage.setItem(NS + name, value); return true; } catch { toast('浏览器暂时无法保留本地草稿，请保持当前页面打开。'); return false; } };
  const remove = name => { try { localStorage.removeItem(NS + name); } catch {} };
  const uuid = () => crypto.randomUUID();
  const client = read('client') || [...crypto.getRandomValues(new Uint8Array(32))].map(n => n.toString(16).padStart(2, '0')).join('');
  write('client', client);
  let key = new URLSearchParams(location.hash.slice(1)).get('collab') || '';
  try { key ||= sessionStorage.getItem(NS + 'key') || ''; if (key) sessionStorage.setItem(NS + 'key', key); } catch {}
  const PEOPLE = ['Rummy','Nicy','River'];
  const A = PTQTPAnnotations;
  const S = {key, client, author:read('author'), data:null, editing:null, panel:'comments', opened:false, quote:'', anchor:null, reply:null, commentEdit:null, composePage:null, restoredDraft:null, pending:null, busy:false, identityResolve:null, rendered:{}, locations:{}, inline:false, inlineRect:null, hoverIds:[], hoverPinned:false};
  const LABELS = ['总纲与 Agent 数据','DAC Rebuttal','新作 A · 推理停止','新作 B · 有限精度码本'];
  let toastTimer, draftTimer, hoverTimer, selectionTimer, pointerSelecting=false;
  function toast(message) { $('co-toast').textContent = message; $('co-toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('co-toast').hidden = true; }, 6500); }
  function status(text, state = '') { $('co-status').textContent = text; $('co-status').dataset.state = state; }
  function el(tag, cls, text) { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; }
  function action(text, callback, cls = 'co-button link') { const b=el('button',cls,text);b.type='button';b.addEventListener('click',callback);return b; }
  function time(value) { return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))+' 北京时间'; }
  function commentText(comment){
    const timestamp=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(comment.created));
    const parent=S.data?.comments.find(c=>c.id===comment.parentId);
    return ['PTQTP · 留言','作者：'+comment.author,'时间：'+timestamp+'（北京时间）','位置：第 '+(comment.page+1)+' 页 · '+LABELS[comment.page],...(parent?['回复：'+parent.author]:[]),...(comment.quote?['','引用原文：',comment.quote]:[]),'','留言正文：',comment.body].join('\n');
  }
  async function copyText(text,button,options={}){
    const label=button.dataset.copyLabel||button.textContent;button.dataset.copyLabel=label;let copied=false;
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);copied=true;}}catch{}
    if(!copied){
      const field=document.createElement('textarea'),focused=document.activeElement;field.value=text;field.readOnly=true;field.style.cssText='position:fixed;left:-10000px;top:0;opacity:0';document.body.append(field);
      try{field.focus({preventScroll:true});field.select();copied=document.execCommand('copy');}catch{}finally{field.remove();if(focused?.isConnected)focused.focus({preventScroll:true});}
    }
    if(copied){const feedback=uuid();button.textContent='已复制 ✓';button.dataset.copied='true';button.dataset.copyFeedback=feedback;toast(options.success||'已复制完整留言，包含作者、时间和引用。');setTimeout(()=>{if(button.isConnected&&button.dataset.copyFeedback===feedback){button.textContent=button.dataset.copyLabel;delete button.dataset.copied;delete button.dataset.copyFeedback;}},2200);}
    else{$('co-copy-title').textContent=options.title||'复制完整留言';$('co-copy-field').setAttribute('aria-label',options.title||'完整留言内容');$('co-copy-field').value=text;$('co-copy-dialog').showModal();$('co-copy-field').focus();$('co-copy-field').select();}
  }
  function copyButton(comment){const button=action('⧉ 复制',event=>{event.stopPropagation();copyText(commentText(comment),button);},'co-button co-copy-button');button.title='复制完整留言，包含作者、时间和引用';button.setAttribute('aria-label','复制 '+comment.author+' 的留言');return button;}
  function avatar(name) {
    const n=el('span','co-avatar',[...name].slice(0,2).join('').toUpperCase());n.style.setProperty('--avatar-hue',String([...name].reduce((a,c)=>a+c.codePointAt(0),0)%360));
    const person=PEOPLE.find(p=>p.toLowerCase()===name.toLowerCase());if(!person)return n;
    n.replaceChildren();n.classList.add('co-person-avatar','co-person-'+person.toLowerCase());
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 64 64');svg.setAttribute('aria-hidden','true');
    const shapes=person==='Rummy'?[
      ['path',{d:'M12 29 12 10 28 21 38 21 52 10 52 31 47 49 32 57 17 49Z',fill:'#f5a367'}],['path',{d:'m16 17 1 13 10-6M48 17l-1 13-10-6',fill:'#a95751'}],['path',{d:'M15 34 29 38 32 49 35 38 49 34 44 48 32 55 20 48Z',fill:'#fff5dc'}],['circle',{cx:23,cy:32,r:2.4,fill:'#553e43'}],['circle',{cx:41,cy:32,r:2.4,fill:'#553e43'}],['path',{d:'m28 43 4 5 4-5Z',fill:'#553e43'}],['circle',{cx:18,cy:38,r:3,fill:'#ed8873',opacity:'.7'}],['circle',{cx:46,cy:38,r:3,fill:'#ed8873',opacity:'.7'}]
    ]:person==='Nicy'?[
      ['path',{d:'M13 30 15 12 28 21 39 21 51 12 52 34 47 49 32 55 17 49Z',fill:'#b4a2ed'}],['path',{d:'m19 18 1 10 7-4M46 18l-1 10-7-4',fill:'#7964b8'}],['path',{d:'M18 39q14-10 28 0l-4 10-10 4-10-4Z',fill:'#f4efff'}],['path',{d:'m22 32 4 2m12 0 4-2',stroke:'#544276','stroke-width':3,'stroke-linecap':'round'}],['path',{d:'m29 41 3 3 3-3m-3 3v3',stroke:'#7964a0','stroke-width':2,fill:'none','stroke-linecap':'round'}],['path',{d:'m53 4 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z',fill:'#fff9da'}]
    ]:[
      ['circle',{cx:45,cy:17,r:7,fill:'#ffe6a2'}],['path',{d:'M1 39 18 17 33 36 43 25 64 43V64H0Z',fill:'#48a99a'}],['path',{d:'m12 26 6-9 8 10-7-3Z',fill:'#d5f4e9'}],['path',{d:'M36 30c-22 9 22 13 0 22-9 4-7 8-2 12h18c-20-14 15-14-2-24-7-4-19-5-14-10Z',fill:'#ecfff7'}],['path',{d:'M39 33c-10 5 12 7 7 13',stroke:'#85d4d0','stroke-width':2,fill:'none','stroke-linecap':'round'}]
    ];
    for(const [tag,attrs]of shapes){const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attrs))node.setAttribute(k,v);svg.append(node);}n.append(svg);n.setAttribute('role','img');n.setAttribute('aria-label',person+' 的'+({Rummy:'暖橘狐狸',Nicy:'星空猫咪',River:'山间溪流'}[person])+'头像');return n;
  }
  function identityChoices(){const field=$('co-id-choices');field.querySelectorAll('label').forEach(n=>n.remove());for(const person of PEOPLE){const label=el('label','co-id-option'),radio=document.createElement('input'),card=el('span','co-person-choice');radio.type='radio';radio.name='co-person';radio.value=person;radio.required=true;radio.checked=S.author===person;card.append(avatar(person),el('strong','',person),el('span','co-person-check','✓'));label.append(radio,card);field.append(label);}}
  function profile() { $('co-profile-avatar').replaceChildren(avatar(S.author||'访客')); $('co-author-name').textContent=S.author||'设置你的协作 ID'; $('co-author-info').textContent=S.author?'后续留言与修改将沿用这个 ID':'首次提交时填写一次，本设备记住'; }
  function safeHTML(html) {
    const fragment=DOMPurify.sanitize(html,{RETURN_DOM_FRAGMENT:true,ALLOWED_TAGS:['div','span','h1','h2','h3','h4','p','strong','b','em','i','u','s','sub','sup','br','hr','code','pre','table','thead','tbody','tr','th','td','ul','ol','li','blockquote','button'],ALLOWED_ATTR:['class','style','title','type','data-action','data-page','id','colspan','rowspan'],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false});
    const styles=new Set(['color','background','background-color','font-size','font-weight','font-family','line-height','text-align','text-decoration','white-space','width','max-width','min-width','height','margin','margin-top','margin-bottom','margin-left','margin-right','padding','padding-top','padding-bottom','border','border-top','border-bottom','border-radius','display','flex-wrap','justify-content','align-items','gap','left']);
    fragment.querySelectorAll('[style]').forEach(node=>{for(const name of [...node.style])if(!styles.has(name)||!(/^[#(),.%\w\s:+-]+$/).test(node.style.getPropertyValue(name)))node.style.removeProperty(name);});
    fragment.querySelectorAll('[id]').forEach(node=>{if(!['raw-dossier','agent-copy-zone','copy-btn'].includes(node.id))node.removeAttribute('id');});
    return fragment;
  }
  async function api(path, options={}) {
    const response=await fetch(API+path,{method:options.data?'POST':'GET',headers:{'X-Collaboration-Key':S.key,'X-Collaboration-Client':S.client,...(options.data?{'Content-Type':'application/json'}:{})},...(options.data?{body:JSON.stringify(options.data)}:{}),cache:'no-store',signal:AbortSignal.timeout(45000)});
    if(!response.ok){let data;try{data=await response.json();}catch{}const error=new Error(data?.error||'云端暂时未能完成操作，请保留草稿后重试。');error.status=response.status;throw error;}
    return options.blob?response.blob():response.json();
  }
  function applyPage(page) { $('page-'+page.page).replaceChildren(safeHTML(page.html));S.rendered[page.page]=page.ref; }
  async function refresh({quiet=false}={}) {
    if(!S.key){status('阅读模式');return;}
    if(!quiet)status('正在同步…');
    try {
      const data=await api('/state');S.data=data;
      if(S.restoredDraft){const d=S.restoredDraft;S.reply=data.comments.find(c=>c.id===d.reply)||null;S.commentEdit=data.comments.find(c=>c.id===d.editId)||null;if(S.commentEdit&&d.editRef)S.commentEdit={...S.commentEdit,ref:d.editRef};S.restoredDraft=null;updateComposer();}
      for(const page of data.pages)if(S.editing?.page!==page.page&&S.rendered[page.page]!==page.ref&&!(S.inline&&(S.composePage??currentPage)===page.page))applyPage(page);
      if(S.anchor&&!S.anchor.pageRevision){const page=S.composePage??currentPage,map=A.index($('page-'+page)),match=A.locate(map.text,S.anchor,S.quote,S.rendered[page]);if(match)S.anchor={...S.anchor,start:match.start,end:match.end,pageRevision:S.rendered[page]};}
      status('已连接 · 全部留档','online');$('co-connect').hidden=true;$('co-edit').hidden=false;$('co-invite').hidden=false;
      $('co-count').textContent=String(data.comments.length);$('co-discuss-tab').textContent='讨论 '+data.comments.length;
      renderAnnotations();updateContext(); if(S.opened)renderPanel(); checkDraft();
    }catch(error){status('同步未完成','error');if(!quiet)toast(error.message);if(error.status===401){$('co-connect').hidden=false;$('co-connect').textContent='重新连接';}}
  }
  function requireAccess() { if(S.data)return true; $('co-access-dialog').showModal();return false; }
  async function ensureIdentity() {
    if(PEOPLE.includes(S.author))return true;
    identityChoices();$('co-id-error').textContent='';$('co-id-dialog').showModal();
    return new Promise(resolve=>{S.identityResolve=resolve;});
  }
  function updateContext() { $('co-context').textContent='第 '+(currentPage+1)+' 页 · '+LABELS[currentPage]; }
  function showPanel(tab='comments') {
    closeInline();hideHover();
    S.panel=tab;S.opened=true;$('co-backdrop').hidden=false;$('co-drawer').hidden=false;$('co-dock').hidden=true;
    $('co-drawer').setAttribute('aria-hidden','false');document.body.style.overflow='hidden';updateContext();renderPanel();$('co-close').focus();
  }
  function hidePanel() { S.opened=false;$('co-backdrop').hidden=true;$('co-drawer').hidden=true;$('co-dock').hidden=false;$('co-drawer').setAttribute('aria-hidden','true');document.body.style.overflow='';$('co-dock').focus(); }
  function empty(title, detail, symbol='✧') { const n=el('div','co-empty');n.append(el('div','co-empty-symbol',symbol),el('strong','',title),el('span','',detail));return n; }
  function renderPanel() {
    $('co-discuss-tab').setAttribute('aria-selected',String(S.panel==='comments'));$('co-versions-tab').setAttribute('aria-selected',String(S.panel==='versions'));
    $('co-composer').hidden=S.panel!=='comments';$('co-filter').hidden=S.panel!=='comments';$('co-backup').hidden=S.panel!=='versions';
    if(S.panel==='comments')renderComments();else renderHistory();
  }
  function renderComments() {
    const feed=$('co-feed');feed.replaceChildren();
    if(!S.data){feed.append(empty('连接你的协作空间','使用邀请链接进入，即可查看讨论、留言和编辑。'));feed.append(action('进入协作',()=>{hidePanel();$('co-access-dialog').showModal();},'co-button primary'));return;}
    const comments=S.data.comments.filter(c=>$('co-scope').value==='all'||c.page===currentPage).sort((a,b)=>new Date(a.created)-new Date(b.created));
    if(!comments.length){feed.append(empty('把想法留在这一页','可以直接留言，也可以先在正文选中文字，再添加引用。','◌'));return;}
    const included=new Set();
    function add(comment,depth=0){if(included.has(comment.id))return;included.add(comment.id);feed.append(commentCard(comment,depth>0));for(const child of comments.filter(c=>c.parentId===comment.id))add(child,depth+1);}
    comments.filter(c=>!c.parentId||!comments.some(p=>p.id===c.parentId)).forEach(c=>add(c));comments.forEach(c=>add(c));
  }
  function commentCard(comment,reply) {
    const card=el('article','co-comment'+(reply?' reply':''));card.dataset.commentId=comment.id;
    const head=el('div','co-comment-head'),who=el('div','co-comment-meta');who.append(el('div','co-author',comment.author),el('div','co-time',time(comment.created)+' · 第 '+(comment.page+1)+' 页'));
    if(comment.mine)who.firstChild.append(el('span','co-tag','我'));if(reply){const parent=S.data.comments.find(c=>c.id===comment.parentId);if(parent)who.append(el('div','co-reply-to','回复 '+parent.author));}head.append(avatar(comment.author),who,copyButton(comment));card.append(head);
    if(comment.quote){const quote=el('blockquote','co-quote',comment.quote);card.append(quote);if(!reply)card.append(action(S.locations[comment.page]?.found.has(comment.id)?'↗ 定位原文':'原文已调整 · 引用仍保留',()=>locateComment(comment)));}card.append(el('div','co-body',comment.body));
    const actions=el('div','co-comment-actions');
    actions.append(action('回复',()=>beginReply(comment,true)));
    if(comment.mine)actions.append(action('编辑',()=>{stashDraft();S.commentEdit=comment;S.reply=null;S.pending=null;S.quote=comment.quote||'';S.anchor=comment.anchor||null;S.composePage=comment.page;$('co-comment-body').value=comment.body;updateComposer();$('co-comment-body').focus();}));
    if(comment.versions>1)actions.append(action(comment.versions+' 次修订',()=>showCommentHistory(comment)));
    card.append(actions);return card;
  }
  async function showCommentHistory(comment) {
    S.panel='versions';$('co-discuss-tab').setAttribute('aria-selected','false');$('co-versions-tab').setAttribute('aria-selected','true');$('co-composer').hidden=true;$('co-filter').hidden=true;$('co-backup').hidden=false;
    const feed=$('co-feed');feed.replaceChildren(el('div','co-context','正在读取留言修订…'));
    try{const data=await api('/history/comment/'+comment.id);feed.replaceChildren(action('← 返回讨论',()=>{S.panel='comments';renderPanel();}));for(const record of data.versions){const n=versionCard(record,false);n.append(el('div','co-version-content',record.body));feed.append(n);}}catch(error){feed.replaceChildren(empty('历史读取未完成',error.message));}
  }
  let historyRequest=0;
  async function renderHistory() {
    const request=++historyRequest,page=currentPage,feed=$('co-feed');feed.replaceChildren();
    if(!S.data){feed.append(empty('完整的版本足迹','进入协作后可以查看原始版本和每次修改。'));return;}
    feed.append(el('div','co-context','正在读取本页版本…'));
    try{const data=await api('/history/page/'+page);if(request!==historyRequest||S.panel!=='versions')return;feed.replaceChildren();for(const record of data.versions)feed.append(versionCard(record,true,page));}
    catch(error){if(request===historyRequest)feed.replaceChildren(empty('历史读取未完成',error.message));}
  }
  function versionCard(record,isPage,page) {
    const n=el('article','co-version'),title=el('div','co-version-top','版本 '+record.revision);
    if(isPage&&S.data.pages[page].ref===record.ref)title.append(el('span','co-tag','当前'));const head=el('div','co-version-head'),meta=el('div','co-comment-meta');meta.append(title,el('div','co-time',record.author+' · '+time(record.created)));head.append(meta);if(!isPage)head.append(copyButton(record));n.append(head);
    if(record.note)n.append(el('div','co-version-note',record.note));
    if(isPage){const buttons=el('div','co-version-actions');buttons.append(action('查看内容',()=>{let content=n.querySelector('.co-version-content');if(content){content.remove();return;}const temp=document.createElement('div');temp.append(safeHTML(record.html));content=el('div','co-version-content',temp.innerText||temp.textContent);n.append(content);}));if(record.ref!==S.data.pages[page].ref)buttons.append(action('恢复此版',()=>restoreVersion(record,page)));n.append(buttons);}
    return n;
  }
  async function restoreVersion(record,page) {
    if(S.editing){toast('请先保存或取消当前正文编辑。');return;}
    if(!await ensureIdentity())return;
    const message='将版本 '+record.revision+' 恢复为新的当前版本，现有版本会继续保留。';
    $('co-confirm-text').textContent=message;$('co-confirm-dialog').showModal();
    const accepted=await new Promise(resolve=>{const handler=()=>{$('co-confirm-dialog').removeEventListener('close',handler);resolve($('co-confirm-dialog').returnValue==='restore');};$('co-confirm-dialog').addEventListener('close',handler);});
    if(!accepted)return;
    try{await api('/pages',{data:{operationId:uuid(),page,baseRevision:S.data.pages[page].ref,html:record.html,restoreRef:record.ref,author:S.author,note:'由 '+S.author+' 恢复版本 '+record.revision}});await refresh();toast('已恢复为一个新版本，全部历史仍保留。');}catch(error){toast(error.message);}
  }
  function rootComment(comment){const seen=new Set();while(comment?.parentId&&!seen.has(comment.id)){seen.add(comment.id);const parent=S.data?.comments.find(c=>c.id===comment.parentId);if(!parent)break;comment=parent;}return comment;}
  function marksFor(id){return [...document.querySelectorAll('mark[data-co-annotation]')].filter(mark=>mark.dataset.coAnnotation.split(' ').includes(id));}
  function renderAnnotations(){
    const roots=(S.data?.comments||[]).filter(comment=>comment.quote&&(!comment.parentId||!S.data.comments.some(c=>c.id===comment.parentId)));
    for(let page=0;page<4;page++){
      if(S.editing?.page===page)continue;
      const items=roots.filter(c=>c.page===page);
      if(S.anchor&&S.quote&&!S.reply&&!S.commentEdit&&(S.composePage??currentPage)===page)items.push({id:'draft',anchor:S.anchor,quote:S.quote,draft:true});
      S.locations[page]=A.paint($('page-'+page),items,S.rendered[page]);
    }
    renderMargins();positionFloating();
  }
  function renderMargins(){
    const comments=[...(S.data?.comments||[])].sort((a,b)=>Number(b.page===currentPage)-Number(a.page===currentPage)||new Date(a.created)-new Date(b.created));
    document.body.classList.toggle('co-has-margin-notes',comments.length>0);
    for(const id of ['co-margin-left','co-margin-right','co-margin-mobile'])$(id).hidden=!comments.length;
    for(const id of ['co-margin-left-feed','co-margin-right-feed','co-margin-mobile-feed'])$(id).replaceChildren();
    $('co-margin-count').textContent=comments.length+' 条';$('co-margin-people').replaceChildren(...PEOPLE.map(avatar));
    for(const [index,comment]of comments.entries()){
      const target=innerWidth<1280?'co-margin-right-feed':index%2?'co-margin-right-feed':'co-margin-left-feed';
      $(target).append(marginCard(comment));$('co-margin-mobile-feed').append(marginCard(comment));
    }
    updateRailTop();
  }
  function marginCard(comment){
    const card=el('article','co-note-card'+(comment.parentId?' co-note-reply':''));card.setAttribute('role','group');card.setAttribute('aria-label',comment.author+' 的留言预览');card.dataset.commentId=comment.id;
    const head=el('div','co-comment-head'),who=el('div','co-comment-meta');who.append(el('div','co-author',comment.author),el('div','co-time',new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(comment.created))));head.append(avatar(comment.author),who,copyButton(comment));card.append(head);
    const open=()=>{const root=rootComment(comment);showHover([root.id],card.getBoundingClientRect(),true,card);};
    const view=action('查看 ↗',event=>{event.stopPropagation();open();},'co-button link co-note-open');view.setAttribute('aria-label','查看 '+comment.author+' 的评论');
    if(comment.quote)card.append(el('blockquote','co-note-quote',comment.quote));card.append(el('div','co-note-body',comment.body));const foot=el('div','co-note-foot');foot.append(el('span','','第 '+(comment.page+1)+' 页 · '+(comment.parentId?'回复':comment.quote?'选文批注':'留言')),view);card.append(foot);
    card.addEventListener('click',open);return card;
  }
  function updateRailTop(){const bottom=$('co-status').closest('.co-bar').getBoundingClientRect().bottom;document.documentElement.style.setProperty('--co-rail-top',Math.max(110,Math.min(285,bottom+18))+'px');}
  function positionPopup(node,rect){
    if(!rect||node.hidden)return;const width=node.offsetWidth,height=Math.min(node.offsetHeight,innerHeight-24),left=Math.max(12,Math.min(rect.left,innerWidth-width-12));let top=rect.bottom+12;
    if(node.classList.contains('co-hover-expanded')||node.classList.contains('co-inline-expanded')){node.style.left=Math.max(12,(innerWidth-width)/2)+'px';node.style.top=Math.max(12,(innerHeight-height)/2)+'px';return;}
    if(top+height>innerHeight-12)top=rect.top-height-12;
    node.style.left=left+'px';node.style.top=Math.max(12,Math.min(top,innerHeight-height-12))+'px';
  }
  function positionFloating(){
    if(S.inline){const marks=marksFor('draft'),mark=marks.at(-1);positionPopup($('co-inline'),mark?.getBoundingClientRect()||S.inlineRect);}
    if(!$('co-hover').hidden)positionPopup($('co-hover'),S.hoverTarget?.isConnected?S.hoverTarget.getBoundingClientRect():S.hoverRect);
  }
  function openInline(rect){
    if(S.opened)hidePanel();hideHover();S.inline=true;S.inlineRect=rect||S.inlineRect||{left:innerWidth/2-180,top:innerHeight/2,bottom:innerHeight/2};
    $('co-inline').classList.toggle('co-inline-expanded',!!S.reply);$('co-reply-context').hidden=!S.reply;$('co-reply-context').replaceChildren();
    if(S.reply){const head=el('div','co-comment-head'),who=el('div','co-comment-meta');who.append(el('div','co-author',S.reply.author),el('div','co-time','正在回复这条留言 · '+time(S.reply.created)));head.append(avatar(S.reply.author),who,copyButton(S.reply));$('co-reply-context').append(head,el('div','co-body',S.reply.body));}
    $('co-inline-title').textContent=S.reply?'回复 '+S.reply.author+' 的留言':'给这段文字留个想法';
    $('co-inline-slot').append($('co-composer'));$('co-composer').hidden=false;$('co-inline').hidden=false;
    updateComposer();requestAnimationFrame(()=>{positionFloating();$('co-comment-body').focus({preventScroll:true});});
  }
  function closeInline(){
    if(!S.inline)return;saveCommentDraft();S.inline=false;$('co-inline').hidden=true;$('co-composer-home').append($('co-composer'));$('co-composer').hidden=S.opened&&S.panel!=='comments';
    if(S.data&&!S.editing){for(const page of S.data.pages)if(S.rendered[page.page]!==page.ref)applyPage(page);renderAnnotations();}
  }
  function hideHover(){clearTimeout(hoverTimer);$('co-hover').hidden=true;$('co-hover').classList.remove('co-hover-expanded');S.hoverIds=[];S.hoverPinned=false;document.querySelectorAll('.co-highlight-active,.co-note-active').forEach(n=>n.classList.remove('co-highlight-active','co-note-active'));}
  function showHover(ids,rect,pinned=false,target=null){
    if(S.editing||S.inline||!S.data)return;clearTimeout(hoverTimer);
    const roots=[...new Set(ids.filter(id=>id!=='draft'))].map(id=>S.data.comments.find(c=>c.id===id)).filter(Boolean);if(!roots.length)return;
    const rootIds=new Set(roots.map(c=>c.id)),comments=S.data.comments.filter(c=>rootIds.has(rootComment(c)?.id));S.hoverIds=[...rootIds];S.hoverPinned=pinned;S.hoverTarget=target;S.hoverRect=rect;
    $('co-hover').classList.toggle('co-hover-expanded',pinned);
    $('co-hover-title').textContent=comments.length===1?'这段文字的批注':comments.length+' 条想法，围绕这段文字';$('co-hover-quote').textContent=[...new Set(roots.map(c=>c.quote).filter(Boolean))].join('\n');$('co-hover-quote').hidden=!$('co-hover-quote').textContent;
    const feed=$('co-hover-feed');feed.replaceChildren();for(const comment of comments){const card=el('article','co-hover-comment'+(comment.parentId?' co-hover-reply':'')),head=el('div','co-comment-head'),who=el('div','co-comment-meta');who.append(el('div','co-author',comment.author),el('div','co-time','第 '+(comment.page+1)+' 页 · '+time(comment.created)));if(comment.parentId){const parent=S.data.comments.find(c=>c.id===comment.parentId);if(parent)who.append(el('div','co-reply-to','回复 '+parent.author));}head.append(avatar(comment.author),who,copyButton(comment));card.append(head,el('div','co-body',comment.body));feed.append(card);}
    document.querySelectorAll('.co-highlight-active,.co-note-active').forEach(n=>n.classList.remove('co-highlight-active','co-note-active'));for(const id of rootIds)marksFor(id).forEach(mark=>mark.classList.add('co-highlight-active'));document.querySelectorAll('.co-note-card').forEach(card=>{if(comments.some(c=>c.id===card.dataset.commentId))card.classList.add('co-note-active');});
    $('co-hover').hidden=false;positionPopup($('co-hover'),rect);
  }
  function locateComment(comment){
    if(S.editing){toast('请先退出正文编辑，再定位引用。');return;}
    const root=rootComment(comment);if(S.opened)hidePanel();closeInline();if(currentPage!==root.page)goToPage(root.page);
    const mark=marksFor(root.id)[0];if(mark){mark.scrollIntoView({behavior:'smooth',block:'center',inline:'nearest'});showHover([root.id],mark.getBoundingClientRect(),true,mark);}else{showHover([root.id],{left:innerWidth/2-185,top:120,bottom:120},true);if(root.quote)toast('原文位置已调整，引用文字和讨论完整保留。');}
  }
  function beginReply(comment,inline=true){
    const root=rootComment(comment),mark=marksFor(root.id)[0],rect=mark?.getBoundingClientRect()||$('co-hover').getBoundingClientRect();stashDraft();resetCompose();S.reply=comment;S.composePage=comment.page;S.quote=root.quote||'';S.anchor=root.anchor||null;updateComposer();saveCommentDraft();renderAnnotations();
    if(inline){if(currentPage!==comment.page)goToPage(comment.page);openInline(rect);}else $('co-comment-body').focus();
  }
  function captureSelection(){
    if(S.editing||S.opened||S.busy||document.querySelector('dialog[open]'))return;
    const selection=getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount)return;const range=selection.getRangeAt(0),section=range.startContainer.parentElement?.closest('.deck-page');if(!section||!section.contains(range.endContainer))return;
    const page=Number(section.id.slice(5));let captured;try{captured=A.capture(section,range,S.rendered[page]);}catch(error){toast(error.message);return;}if(!captured)return;
    const rects=[...range.getClientRects()],rect=rects.at(-1)||range.getBoundingClientRect(),same=S.anchor&&S.composePage===page&&S.anchor.start===captured.anchor.start&&S.anchor.exact===captured.anchor.exact&&!S.reply&&!S.commentEdit;
    if(!same){stashDraft();resetCompose();S.quote=captured.quote;S.anchor=captured.anchor;S.composePage=page;}selection.removeAllRanges();saveCommentDraft();renderAnnotations();openInline(rect);
  }
  function currentDraft(){return {body:$('co-comment-body').value,quote:S.quote,anchor:S.anchor,reply:S.reply?.id||null,editId:S.commentEdit?.id||null,editRef:S.commentEdit?.ref||null,page:S.reply?.page??S.commentEdit?.page??S.composePage??currentPage,pending:S.pending};}
  function savedDrafts(){try{return JSON.parse(read('saved-drafts','[]'));}catch{return [];}}
  function stashDraft(){
    const draft=currentDraft();if(!draft.body.trim()&&!draft.pending)return;const drafts=savedDrafts(),fingerprint=JSON.stringify(draft);
    if(!drafts.some(d=>JSON.stringify(d.draft)===fingerprint)){drafts.unshift({id:uuid(),saved:new Date().toISOString(),draft});write('saved-drafts',JSON.stringify(drafts));}updateDraftButton();
  }
  function updateDraftButton(){const count=savedDrafts().length;$('co-drafts-button').hidden=!count;$('co-drafts-button').textContent='继续保留的草稿（'+count+'）';}
  function showDrafts(){
    const list=$('co-drafts-list');list.replaceChildren();for(const item of savedDrafts()){const button=action('',()=>{stashDraft();const draft=item.draft;resetCompose();$('co-comment-body').value=draft.body||'';S.quote=draft.quote||'';S.anchor=draft.anchor||null;S.composePage=draft.page;S.pending=draft.pending||null;S.reply=S.data?.comments.find(c=>c.id===draft.reply)||null;S.commentEdit=S.data?.comments.find(c=>c.id===draft.editId)||null;if(S.commentEdit&&draft.editRef)S.commentEdit={...S.commentEdit,ref:draft.editRef};$('co-drafts-dialog').close();saveCommentDraft();renderAnnotations();updateComposer();openInline();},'co-saved-draft');button.append(el('div','co-time',LABELS[item.draft.page]+' · '+time(item.saved)),el('div','co-body',item.draft.body));list.append(button);}$('co-drafts-dialog').showModal();
  }
  function commentDraftKey() { return 'comment-draft'; }
  function saveCommentDraft() {
    const draft=currentDraft();
    write(commentDraftKey(),JSON.stringify(draft));
  }
  function loadCommentDraft() { try{const d=JSON.parse(read(commentDraftKey(),'{}'));$('co-comment-body').value=d.body||'';S.quote=d.quote||'';S.anchor=d.anchor||null;if(d.body||d.pending||d.anchor){S.composePage=d.page??0;S.restoredDraft=d;}if(d.pending)S.pending=d.pending;}catch{} }
  function updateComposer() {
    $('co-compose-context').textContent=S.commentEdit?'编辑你的留言 · 保留原版':S.reply?'回复 '+S.reply.author:'留言 · '+LABELS[S.composePage??currentPage];
    $('co-compose-cancel').hidden=!(S.reply||S.commentEdit||S.quote);$('co-submit').textContent=S.commentEdit?'保存修订 ↗':'发表留言 ↗';
    $('co-quote-preview').hidden=!S.quote;$('co-quote-preview').textContent=S.quote;$('co-compose-author').textContent=S.author?'以 '+S.author+' 的 ID 发表':'首次发表时设置你的 ID';
    updateDraftButton();
  }
  function resetCompose() { S.reply=null;S.commentEdit=null;S.quote='';S.anchor=null;S.pending=null;S.composePage=null;$('co-comment-body').value='';remove(commentDraftKey());updateComposer(); }
  function cancelCompose(){stashDraft();resetCompose();closeInline();renderAnnotations();}
  async function submitComment() {
    if(S.busy||!requireAccess())return;
    const body=$('co-comment-body').value;if(!body.trim()){toast('先写下一点想法。');return;}
    if(!await ensureIdentity())return;
    const data={operationId:uuid(),id:S.commentEdit?.id||uuid(),page:S.reply?.page??S.commentEdit?.page??S.composePage??currentPage,body,quote:S.quote,...(S.anchor?{anchor:S.anchor}:{}),parentId:S.reply?.id||null,author:S.author,...(S.commentEdit?{baseRevision:S.commentEdit.ref}:{})};
    const path=S.commentEdit?'/comment-edit':'/comments';
    const comparable=d=>JSON.stringify({...d,operationId:null,id:S.commentEdit?d.id:null});
    if(S.pending?.path===path&&comparable(S.pending.data)===comparable(data))Object.assign(data,S.pending.data);
    S.pending={path,data};saveCommentDraft();S.busy=true;$('co-submit').disabled=true;$('co-compose-state').dataset.error='false';$('co-compose-state').textContent='正在保存到云端…';
    try { await api(path,{data});const inline=S.inline;resetCompose();closeInline();$('co-compose-state').textContent='已保存到云端，记录与修订完整保留。';await refresh({quiet:true});if(inline){const comment=S.data?.comments.find(c=>c.id===data.id);if(comment)locateComment(comment);} }
    catch(error){$('co-compose-state').dataset.error='true';$('co-compose-state').textContent=error.message;saveCommentDraft();toast(error.message);}
    finally{S.busy=false;$('co-submit').disabled=false;}
  }
  function draftKey(page) { return 'page-draft-'+page; }
  function checkDraft() { $('co-recover').hidden=!!S.editing||!read(draftKey(currentPage)); }
  function cleanEditorHTML() { const clone=$('page-'+S.editing.page).cloneNode(true);A.clear(clone);clone.removeAttribute('contenteditable');clone.querySelectorAll('[contenteditable]').forEach(n=>n.removeAttribute('contenteditable'));return clone.innerHTML; }
  function savePageDraft() {
    if(!S.editing)return;const html=cleanEditorHTML();
    const value={page:S.editing.page,baseRevision:S.editing.baseRevision,html,note:$('co-note').value,pending:S.editing.pending||null};
    write(draftKey(S.editing.page),JSON.stringify(value));$('co-local-state').textContent='本机草稿已保留 · 保存后同步给合作者';
  }
  async function startEditing(recover=false) {
    if(S.editing||!requireAccess()||!await ensureIdentity())return;
    closeInline();hideHover();
    const page=currentPage,section=$('page-'+page);let draft;
    if(recover){try{draft=JSON.parse(read(draftKey(page)));}catch{toast('草稿读取失败，请保留当前内容后重试。');return;}}
    S.editing={page,baseRevision:draft?.baseRevision||S.data.pages[page].ref,pending:draft?.pending||null};
    if(draft)section.replaceChildren(safeHTML(draft.html));
    A.clear(section);section.setAttribute('contenteditable','true');section.setAttribute('aria-label','编辑第 '+(page+1)+' 页正文');section.spellcheck=false;section.querySelectorAll('button').forEach(b=>b.setAttribute('contenteditable','false'));
    $('co-edit-tools').hidden=false;$('co-edit').hidden=true;$('co-recover').hidden=true;$('co-note').value=draft?.note||'';$('co-local-state').textContent='点击正文、表格或数据框，即可直接修改';
    if(S.opened)hidePanel();section.focus();toast(recover?'已恢复本机草稿。保存前可查看云端最新版本。':'已进入正文编辑。完成后点击“保存版本”。');
  }
  function leaveEditing() {
    if(!S.editing)return;const page=S.editing.page,section=$('page-'+page);section.removeAttribute('contenteditable');section.removeAttribute('aria-label');S.editing=null;$('co-edit-tools').hidden=true;$('co-edit').hidden=false;applyPage(S.data.pages[page]);renderAnnotations();checkDraft();
  }
  async function savePage() {
    if(!S.editing||S.busy)return;savePageDraft();
    const html=cleanEditorHTML(),note=$('co-note').value;
    const previous=S.editing.pending;
    const data=previous&&previous.html===html&&previous.note===note?previous:{operationId:uuid(),page:S.editing.page,baseRevision:S.editing.baseRevision,html,note,author:S.author};
    S.editing.pending=data;savePageDraft();S.busy=true;$('co-save').disabled=true;status('正在保存版本…');
    try{await api('/pages',{data});const page=S.editing.page;remove(draftKey(page));leaveEditing();await refresh();toast('版本已保存，合作者刷新后可见。原文和历次修改均已留档。');}
    catch(error){status('草稿已保留','error');toast(error.message);if(error.status===409){await refresh({quiet:true});$('co-local-state').textContent='有新版本：请复制需保留的改动，再退出编辑查看并合并。';}}
    finally{S.busy=false;$('co-save').disabled=false;}
  }
  async function download(path,name) {
    if(!requireAccess())return;
    try{const blob=await api(path,{blob:true}),link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),20000);toast('完整备份已准备下载。');}catch(error){toast(error.message);}
  }
  function bind() {
    $('co-dock').addEventListener('click',()=>showPanel());$('co-open').addEventListener('click',()=>showPanel());$('co-close').addEventListener('click',hidePanel);$('co-backdrop').addEventListener('click',hidePanel);
    $('co-discuss-tab').addEventListener('click',()=>{S.panel='comments';renderPanel();});$('co-versions-tab').addEventListener('click',()=>{S.panel='versions';renderPanel();});$('co-history').addEventListener('click',()=>showPanel('versions'));$('co-scope').addEventListener('change',renderComments);
    $('co-copy-close').addEventListener('click',()=>$('co-copy-dialog').close());
    $('co-connect').addEventListener('click',()=>$('co-access-dialog').showModal());$('co-access-form').addEventListener('submit',async event=>{event.preventDefault();let value=$('co-access-input').value.trim();try{if(value.includes('#'))value=new URLSearchParams(new URL(value).hash.slice(1)).get('collab')||'';}catch{}S.key=value;try{sessionStorage.setItem(NS+'key',value);}catch{}$('co-access-dialog').close();await refresh();});
    $('co-access-cancel').addEventListener('click',()=>$('co-access-dialog').close());
    $('co-id-form').addEventListener('submit',event=>{event.preventDefault();const name=$('co-id-choices').querySelector('input:checked')?.value;if(!PEOPLE.includes(name)){$('co-id-error').textContent='请选择 Rummy、Nicy 或 River。';return;}S.author=name;write('author',name);profile();updateComposer();$('co-id-dialog').close();S.identityResolve?.(true);S.identityResolve=null;});
    $('co-id-cancel').addEventListener('click',()=>$('co-id-dialog').close());$('co-id-dialog').addEventListener('close',()=>{S.identityResolve?.(false);S.identityResolve=null;});$('co-change-id').addEventListener('click',()=>{identityChoices();$('co-id-dialog').showModal();});
    $('co-invite').addEventListener('click',async()=>{const url=new URL(location.href);url.hash='collab='+S.key;try{await navigator.clipboard.writeText(url.href);toast('协作邀请链接已复制，可发给合作者。');}catch{toast('请复制地址栏中带 #collab= 的完整链接。');}});
    $('co-submit').addEventListener('click',submitComment);$('co-compose-cancel').addEventListener('click',cancelCompose);$('co-comment-body').addEventListener('input',()=>{S.composePage??=currentPage;S.pending=null;saveCommentDraft();updateComposer();$('co-compose-state').textContent='草稿已保留在本机';});$('co-refresh').addEventListener('click',()=>refresh());
    $('co-quote-selection').addEventListener('click',()=>{if(!S.quote){toast('先在正文中选中要讨论的文字，再打开留言。');return;}updateComposer();$('co-comment-body').focus();});
    $('co-inline-close').addEventListener('click',closeInline);$('co-hover-close').addEventListener('click',hideHover);
    $('co-hover-reply').addEventListener('click',()=>{const comment=S.data?.comments.find(c=>c.id===S.hoverIds[0]);if(comment)beginReply(comment,true);});
    $('co-hover-sidebar').addEventListener('click',()=>{const id=S.hoverIds[0],comment=S.data?.comments.find(c=>c.id===id);if(!comment)return;if(currentPage!==comment.page)goToPage(comment.page);showPanel();$('co-scope').value='page';renderComments();requestAnimationFrame(()=>[...$('co-feed').querySelectorAll('[data-comment-id]')].find(n=>n.dataset.commentId===id)?.scrollIntoView({block:'center'}));});
    $('co-drafts-button').addEventListener('click',showDrafts);$('co-drafts-close').addEventListener('click',()=>$('co-drafts-dialog').close());
    document.addEventListener('pointerdown',event=>{pointerSelecting=!!event.target.closest('.deck-page');clearTimeout(selectionTimer);if(S.inline&&!event.target.closest('.co-inline,dialog'))closeInline();if(!event.target.closest('.co-hover,mark[data-co-annotation],.co-note-card'))hideHover();});
    document.addEventListener('pointerup',()=>{const selected=pointerSelecting;pointerSelecting=false;if(selected){clearTimeout(selectionTimer);selectionTimer=setTimeout(captureSelection,40);}});
    document.addEventListener('selectionchange',()=>{if(pointerSelecting)return;clearTimeout(selectionTimer);selectionTimer=setTimeout(captureSelection,300);});
    document.addEventListener('keyup',event=>{if(event.key==='Shift')captureSelection();});
    document.addEventListener('mouseover',event=>{const mark=event.target.closest('mark[data-co-annotation]');if(!mark||pointerSelecting||S.inline||S.editing||S.hoverPinned)return;const ids=mark.dataset.coAnnotation.split(' ').filter(id=>id!=='draft');if(!ids.length)return;clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>showHover(ids,mark.getBoundingClientRect(),false,mark),100);});
    document.addEventListener('mouseout',event=>{if(!event.target.closest('mark[data-co-annotation]')||S.hoverPinned)return;if(event.relatedTarget?.closest('.co-hover'))return;clearTimeout(hoverTimer);hoverTimer=setTimeout(hideHover,220);});
    $('co-hover').addEventListener('mouseenter',()=>clearTimeout(hoverTimer));$('co-hover').addEventListener('mouseleave',()=>{if(!S.hoverPinned)hoverTimer=setTimeout(hideHover,220);});
    document.addEventListener('click',event=>{const mark=event.target.closest('mark[data-co-annotation]');if(!mark||S.inline||S.editing)return;const ids=mark.dataset.coAnnotation.split(' ').filter(id=>id!=='draft');if(ids.length){event.preventDefault();event.stopPropagation();showHover(ids,mark.getBoundingClientRect(),true,mark);}},true);
    document.addEventListener('focusin',event=>{const mark=event.target.closest('mark[data-co-annotation]');if(mark)showHover(mark.dataset.coAnnotation.split(' '),mark.getBoundingClientRect(),true,mark);});
    let layoutFrame;const layout=()=>{if(layoutFrame)return;layoutFrame=requestAnimationFrame(()=>{layoutFrame=null;updateRailTop();positionFloating();});};window.addEventListener('scroll',layout,{passive:true,capture:true});window.addEventListener('resize',()=>{renderMargins();layout();});
    $('co-edit').addEventListener('click',()=>startEditing());$('co-recover').addEventListener('click',()=>startEditing(true));$('co-save').addEventListener('click',savePage);$('co-cancel-edit').addEventListener('click',()=>{savePageDraft();leaveEditing();toast('已退出编辑，本机草稿仍保留。');});$('co-note').addEventListener('input',savePageDraft);
    document.querySelectorAll('.deck-page').forEach(section=>{section.addEventListener('input',()=>{if(!S.editing)return;clearTimeout(draftTimer);draftTimer=setTimeout(savePageDraft,300);});section.addEventListener('paste',event=>{if(!S.editing)return;event.preventDefault();document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));savePageDraft();});section.addEventListener('click',event=>{const handoff=event.target.closest('.co-handoff-copy');if(handoff){event.preventDefault();if(!S.editing){const source=handoff.closest('.co-handoff-card')?.querySelector('.co-handoff-source code');if(source)copyText(source.textContent,handoff,{success:'已复制完整转发说明，换行与缩进已保留。',title:'完整转发说明'});}return;}const button=event.target.closest('[data-action]');if(!button)return;if(S.editing){event.preventDefault();return;}const what=button.dataset.action;if(what==='page')goToPage(Number(button.dataset.page));if(what==='copy')copyRawDossier();if(what==='agent')scrollToAgentBox();});});
    $('co-export').addEventListener('click',()=>download('/export','PTQTP-完整协作备份.json'));$('co-original').addEventListener('click',()=>download('/original','PTQTP-原始简报.html'));
    window.addEventListener('beforeunload',event=>{if(S.editing){savePageDraft();event.preventDefault();event.returnValue='';}saveCommentDraft();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector('dialog[open]')){if(S.inline)closeInline();else if(!$('co-hover').hidden)hideHover();else if(S.opened)hidePanel();}if(event.key==='Tab'&&S.opened&&!document.querySelector('dialog[open]')){const items=[...$('co-drawer').querySelectorAll('button:not(:disabled),select,textarea,input')].filter(n=>n.getClientRects().length),first=items[0],last=items.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}if((event.ctrlKey||event.metaKey)&&event.key==='Enter'&&event.target===$('co-comment-body')){event.preventDefault();submitComment();}});
    const go=window.goToPage;window.goToPage=function(index){if(S.editing&&index!==currentPage){toast('请先保存版本或退出正文编辑。');return;}saveCommentDraft();closeInline();hideHover();go(index);updateContext();updateComposer();checkDraft();renderMargins();if(S.opened)renderPanel();};
  }
  profile();loadCommentDraft();updateComposer();bind();refresh();
  setInterval(()=>{if(S.key&&!S.busy&&!document.hidden)refresh({quiet:true});},60000);
})();
