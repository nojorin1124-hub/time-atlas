(()=>{
  if(window.top!==window)return;

  const pushAppState=()=>{
    try{
      const raw=localStorage.getItem('time-atlas-extension-state');
      if(raw)chrome.runtime.sendMessage({type:'TA_APP_STATE',payload:JSON.parse(raw)});
    }catch{}
  };

  window.addEventListener('message',e=>{
    if(e.source!==window||e.data?.source!=='TIME_ATLAS_APP')return;
    if(e.data?.type==='TA_STATE') chrome.runtime.sendMessage({type:'TA_APP_STATE',payload:e.data.payload});
    if(e.data?.type==='TA_OPEN_MINI') chrome.runtime.sendMessage({type:'TA_OPEN_MINI'});
  });
  window.postMessage({source:'TIME_ATLAS_EXTENSION',type:'TA_REQUEST_STATE'},'*');
  pushAppState();

  chrome.runtime.onMessage.addListener(msg=>{
    if(msg.type==='TA_STATE_CHANGED')render();
    if(msg.type==='TA_REQUEST_APP_STATE'){
      window.postMessage({source:'TIME_ATLAS_EXTENSION',type:'TA_REQUEST_STATE'},'*');
      pushAppState();
    }
  });

  let root=null;
  let siteDeclaration='';
  let collapsed=false;
  let lastRequired=false;
  let renderSequence=0;let draft='';
  const host=location.hostname.replace(/^www\./,'');
  const posKey='time-atlas-declaration-pos:'+host;
  function makeDraggable(el){
    const saved=JSON.parse(localStorage.getItem(posKey)||'null');
    if(saved){el.style.left=saved.x+'px';el.style.top=saved.y+'px';el.style.right='auto';el.style.bottom='auto'}
    let drag=null;
    const start=e=>{if(e.target.closest('button,textarea,input'))return;const r=el.getBoundingClientRect();drag={dx:e.clientX-r.left,dy:e.clientY-r.top};el.setPointerCapture?.(e.pointerId);e.preventDefault()};
    const move=e=>{if(!drag)return;const x=Math.max(0,Math.min(innerWidth-el.offsetWidth,e.clientX-drag.dx));const y=Math.max(0,Math.min(innerHeight-el.offsetHeight,e.clientY-drag.dy));el.style.left=x+'px';el.style.top=y+'px';el.style.right='auto';el.style.bottom='auto'};
    const end=()=>{if(!drag)return;const r=el.getBoundingClientRect();localStorage.setItem(posKey,JSON.stringify({x:Math.round(r.left),y:Math.round(r.top)}));drag=null};
    el.addEventListener('pointerdown',start);el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
  }
  const esc=x=>String(x||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  async function render(){
    const sequence=++renderSequence;
    const state=await chrome.runtime.sendMessage({type:'TA_GET_STATE'});
    if(sequence!==renderSequence||!state)return;
    const timer=state.activeTimer;
    const rule=(state.rules||[]).find(r=>host===r.host||host.endsWith('.'+r.host));
    const required=!!rule&&rule.mode!=='off'&&(rule.mode==='always'||(rule.mode==='zones'&&timer&&rule.zoneIds.includes(timer.zoneId)));

    if(required&&!lastRequired)collapsed=true;
    lastRequired=required;
    if(root){const input=root.querySelector('textarea');if(input)draft=input.value;root.remove()}
    root=null;

    if(!required&&!siteDeclaration)return;
    if(collapsed){
      root=document.createElement('div');root.id='time-atlas-extension';
      root.innerHTML='<button class="ta-tab" title="宣言を表示">🎯 宣言</button>';
      document.documentElement.appendChild(root);
      root.querySelector('button').onclick=()=>{collapsed=false;render()};return;
    }
    if(required&&!siteDeclaration){
      root=document.createElement('div');
      root.id='time-atlas-extension';
      root.innerHTML=`<div class="ta-modal"><button class="ta-minimize" title="折りたたむ">−</button><div class="ta-brand">Time Atlas</div><h3>このサイトを開いた目的を宣言してください</h3><p>${esc(host)}</p><textarea placeholder="例：数学の解説動画を見る"></textarea><button class="ta-submit">宣言する</button></div>`;
      document.documentElement.appendChild(root);
      makeDraggable(root.querySelector('.ta-modal'));
      root.querySelector('.ta-minimize').onclick=()=>{collapsed=true;render()};
      root.querySelector('textarea').value=draft;
      root.querySelector('.ta-submit').onclick=()=>{
        const v=root.querySelector('textarea').value.trim();
        if(v){siteDeclaration=v;draft='';collapsed=true;render();}
      };
      return;
    }

    // v5: 通常タイマーと自由宣言はページへ注入しない。
    // サイト規制に紐づく宣言だけ、このタブ上に残す。
    if(!siteDeclaration)return;
    root=document.createElement('div');
    root.id='time-atlas-extension';
    root.innerHTML=`<div class="ta-mini"><button class="ta-minimize" title="折りたたむ">−</button><small>Time Atlas / サイト宣言</small><b>🎯 ${esc(siteDeclaration)}</b><button class="ta-done">達成</button></div>`;
    document.documentElement.appendChild(root);
    makeDraggable(root.querySelector('.ta-mini'));
    root.querySelector('.ta-minimize').onclick=()=>{collapsed=true;render()};
    root.querySelector('.ta-done').onclick=()=>{
      root.innerHTML='<div class="ta-toast">✓ 宣言を達成しました。このタブを終了します。</div>';
      setTimeout(()=>chrome.runtime.sendMessage({type:'TA_CLOSE_TAB'}),450);
    };
  }
  render();
})();
