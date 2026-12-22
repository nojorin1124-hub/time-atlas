import type {ActiveTimer} from '../types';
import {timerView} from './timerCommit';

type PiPWindow = Window & { document: Document };
let pipWindow: PiPWindow | null = null;
let timerHandle: number | null = null;
let snapshot: {timer: ActiveTimer|null; declaration:string} = {timer:null,declaration:''};

function fmt(sec:number){
  sec=Math.max(0,Math.floor(sec));
  const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;
  return h>0?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${m}:${String(s).padStart(2,'0')}`;
}
function view(t:ActiveTimer){const v=timerView(t,Date.now());return {label:v.name,value:fmt(v.seconds),sub:v.interval?'休憩':t.mode==='countup'?'経過時間':'残り時間',interval:v.interval};}
function render(){
  if(!pipWindow || pipWindow.closed || !snapshot.timer){stopLoop();return;}
  const d=pipWindow.document,t=snapshot.timer,v=view(t);
  const title=d.getElementById('ta-title'), path=d.getElementById('ta-path'), time=d.getElementById('ta-time'), sub=d.getElementById('ta-sub'), dec=d.getElementById('ta-dec');
  if(title) title.textContent=v.label;
  if(path) path.textContent=!v.interval&&t.classificationPath?.length?t.classificationPath.join(' › '):'';
  if(time) time.textContent=v.value;
  if(sub) sub.textContent=v.sub;
  if(dec){dec.textContent=snapshot.declaration?`🎯 ${snapshot.declaration}`:'';dec.style.display=snapshot.declaration?'block':'none';}
}
function stopLoop(){if(timerHandle!=null){window.clearInterval(timerHandle);timerHandle=null;}}
function startLoop(){stopLoop();render();timerHandle=window.setInterval(render,250);}
function fallback(){window.postMessage({source:'TIME_ATLAS_APP',type:'TA_OPEN_MINI'},'*');}

export async function openTopmostTimer(timer:ActiveTimer,declaration=''){
  snapshot={timer,declaration};
  if(timer.hidden){closeTopmostTimer();return false;}
  if(pipWindow && !pipWindow.closed){render();return true;}
  const api=(window as any).documentPictureInPicture;
  if(!api?.requestWindow){fallback();return false;}
  try{
    const w:PiPWindow=await api.requestWindow({width:360,height:205});
    pipWindow=w;
    const d=w.document;
    d.title='Time Atlas';
    d.head.innerHTML=`<meta charset="UTF-8"><style>
      *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;font-family:Inter,"Noto Sans JP",system-ui,sans-serif;background:#f7f8ff;color:#172033;overflow:hidden}
      .wrap{height:100%;padding:15px 18px;background:linear-gradient(145deg,#f8f9ff,#eef2ff);display:flex;flex-direction:column;justify-content:center}
      .brand{font-size:11px;font-weight:800;letter-spacing:.08em;color:#64748b;margin-bottom:5px}.top{display:flex;align-items:center;justify-content:space-between;gap:10px}
      #ta-title{font-size:17px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ta-path{font-size:12px;color:#667085;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:17px;margin-top:3px}
      #ta-time{font-size:40px;line-height:1.08;font-variant-numeric:tabular-nums;font-weight:800;letter-spacing:-.03em;margin-top:5px}#ta-sub{font-size:11px;color:#7b8498}
      #ta-dec{margin-top:9px;padding:7px 10px;border-radius:10px;background:#fff;border:1px solid #e4e8f3;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    </style>`;
    d.body.innerHTML='<div class="wrap"><div class="brand">TIME ATLAS</div><div class="top"><div id="ta-title"></div></div><div id="ta-path"></div><div id="ta-time"></div><div id="ta-sub"></div><div id="ta-dec"></div></div>';
    w.addEventListener('pagehide',()=>{pipWindow=null;stopLoop();});
    startLoop();
    return true;
  }catch(e){console.warn('Time Atlas: Picture-in-Picture unavailable',e);fallback();return false;}
}
export function updateTopmostTimer(timer:ActiveTimer|null,declaration=''){
  snapshot={timer,declaration};
  if(!timer||timer.hidden){closeTopmostTimer();return;}
  if(pipWindow&&!pipWindow.closed)render();
}
export function closeTopmostTimer(){snapshot={timer:null,declaration:''};stopLoop();if(pipWindow&&!pipWindow.closed)pipWindow.close();pipWindow=null;}
export function hasTopmostTimer(){return !!pipWindow&&!pipWindow.closed;}
