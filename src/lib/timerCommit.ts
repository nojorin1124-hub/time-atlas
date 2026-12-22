import type {ActiveTimer,Persisted,RecordItem,Zone} from '../types';
export const IDLE:Zone={id:'__ta_idle',name:'無',kind:'normal',color:'#8c929c',icon:'⚪'};
export const INTERVAL:Zone={id:'__ta_interval',name:'インターバル',kind:'normal',color:'#7895b8',icon:'☕'};
export function validDuration(seconds:number){return Number.isSafeInteger(seconds)&&seconds>0&&seconds<=86400;}
export function timerView(t:ActiveTimer,now:number){
  const elapsed=Math.max(0,(now-t.startedAt)/1000);
  if(t.mode==='sns')return {zoneId:t.zoneId,name:'娯楽',seconds:Math.max(0,(t.snsStartBalance||0)-elapsed),interval:false,cycle:1};
  if(t.mode==='countdown'&&(t.plannedSeconds||0)>0){const w=t.plannedSeconds!,i=w/5,period=w+i;
    const pos=t.cycle?elapsed%period:Math.min(elapsed,period),interval=pos>=w;
    return {zoneId:interval?INTERVAL.id:t.zoneId,name:interval?INTERVAL.name:t.zoneName,seconds:Math.max(0,(interval?period:w)-pos),interval,cycle:t.cycle?Math.floor(elapsed/period)+1:1};}
  return {zoneId:t.zoneId,name:t.zoneName,seconds:elapsed,interval:false,cycle:1};
}
function record(s:Persisted,t:ActiveTimer,startAt:number,endAt:number,interval=false):RecordItem{
  const seconds=(endAt-startAt)/1000;
  return {id:`${t.id}:${startAt}`,zoneId:interval?(s.zones.find(z=>z.name===INTERVAL.name)?.id||INTERVAL.id):t.zoneId,zoneName:interval?INTERVAL.name:t.mode==='sns'?'娯楽':t.zoneName,zoneKind:interval?'normal':t.zoneKind,startAt,endAt,studySeconds:!interval&&t.zoneKind==='study'?seconds:0,snsUsedSeconds:t.mode==='sns'?seconds:0,...(!interval&&t.nodeId?{nodeId:t.nodeId}:{}),...(!interval&&t.classificationPath?{classificationPath:t.classificationPath}:{})};
}
const midnightAfter=(at:number)=>Math.floor((at+9*3600000)/86400000)*86400000+86400000-9*3600000;
function idleRecord(s:Persisted,startAt:number,endAt:number):RecordItem{return {id:`idle:${startAt}`,zoneId:s.zones.find(z=>z.name===IDLE.name)?.id||IDLE.id,zoneName:IDLE.name,zoneKind:'normal',startAt,endAt,studySeconds:0,snsUsedSeconds:0};}
function append(s:Persisted,rows:RecordItem[]){if(!rows.length)return s.records;const ids=new Set(s.records.map(r=>r.id));return [...s.records,...rows.filter(r=>r.endAt>r.startAt&&!ids.has(r.id))];}
function idleUntil(s:Persisted,now:number,close:boolean):Persisted{
  let cursor=s.idleSince??now;const rows:RecordItem[]=[];
  // Persist completed days; the current open interval is represented by idleSince.
  while(midnightAfter(cursor)<=now){const end=midnightAfter(cursor);rows.push(idleRecord(s,cursor,end));cursor=end;}
  if(close&&now>cursor){rows.push(idleRecord(s,cursor,now));cursor=now;}
  if(!rows.length&&s.idleSince!==undefined)return s;
  return {...s,idleSince:cursor,records:append(s,rows)};
}
// Original start time remains stable; recordedThrough advances only after confirmed transactions.
function timerUntil(s:Persisted,now:number,stop:boolean):Persisted{
  const t=s.activeTimer;if(!t)return s;
  let cursor=t.recordedThrough??t.startedAt;const rows:RecordItem[]=[];let end=Math.max(cursor,now),finished=stop;
  if(t.mode==='sns'){const limit=t.startedAt+(t.snsStartBalance||0)*1000;end=Math.max(cursor,Math.min(end,limit));finished=stop||now>=limit;if(finished&&end>cursor)rows.push(record(s,t,cursor,end));}
  else if(t.mode==='countdown'&&(t.plannedSeconds||0)>0){
    const w=t.plannedSeconds!*1000,period=w+w/5,limit=t.startedAt+period;
    if(!t.cycle){end=Math.min(end,limit);finished=stop||now>=limit;}
    while(cursor<end){const offset=cursor-t.startedAt,k=Math.floor(offset/period),pos=offset-k*period,interval=pos>=w;
      const boundary=t.startedAt+k*period+(interval?period:w),next=Math.min(end,boundary);
      if(next<=cursor||(!finished&&next<boundary))break;
      rows.push(record(s,t,cursor,next,interval));cursor=next;
    }
  }else if(stop&&end>cursor)rows.push(record(s,t,cursor,end));
  if(finished){const next={...s,records:append(s,rows),activeTimer:null,freeDeclaration:'',idleSince:end,snsBalance:t.mode==='sns'?0:s.snsBalance};return idleUntil(next,Math.max(end,now),false);}
  if(!rows.length)return s;
  return {...s,records:append(s,rows),activeTimer:{...t,recordedThrough:cursor}};
}
export function advance(s:Persisted,now:number):Persisted{return s.activeTimer?timerUntil(s,now,false):idleUntil(s,now,false);}
export function startActivity(s:Persisted,t:ActiveTimer,now:number):Persisted{
  const current=advance(s,now);if(current.activeTimer)return current;
  if(t.mode==='sns'&&!validDuration(t.snsStartBalance||0))return current;
  now=Math.max(now,current.idleSince??now);
  const closed=idleUntil(current,now,true);
  const {idleSince:_,...rest}=closed;
  return {...rest,activeTimer:{...t,startedAt:now,...(t.mode==='countdown'&&t.zoneKind==='study'?{cycle:true}:{}),...(t.mode==='sns'?{zoneName:'娯楽'}:{})},snsBalance:t.mode==='sns'?t.snsStartBalance!:0,freeDeclaration:''};
}
export function stopActivity(s:Persisted,id:string,now:number):Persisted{return s.activeTimer?.id===id?timerUntil(s,now,true):s;}
export function changeEntertainment(s:Persisted,id:string,seconds:number,now:number):Persisted{
  const current=advance(s,now),t=current.activeTimer;
  if(t?.id!==id||t.mode!=='sns'||!validDuration(seconds))return current;
  return {...current,snsBalance:seconds,activeTimer:{...t,snsStartBalance:Math.max(0,(now-t.startedAt)/1000)+seconds}};
}
// Open idle is a persisted state, displayed as a provisional record until closed.
export function visibleRecords(s:Persisted,now:number):RecordItem[]{
  if(!s.activeTimer)return s.idleSince!==undefined&&now>s.idleSince?[...s.records,idleRecord(s,s.idleSince,now)]:s.records;
  const projected=timerUntil(s,now,true);return projected.idleSince!==undefined&&now>projected.idleSince?[...projected.records,idleRecord(projected,projected.idleSince,now)]:projected.records;
}
