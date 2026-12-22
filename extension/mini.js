let tickId=null;
const app=document.getElementById('app');
const esc=x=>String(x||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>`${Math.floor(s/3600)}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;

async function render(){
  const state=await chrome.runtime.sendMessage({type:'TA_GET_STATE'});
  const timer=state.activeTimer;
  const free=timer?(state.freeDeclaration||''):'';
  if(tickId){clearInterval(tickId);tickId=null;}
  if(!timer||timer.hidden){
    app.innerHTML='<div class="empty">タイマーは実行されていません</div>';
    return;
  }
  const path=[timer.zoneName,...(timer.classificationPath||[])].filter(Boolean).join(' › ');
  const mode=timer.mode==='countdown'?'カウントダウン':timer.mode==='sns'?'SNS':'カウントアップ';
  app.innerHTML=`<div class="top"><span class="brand">Time Atlas</span><span class="mode">${esc(mode)}</span></div><div class="path" title="${esc(path)}">${esc(path)}</div><div class="time" id="clock">0:00:00</div>${free?`<div class="declaration" title="${esc(free)}">📌 ${esc(free)}</div>`:''}`;
  const clock=document.getElementById('clock');
  const tick=()=>{
    let s=Math.max(0,Math.floor((Date.now()-timer.startedAt)/1000));
    if(timer.mode==='countdown')s=Math.max(0,(timer.plannedSeconds||0)-s);
    if(timer.mode==='sns')s=Math.max(0,(timer.snsStartBalance||0)-s);
    clock.textContent=fmt(s);
  };
  tick();tickId=setInterval(tick,1000);
}
chrome.runtime.onMessage.addListener(msg=>{if(msg.type==='TA_MINI_STATE_CHANGED')render()});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(changes.activeTimer||changes.freeDeclaration))render()});
render();
