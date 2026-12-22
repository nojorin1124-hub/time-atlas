import {useEffect,useRef,useState} from 'react';
import {doc,getDocFromServer,onSnapshot,runTransaction} from 'firebase/firestore';
import {db} from './firebase';
import {createSyncGate,syncVersion} from './syncGate';
import type {TimeNote} from '../types';
import {useApp} from '../contexts/AppContext';
type DayData={diary:string;notes:TimeNote[];_syncRevision:number};
const empty:DayData={diary:'',notes:[],_syncRevision:0};
function parse(raw:any):DayData{return {diary:typeof raw?.diary==='string'?raw.diary:'',notes:Array.isArray(raw?.notes)?raw.notes:[],_syncRevision:syncVersion(raw)}}
const demoDays=new Map<string,DayData>();
export function useCalendarDay(day:string){
 const {user}=useApp();const uid:string|undefined=user?.uid;
 const key=`${uid||''}/${day}`;
 const [view,setView]=useState<{key:string;data:DayData;ready:boolean;error:string}>({key:'',data:empty,ready:false,error:''});
 const active=useRef<{key:string;commit:(data:DayData)=>void;refresh:()=>Promise<void> }|null>(null);
 useEffect(()=>{
   let alive=true;const gate=createSyncGate();let retry:number|undefined,unsub:(()=>void)|undefined;
   const apply=(data:DayData,source:'read'|'snapshot'|'commit')=>{if(alive&&gate.accept(data._syncRevision,source))setView({key,data,ready:true,error:''})};
   const error=(message:string)=>{if(alive)setView(old=>old.key===key?{...old,error:message}:{key,data:empty,ready:false,error:message})};
   if(uid==='demo'){setView({key,data:demoDays.get(day)||empty,ready:true,error:''});return}
   if(!db||!uid)return;
   const ref=doc(db,'users',uid,'calendarDays',day);
   const refresh=async()=>{if(!alive||!navigator.onLine)return;const token=gate.beginRead();try{const snap=await getDocFromServer(ref);if(alive&&gate.mayApplyRead(token)&&!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)apply(parse(snap.data()),'read')}catch(e){console.error(e);error('日記・メモを取得できません。通信またはFirestoreのアクセスルールを確認してください。')}};
   const listen=()=>{if(!alive)return;unsub?.();unsub=onSnapshot(ref,{includeMetadataChanges:true},snap=>{if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)apply(parse(snap.data()),'snapshot')},e=>{console.error(e);error('日記・メモの同期を再接続しています。');if(alive)retry=window.setTimeout(()=>{listen();void refresh()},10000)})};
   active.current={key,commit:data=>apply(data,'commit'),refresh};listen();void refresh();
   const resume=()=>{if(document.visibilityState==='visible')void refresh()};const tick=window.setInterval(resume,15000);
   document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);window.addEventListener('pageshow',resume);window.addEventListener('focus',resume);
   return()=>{alive=false;active.current=null;unsub?.();if(retry!==undefined)clearTimeout(retry);clearInterval(tick);document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);window.removeEventListener('pageshow',resume);window.removeEventListener('focus',resume)};
 },[key,uid,day]);
 const data=view.key===key?view.data:empty,ready=view.key===key&&view.ready,error=view.key===key?view.error:'';
 const mutate=async(fn:(d:DayData)=>DayData)=>{
   if(uid==='demo'){const next=fn(demoDays.get(day)||empty);demoDays.set(day,next);setView({key,data:next,ready:true,error:''});return true}
   if(!db||!uid||!ready||!navigator.onLine){setView(old=>({...old,error:'接続してから保存してください。'}));return false}
   try{const ref=doc(db,'users',uid,'calendarDays',day);const committed=await runTransaction(db,async tx=>{const snap=await tx.get(ref);const current=parse(snap.data());const next={...fn(current),_syncRevision:current._syncRevision+1};tx.set(ref,next);return next});if(active.current?.key===key){active.current.commit(committed);void active.current.refresh()}return true}
   catch(e){console.error(e);if(active.current?.key===key)setView(old=>({...old,error:'保存に失敗しました。通信とアクセスルールを確認してください。'}));return false}
 };
 return {data,ready,error,refresh:()=>active.current?.refresh(),saveDiary:(text:string)=>mutate(d=>({...d,diary:text})),saveNote:(n:TimeNote)=>mutate(d=>({...d,notes:[...d.notes.filter(x=>x.id!==n.id),n]})),deleteNote:(id:string)=>mutate(d=>({...d,notes:d.notes.filter(n=>n.id!==id)}))};
}
