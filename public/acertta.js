(() => {
  'use strict';
  const root=document.querySelector('[data-acertta-root]');
  if (!root) return;
  const csrf=root.dataset.csrf;
  const box=root.querySelector('[data-acertta-messages]');
  const input=root.querySelector('[data-acertta-input]');
  const send=root.querySelector('[data-acertta-send]');
  const error=root.querySelector('[data-acertta-error]');
  const threads=root.querySelector('[data-acertta-threads]');
  const form=root.querySelector('[data-acertta-compose]');
  let current=null, busy=false;
  // A altura real e calculada entre o cabecalho e a barra inferior, inclusive quando o teclado virtual abre.
  let resizeQueued=false;
  function fitMobileChat() {
    resizeQueued=false;
    const phone=document.documentElement.classList.contains('op-device-phone') || document.body.classList.contains('op-device-phone') || matchMedia('(max-width:720px)').matches;
    if(!phone){root.style.removeProperty('--acertta-mobile-height');root.classList.remove('ap-acertta-keyboard-open');return;}
    const vv=window.visualViewport;
    const viewBottom=vv?vv.height+vv.offsetTop:window.innerHeight;
    const keyboard=!!vv && vv.height<window.innerHeight*0.75;
    root.classList.toggle('ap-acertta-keyboard-open',keyboard);
    let bottom=viewBottom;
    const nav=document.querySelector('[data-op-bottom-nav]');
    if(nav && getComputedStyle(nav).display!=='none') {
      const r=nav.getBoundingClientRect();
      if(r.width>0&&r.top>root.getBoundingClientRect().top+100&&r.top<viewBottom+10)bottom=Math.min(bottom,r.top-5);
    }
    const top=Math.max(root.getBoundingClientRect().top,vv?vv.offsetTop:0);
    const h=Math.max(150,Math.floor(bottom-top-5));
    root.style.setProperty('--acertta-mobile-height',`${h}px`);
    if(busy && !userMovedDuringRequest){const loading=box.querySelector('.ap-acertta-message.ap-acertta-loading');if(loading)queueChatScroll(loading,'end');}
  }
  function scheduleFit(){if(!resizeQueued){resizeQueued=true;requestAnimationFrame(fitMobileChat);}}
  window.addEventListener('resize',scheduleFit,{passive:true});
  window.addEventListener('orientationchange',scheduleFit,{passive:true});
  window.visualViewport?.addEventListener('resize',scheduleFit,{passive:true});
  window.visualViewport?.addEventListener('scroll',scheduleFit,{passive:true});
  document.addEventListener('op:layout-change',scheduleFit);
  input.addEventListener('focus',scheduleFit);
  input.addEventListener('blur',scheduleFit);
  scheduleFit();

  const welcome=box.innerHTML;
  const showError=text=>{error.textContent=text||'';error.hidden=!text;};
  async function request(url,opts={}) {
    const response=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{'Accept':'application/json','X-Requested-With':'fetch',...(opts.body?{'Content-Type':'application/json'}:{})},...opts});
    if (response.status===401 || (response.redirected && /\/(login|lock)(?:[/?#]|$)/.test(new URL(response.url).pathname))) { window.location.href=response.redirected ? response.url : '/login';throw new Error('Sessão encerrada ou bloqueada'); }
    if (!(response.headers.get('content-type')||'').includes('application/json')) throw new Error('A página precisa ser atualizada antes de continuar.');
    const data=await response.json().catch(()=>({error:'Não foi possível atualizar a conversa.'}));
    if (!response.ok) throw new Error(data.error||'Não foi possível concluir a ação.');
    return data;
  }
  // Render a deliberately small subset of Markdown with DOM nodes. Model content
  // never passes through innerHTML, and external/unverified URLs stay plain text.
  const allowedLink=/^\/admin\?section=ai$|^\/(?:month|summary|cards-overview|analytics|detalhamento|bank-account)\/20\d{2}\/(?:[1-9]|1[0-2])$|^\/(?:geral|cards|people|pluggy|import|settings|acertta|admin)$/;
  function decodeText(value){
    // Decodifica apenas entidades NUMERICAS como texto, nunca como HTML.
    return String(value||'').replace(/&#(?:x([a-f0-9]{1,6})|([0-9]{1,7}));/gi,(_match,hex,dec)=>{
      const cp=parseInt(hex||dec,hex?16:10);
      return cp>=32 && cp<=0x10ffff && !(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):' ';
    }).replace(/&nbsp;/gi,' ').replace(/\\([*`\[\]\\])/g,'$1');
  }
  function renderInline(parent,value) {
    const text=decodeText(value);
    const pattern=/\[([^\]\n]{1,55})\]\((\/[^\s)]{1,110})\)|\*\*([^\n]+?)\*\*|`([^`\n]+)`|\*([^*\n]+)\*/g;
    let index=0,m;
    while((m=pattern.exec(text))!==null) {
      if(m.index>index)parent.appendChild(document.createTextNode(text.slice(index,m.index)));
      if(m[1]!==undefined) {
        if(allowedLink.test(m[2])){
          const a=document.createElement('a');a.href=m[2];a.className='ap-acertta-deeplink';a.textContent=m[1];parent.appendChild(a);
        }else parent.appendChild(document.createTextNode(m[0]));
      }else{
        const tag=m[3]!==undefined?'strong':m[4]!==undefined?'code':'em';
        const el=document.createElement(tag);el.textContent=m[3]??m[4]??m[5];parent.appendChild(el);
      }
      index=m.index+m[0].length;
    }
    if(index<text.length)parent.appendChild(document.createTextNode(text.slice(index)));
  }
  function renderAnswer(element,content){
    const lines=String(content||'').replace(/\r\n?/g,'\n').split('\n');
    element.textContent='';
    let currentList=null;
    for(const rawLine of lines){
      const line=rawLine.trim();
      if(!line){currentList=null;continue;}
      const heading=line.match(/^#{1,3}\s+(.+)$/);
      if(heading){const h=document.createElement('h3');renderInline(h,heading[1]);element.appendChild(h);currentList=null;continue;}
      const bullet=line.match(/^[-*•]\s+(.+)$/);
      const numeric=line.match(/^\d+[.)]\s+(.+)$/);
      if(bullet||numeric){
        const tag=numeric?'ol':'ul';
        if(!currentList||currentList.tagName.toLowerCase()!==tag){currentList=document.createElement(tag);element.appendChild(currentList);}
        const li=document.createElement('li');renderInline(li,(bullet||numeric)[1]);currentList.appendChild(li);
        continue;
      }
      currentList=null;
      const quotation=line.match(/^>\s*(.+)$/);
      const paragraph=document.createElement(quotation?'blockquote':'p');
      renderInline(paragraph,quotation?quotation[1]:line);
      element.appendChild(paragraph);
    }
  }
  function message(role,content) {
    const el=document.createElement('div');
    el.className='ap-acertta-message';el.dataset.role=role;
    if (role==='assistant') renderAnswer(el,content);else el.textContent=String(content||'');
    if (box.querySelector('.ap-acertta-welcome')) box.textContent='';
    box.appendChild(el);queueChatScroll(el);
    return el;
  }
  // Rola somente a lista de mensagens, depois do conteudo ser renderizado.
  // O modo "answer" mostra o INICIO de uma resposta maior que a area visivel.
  let scrollFrame=0, userMovedDuringRequest=false;
  function scrollTargetForMessage(view, mode) {
    const maximum=Math.max(0, view.scrollHeight-view.viewportHeight);
    if(mode==='answer' && view.messageHeight>view.viewportHeight-24) {
      return Math.max(0,Math.min(maximum,view.scrollTop+view.messageTop-view.viewportTop-12));
    }
    return maximum;
  }
  function queueChatScroll(element,mode='end',force=false){
    if(!element || (!force && busy && userMovedDuringRequest))return;
    if(scrollFrame)cancelAnimationFrame(scrollFrame);
    scrollFrame=requestAnimationFrame(()=>{
      scrollFrame=0;
      if(!box.contains(element) || (!force && busy && userMovedDuringRequest))return;
      const viewport=box.getBoundingClientRect();
      const message=element.getBoundingClientRect();
      box.scrollTop=scrollTargetForMessage({
        scrollTop:box.scrollTop,scrollHeight:box.scrollHeight,
        viewportHeight:box.clientHeight,viewportTop:viewport.top,
        messageHeight:message.height,messageTop:message.top
      },mode);
    });
  }
  // Se a pessoa rolar a conversa enquanto o Gemini responde, nao tomar o controle.
  const markUserMoved=()=>{if(busy)userMovedDuringRequest=true;};
  box.addEventListener('wheel',markUserMoved,{passive:true});
  box.addEventListener('touchmove',markUserMoved,{passive:true});
  box.addEventListener('pointerdown',markUserMoved,{passive:true});
  box.addEventListener('keydown',e=>{
    if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key))markUserMoved();
  });
  // Mascote aprovado: animacao restrita ao estado de consulta; acessivel e sem
  // progresso ficticio. O estado parado e mostrado com reduced-motion.
  function renderConsulting(element){
    element.classList.add('ap-acertta-loading');
    element.setAttribute('role','status');
    element.setAttribute('aria-label','Acertta está consultando. Preparando sua resposta.');
    element.textContent='';
    const face=document.createElement('span');face.className='ap-acertta-loading-avatar';face.setAttribute('aria-hidden','true');
    const animated=document.createElement('img');animated.src='/acertta-consultando.gif?v=8.10.2';animated.alt='';animated.className='ap-acertta-loading-animated';animated.width=68;animated.height=68;
    const still=document.createElement('img');still.src='/acertta-rosto.png?v=8.10.2';still.alt='';still.className='ap-acertta-loading-still';still.width=68;still.height=68;
    face.append(animated,still);
    const label=document.createElement('span');label.className='ap-acertta-loading-copy';
    const heading=document.createElement('strong');heading.textContent='Acertta está consultando';
    const detail=document.createElement('span');detail.className='ap-acertta-loading-detail';detail.textContent='Preparando sua resposta';
    const dots=document.createElement('span');dots.className='ap-acertta-loading-dots';dots.setAttribute('aria-hidden','true');
    for(let i=0;i<3;i++)dots.appendChild(document.createElement('i'));
    detail.appendChild(dots);label.append(heading,detail);element.append(face,label);
  }
  function clearChat() {box.innerHTML=welcome;showError('');}
  function setActive() {threads.querySelectorAll('[data-acertta-thread]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.acerttaThread===current)));}
  async function refreshThreads() {
    const data=await request('/acertta/api/conversations');
    threads.textContent='';
    (data.threads||[]).forEach(t=>{
      const b=document.createElement('button');b.type='button';b.className='ap-acertta-thread';b.dataset.acerttaThread=t.id;b.textContent=t.title;threads.appendChild(b);
    });setActive();
  }
  async function loadThread(id) {
    if(busy) return;
    try {
      const data=await request(`/acertta/api/conversations/${encodeURIComponent(id)}`);
      current=id;box.textContent='';(data.messages||[]).forEach(m=>message(m.role,m.content));
      if(!(data.messages||[]).length)clearChat();setActive();showError('');
    } catch(e){showError(e.message);}
  }
  function newChat(){if(busy)return;current=null;clearChat();setActive();scheduleFit();input.focus();}
  root.querySelector('[data-acertta-new]').addEventListener('click',newChat);
  root.querySelector('[data-acertta-delete-current]').addEventListener('click',async()=>{
    if(busy||!current||!confirm('Apagar esta conversa com o Acertta?'))return;
    try{await request(`/acertta/api/conversations/${encodeURIComponent(current)}`,{method:'DELETE',body:JSON.stringify({_csrf:csrf})});newChat();await refreshThreads();}
    catch(e){showError(e.message);}
  });
  threads.addEventListener('click',e=>{const b=e.target.closest('[data-acertta-thread]');if(b)loadThread(b.dataset.acerttaThread);});
  root.querySelectorAll('[data-acertta-suggest]').forEach(b=>b.addEventListener('click',()=>{input.value=b.dataset.acerttaSuggest||'';input.focus();}));
  root.querySelector('[data-acertta-clear-all]').addEventListener('click',async()=>{
    if(busy||!confirm('Apagar todas as suas conversas com o Acertta? Essa ação não poderá ser desfeita.'))return;
    try {await request('/acertta/api/conversations',{method:'DELETE',body:JSON.stringify({_csrf:csrf})});newChat();await refreshThreads();}
    catch(e){showError(e.message);}
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const question=input.value.trim();if(!question||question.length>700)return;
    busy=true;userMovedDuringRequest=false;send.disabled=true;send.textContent='Respondendo...';showError('');
    const initial=current;
    const bubble=message('user',question);const loading=message('assistant','');renderConsulting(loading);queueChatScroll(loading,'end',true);input.value='';
    try{
      const result=await request('/acertta/api/ask',{method:'POST',body:JSON.stringify({_csrf:csrf,threadId:initial,message:question})});
      current=result.threadId;loading.classList.remove('ap-acertta-loading');loading.removeAttribute('role');loading.removeAttribute('aria-label');renderAnswer(loading,result.answer);queueChatScroll(loading,'answer');await refreshThreads();
    }catch(err){bubble.remove();loading.remove();input.value=question;showError(err.message);if(!box.querySelector('.ap-acertta-message'))clearChat();}
    finally{busy=false;send.disabled=false;send.textContent='Enviar';}
  });
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
})();
