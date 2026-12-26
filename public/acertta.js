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
  // Only a small set of verified, relative application routes can become links.
  // Everything else remains textContent, never innerHTML from model output.
  function renderAnswer(element, content) {
    const value=String(content||'');
    const links=/\[([^\]\n]{1,55})\]\((\/[^\s)]{1,110})\)/g;
    const allowed=/^\/(?:month|summary|cards-overview|analytics|detalhamento|bank-account)\/20\d{2}\/(?:[1-9]|1[0-2])$|^\/(?:geral|cards|people|pluggy|import|settings|acertta|admin)$/;
    let position=0,match;
    element.textContent='';
    while ((match=links.exec(value))) {
      element.appendChild(document.createTextNode(value.slice(position,match.index)));
      const url=match[2];
      if (allowed.test(url)) {
        const anchor=document.createElement('a');anchor.href=url;anchor.textContent=match[1];anchor.className='ap-acertta-deeplink';
        element.appendChild(anchor);
      } else element.appendChild(document.createTextNode(match[0]));
      position=match.index+match[0].length;
    }
    element.appendChild(document.createTextNode(value.slice(position)));
  }
  function message(role,content) {
    const el=document.createElement('div');
    el.className='ap-acertta-message';el.dataset.role=role;
    if (role==='assistant') renderAnswer(el,content);else el.textContent=String(content||'');
    if (box.querySelector('.ap-acertta-welcome')) box.textContent='';
    box.appendChild(el);box.scrollTop=box.scrollHeight;
    return el;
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
    if(busy||!current||!confirm('Apagar esta conversa com a Acertta?'))return;
    try{await request(`/acertta/api/conversations/${encodeURIComponent(current)}`,{method:'DELETE',body:JSON.stringify({_csrf:csrf})});newChat();await refreshThreads();}
    catch(e){showError(e.message);}
  });
  threads.addEventListener('click',e=>{const b=e.target.closest('[data-acertta-thread]');if(b)loadThread(b.dataset.acerttaThread);});
  root.querySelectorAll('[data-acertta-suggest]').forEach(b=>b.addEventListener('click',()=>{input.value=b.dataset.acerttaSuggest||'';input.focus();}));
  root.querySelector('[data-acertta-clear-all]').addEventListener('click',async()=>{
    if(busy||!confirm('Apagar todas as suas conversas com a Acertta? Essa ação não poderá ser desfeita.'))return;
    try {await request('/acertta/api/conversations',{method:'DELETE',body:JSON.stringify({_csrf:csrf})});newChat();await refreshThreads();}
    catch(e){showError(e.message);}
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const question=input.value.trim();if(!question||question.length>700)return;
    busy=true;send.disabled=true;send.textContent='Respondendo...';showError('');
    const initial=current;
    const bubble=message('user',question);const loading=message('assistant','Consultando...');input.value='';
    try{
      const result=await request('/acertta/api/ask',{method:'POST',body:JSON.stringify({_csrf:csrf,threadId:initial,message:question})});
      current=result.threadId;renderAnswer(loading,result.answer);await refreshThreads();
    }catch(err){bubble.remove();loading.remove();input.value=question;showError(err.message);if(!box.querySelector('.ap-acertta-message'))clearChat();}
    finally{busy=false;send.disabled=false;send.textContent='Enviar';}
  });
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
})();
