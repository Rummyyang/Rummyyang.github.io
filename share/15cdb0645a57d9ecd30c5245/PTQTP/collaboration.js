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
  const S = {key, client, author:read('author'), data:null, editing:null, panel:'comments', opened:false, quote:'', reply:null, commentEdit:null, composePage:null, restoredDraft:null, pending:null, busy:false, identityResolve:null};
  const LABELS = ['总纲与 Agent 数据','DAC Rebuttal','新作 A · 推理停止','新作 B · 有限精度码本'];
  let toastTimer, draftTimer;
  function toast(message) { $('co-toast').textContent = message; $('co-toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('co-toast').hidden = true; }, 6500); }
  function status(text, state = '') { $('co-status').textContent = text; $('co-status').dataset.state = state; }
  function el(tag, cls, text) { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; }
  function action(text, callback, cls = 'co-button link') { const b=el('button',cls,text);b.type='button';b.addEventListener('click',callback);return b; }
  function time(value) { return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))+' 北京时间'; }
  function avatar(name) { const n=el('span','co-avatar',[...name].slice(0,2).join('').toUpperCase()); n.style.setProperty('--avatar-hue',String([...name].reduce((a,c)=>a+c.codePointAt(0),0)%360));return n; }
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
  function applyPage(page) { $('page-'+page.page).replaceChildren(safeHTML(page.html)); }
  async function refresh({quiet=false}={}) {
    if(!S.key){status('阅读模式');return;}
    if(!quiet)status('正在同步…');
    try {
      const data=await api('/state');S.data=data;
      if(S.restoredDraft){const d=S.restoredDraft;S.reply=data.comments.find(c=>c.id===d.reply)||null;S.commentEdit=data.comments.find(c=>c.id===d.editId)||null;if(S.commentEdit&&d.editRef)S.commentEdit={...S.commentEdit,ref:d.editRef};S.restoredDraft=null;updateComposer();}
      for(const page of data.pages)if(S.editing?.page!==page.page)applyPage(page);
      status('已连接 · 全部留档','online');$('co-connect').hidden=true;$('co-edit').hidden=false;$('co-invite').hidden=false;
      $('co-count').textContent=String(data.comments.length);$('co-discuss-tab').textContent='讨论 '+data.comments.length;
      updateContext(); if(S.opened)renderPanel(); checkDraft();
    }catch(error){status('同步未完成','error');if(!quiet)toast(error.message);if(error.status===401){$('co-connect').hidden=false;$('co-connect').textContent='重新连接';}}
  }
  function requireAccess() { if(S.data)return true; $('co-access-dialog').showModal();return false; }
  async function ensureIdentity() {
    if(S.author)return true;
    $('co-id-input').value='';$('co-id-error').textContent='';$('co-id-dialog').showModal();
    return new Promise(resolve=>{S.identityResolve=resolve;});
  }
  function updateContext() { $('co-context').textContent='第 '+(currentPage+1)+' 页 · '+LABELS[currentPage]; }
  function showPanel(tab='comments') {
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
    const head=el('div','co-comment-head'),who=el('div');who.append(el('div','co-author',comment.author),el('div','co-time',time(comment.created)+' · 第 '+(comment.page+1)+' 页'));
    if(comment.mine)who.firstChild.append(el('span','co-tag','我'));head.append(avatar(comment.author),who);card.append(head);
    if(comment.quote)card.append(el('blockquote','co-quote',comment.quote));card.append(el('div','co-body',comment.body));
    const actions=el('div','co-comment-actions');
    actions.append(action('回复',()=>{S.reply=comment;S.commentEdit=null;S.pending=null;updateComposer();$('co-comment-body').focus();}));
    if(comment.mine)actions.append(action('编辑',()=>{saveCommentDraft();S.commentEdit=comment;S.reply=null;S.pending=null;$('co-comment-body').value=comment.body;updateComposer();$('co-comment-body').focus();}));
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
    if(isPage&&S.data.pages[page].ref===record.ref)title.append(el('span','co-tag','当前'));n.append(title,el('div','co-time',record.author+' · '+time(record.created)));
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
  function commentDraftKey() { return 'comment-draft'; }
  function saveCommentDraft() {
    const draft={body:$('co-comment-body').value,quote:S.quote,reply:S.reply?.id||null,editId:S.commentEdit?.id||null,editRef:S.commentEdit?.ref||null,page:S.reply?.page??S.commentEdit?.page??S.composePage??currentPage,pending:S.pending};
    write(commentDraftKey(),JSON.stringify(draft));
  }
  function loadCommentDraft() { try{const d=JSON.parse(read(commentDraftKey(),'{}'));$('co-comment-body').value=d.body||'';S.quote=d.quote||'';if(d.body||d.pending){S.composePage=d.page??0;S.restoredDraft=d;}if(d.pending)S.pending=d.pending;}catch{} }
  function updateComposer() {
    $('co-compose-context').textContent=S.commentEdit?'编辑你的留言 · 保留原版':S.reply?'回复 '+S.reply.author:'留言 · '+LABELS[S.composePage??currentPage];
    $('co-compose-cancel').hidden=!(S.reply||S.commentEdit||S.quote);$('co-submit').textContent=S.commentEdit?'保存修订 ↗':'发表留言 ↗';
    $('co-quote-preview').hidden=!S.quote;$('co-quote-preview').textContent=S.quote;$('co-compose-author').textContent=S.author?'以 '+S.author+' 的 ID 发表':'首次发表时设置你的 ID';
  }
  function cancelCompose() { S.reply=null;S.commentEdit=null;S.quote='';S.pending=null;S.composePage=null;$('co-comment-body').value='';remove(commentDraftKey());updateComposer(); }
  async function submitComment() {
    if(S.busy||!requireAccess())return;
    const body=$('co-comment-body').value;if(!body.trim()){toast('先写下一点想法。');return;}
    if(!await ensureIdentity())return;
    const data={operationId:uuid(),id:S.commentEdit?.id||uuid(),page:S.reply?.page??S.commentEdit?.page??S.composePage??currentPage,body,quote:S.quote,parentId:S.reply?.id||null,author:S.author,...(S.commentEdit?{baseRevision:S.commentEdit.ref}:{})};
    const path=S.commentEdit?'/comment-edit':'/comments';
    const comparable=d=>JSON.stringify({...d,operationId:null,id:S.commentEdit?d.id:null});
    if(S.pending?.path===path&&comparable(S.pending.data)===comparable(data))Object.assign(data,S.pending.data);
    S.pending={path,data};saveCommentDraft();S.busy=true;$('co-submit').disabled=true;$('co-compose-state').dataset.error='false';$('co-compose-state').textContent='正在保存到云端…';
    try { await api(path,{data});cancelCompose();$('co-compose-state').textContent='已保存到云端，记录与修订完整保留。';await refresh({quiet:true}); }
    catch(error){$('co-compose-state').dataset.error='true';$('co-compose-state').textContent=error.message;saveCommentDraft();toast(error.message);}
    finally{S.busy=false;$('co-submit').disabled=false;}
  }
  function draftKey(page) { return 'page-draft-'+page; }
  function checkDraft() { $('co-recover').hidden=!!S.editing||!read(draftKey(currentPage)); }
  function cleanEditorHTML() { const clone=$('page-'+S.editing.page).cloneNode(true);clone.removeAttribute('contenteditable');clone.querySelectorAll('[contenteditable]').forEach(n=>n.removeAttribute('contenteditable'));return clone.innerHTML; }
  function savePageDraft() {
    if(!S.editing)return;const html=cleanEditorHTML();
    const value={page:S.editing.page,baseRevision:S.editing.baseRevision,html,note:$('co-note').value,pending:S.editing.pending||null};
    write(draftKey(S.editing.page),JSON.stringify(value));$('co-local-state').textContent='本机草稿已保留 · 保存后同步给合作者';
  }
  async function startEditing(recover=false) {
    if(S.editing||!requireAccess()||!await ensureIdentity())return;
    const page=currentPage,section=$('page-'+page);let draft;
    if(recover){try{draft=JSON.parse(read(draftKey(page)));}catch{toast('草稿读取失败，请保留当前内容后重试。');return;}}
    S.editing={page,baseRevision:draft?.baseRevision||S.data.pages[page].ref,pending:draft?.pending||null};
    if(draft)section.replaceChildren(safeHTML(draft.html));
    section.setAttribute('contenteditable','true');section.setAttribute('aria-label','编辑第 '+(page+1)+' 页正文');section.spellcheck=false;section.querySelectorAll('button').forEach(b=>b.setAttribute('contenteditable','false'));
    $('co-edit-tools').hidden=false;$('co-edit').hidden=true;$('co-recover').hidden=true;$('co-note').value=draft?.note||'';$('co-local-state').textContent='点击正文、表格或数据框，即可直接修改';
    if(S.opened)hidePanel();section.focus();toast(recover?'已恢复本机草稿。保存前可查看云端最新版本。':'已进入正文编辑。完成后点击“保存版本”。');
  }
  function leaveEditing() {
    if(!S.editing)return;const page=S.editing.page,section=$('page-'+page);section.removeAttribute('contenteditable');section.removeAttribute('aria-label');S.editing=null;$('co-edit-tools').hidden=true;$('co-edit').hidden=false;applyPage(S.data.pages[page]);checkDraft();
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
    $('co-connect').addEventListener('click',()=>$('co-access-dialog').showModal());$('co-access-form').addEventListener('submit',async event=>{event.preventDefault();let value=$('co-access-input').value.trim();try{if(value.includes('#'))value=new URLSearchParams(new URL(value).hash.slice(1)).get('collab')||'';}catch{}S.key=value;try{sessionStorage.setItem(NS+'key',value);}catch{}$('co-access-dialog').close();await refresh();});
    $('co-access-cancel').addEventListener('click',()=>$('co-access-dialog').close());
    $('co-id-form').addEventListener('submit',event=>{event.preventDefault();const name=$('co-id-input').value.trim();if(!name||name.length>40||/[\u0000-\u001f\u007f]/.test(name)){$('co-id-error').textContent='请输入 1–40 个可见字符。';return;}S.author=name;write('author',name);profile();updateComposer();$('co-id-dialog').close();S.identityResolve?.(true);S.identityResolve=null;});
    $('co-id-cancel').addEventListener('click',()=>$('co-id-dialog').close());$('co-id-dialog').addEventListener('close',()=>{S.identityResolve?.(false);S.identityResolve=null;});$('co-change-id').addEventListener('click',()=>{$('co-id-input').value=S.author;$('co-id-dialog').showModal();});
    $('co-invite').addEventListener('click',async()=>{const url=new URL(location.href);url.hash='collab='+S.key;try{await navigator.clipboard.writeText(url.href);toast('协作邀请链接已复制，可发给合作者。');}catch{toast('请复制地址栏中带 #collab= 的完整链接。');}});
    $('co-submit').addEventListener('click',submitComment);$('co-compose-cancel').addEventListener('click',cancelCompose);$('co-comment-body').addEventListener('input',()=>{S.composePage??=currentPage;S.pending=null;saveCommentDraft();updateComposer();$('co-compose-state').textContent='草稿已保留在本机';});$('co-refresh').addEventListener('click',()=>refresh());
    $('co-quote-selection').addEventListener('click',()=>{if(!S.quote){toast('先在正文中选中要讨论的文字，再打开留言。');return;}updateComposer();$('co-comment-body').focus();});
    document.addEventListener('selectionchange',()=>{const selection=getSelection(),anchor=selection?.anchorNode?.parentElement;if(selection&&!selection.isCollapsed&&anchor?.closest('.deck-page')){S.quote=selection.toString().slice(0,4000);S.composePage??=currentPage;updateComposer();}});
    $('co-edit').addEventListener('click',()=>startEditing());$('co-recover').addEventListener('click',()=>startEditing(true));$('co-save').addEventListener('click',savePage);$('co-cancel-edit').addEventListener('click',()=>{savePageDraft();leaveEditing();toast('已退出编辑，本机草稿仍保留。');});$('co-note').addEventListener('input',savePageDraft);
    document.querySelectorAll('.deck-page').forEach(section=>{section.addEventListener('input',()=>{if(!S.editing)return;clearTimeout(draftTimer);draftTimer=setTimeout(savePageDraft,300);});section.addEventListener('paste',event=>{if(!S.editing)return;event.preventDefault();document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));savePageDraft();});section.addEventListener('click',event=>{const button=event.target.closest('[data-action]');if(!button)return;if(S.editing){event.preventDefault();return;}const what=button.dataset.action;if(what==='page')goToPage(Number(button.dataset.page));if(what==='copy')copyRawDossier();if(what==='agent')scrollToAgentBox();});});
    $('co-export').addEventListener('click',()=>download('/export','PTQTP-完整协作备份.json'));$('co-original').addEventListener('click',()=>download('/original','PTQTP-原始简报.html'));
    window.addEventListener('beforeunload',event=>{if(S.editing){savePageDraft();event.preventDefault();event.returnValue='';}saveCommentDraft();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&S.opened&&!document.querySelector('dialog[open]'))hidePanel();if(event.key==='Tab'&&S.opened&&!document.querySelector('dialog[open]')){const items=[...$('co-drawer').querySelectorAll('button:not(:disabled),select,textarea,input')].filter(n=>n.getClientRects().length),first=items[0],last=items.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}if((event.ctrlKey||event.metaKey)&&event.key==='Enter'&&event.target===$('co-comment-body')){event.preventDefault();submitComment();}});
    const go=window.goToPage;window.goToPage=function(index){if(S.editing&&index!==currentPage){toast('请先保存版本或退出正文编辑。');return;}saveCommentDraft();go(index);updateContext();updateComposer();checkDraft();if(S.opened)renderPanel();};
  }
  profile();loadCommentDraft();updateComposer();bind();refresh();
  setInterval(()=>{if(S.key&&!S.busy&&!document.hidden)refresh({quiet:true});},60000);
})();
