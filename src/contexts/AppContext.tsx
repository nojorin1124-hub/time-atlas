import {entertainmentCall,useEntertainment} from '../lib/entertainment';
import React,{createContext,useContext,useEffect,useMemo,useState,useRef} from 'react';
import {doc,getDocFromServer,onSnapshot,runTransaction} from 'firebase/firestore';
import {onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,sendPasswordResetEmail,User} from 'firebase/auth';
import {auth,db,firebaseReady} from '../lib/firebase';
import {initial,migrate} from '../lib/store';
import {jpDay} from '../lib/time';
import {createSyncGate,syncVersion} from '../lib/syncGate';
import {advance,startActivity,stopActivity,timerView} from '../lib/timerCommit';
import type {Persisted,ActiveTimer,Zone,ClassNode,SiteRule} from '../types';

const C=createContext<any>(null);
const clean=(x:Persisted)=>JSON.parse(JSON.stringify(x));

export function AppProvider({children}:{children:React.ReactNode}){
  const [data,setData]=useState<Persisted>(initial);
  const [user,setUser]=useState<User|null>(null);
  const availableSeconds=useEntertainment(user?.uid);
  const [authKnown,setAuthKnown]=useState(!firebaseReady);
  const [online,setOnline]=useState(navigator.onLine);
  const [syncError,setSyncError]=useState('');
  const [hasLoaded,setHasLoaded]=useState(false);
  const [today,setToday]=useState(jpDay());
  const refreshRef=useRef<()=>Promise<void>>(async()=>{});
  const sessionRef=useRef(0);
  const commitRef=useRef<(state:Persisted)=>void>(()=>{});
  const [cloudState,setCloudState]=useState<'checking'|'empty'|'synced'|'error'>('checking');

  useEffect(()=>{const a=()=>setOnline(true),b=()=>setOnline(false);addEventListener('online',a);addEventListener('offline',b);return()=>{removeEventListener('online',a);removeEventListener('offline',b)}},[]);
  useEffect(()=>{if(!auth)return;return onAuthStateChanged(auth,u=>{sessionRef.current++;setUser(u);setAuthKnown(true);setHasLoaded(false);setSyncError('');setData(initial);setCloudState(u?'checking':'empty')})},[]);

  // Firestore remains the only source of confirmed shared state. Reads never write.
  useEffect(()=>{
    if(!db||!user||user.uid==='demo')return;
    const ref=doc(db,'users',user.uid);
    let live=true, retry:number|undefined, failures=0;
    const gate=createSyncGate();
    let unsub:(()=>void)|undefined;
    const session=sessionRef.current;
    const valid=()=>live&&sessionRef.current===session;
    const publish=(raw:any,exists:boolean,source:'read'|'snapshot'|'commit')=>{
      if(!valid()||!gate.accept(syncVersion(raw),source))return;
      setHasLoaded(true);setSyncError('');
      if(exists){const fresh=migrate(raw);setData(old=>JSON.stringify(old)===JSON.stringify(fresh)?old:fresh);setCloudState('synced')}
      else{setData(initial);setCloudState('empty')}
    };
    commitRef.current=state=>publish(state,true,'commit');
    const refresh=async()=>{
      if(!valid())return;
      if(!navigator.onLine){setSyncError('オフラインです。通信が戻り次第、最新データを取得します。');setCloudState('error');return}
      const token=gate.beginRead();
      try{
        const snap=await getDocFromServer(ref);
        if(valid()&&gate.mayApplyRead(token)&&!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)publish(snap.data(),snap.exists(),'read');
      }catch(e){if(valid()&&gate.mayApplyRead(token)){console.error(e);setSyncError('サーバーから取得できません。自動で再試行します。');setCloudState('error')}}
    };
    refreshRef.current=refresh;
    const listen=()=>{
      if(!valid())return;
      unsub?.();
      unsub=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
        if(!valid()||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
        failures=0;publish(snap.data(),snap.exists(),'snapshot');
      },err=>{
        if(!valid())return;
        console.error(err);setSyncError('リアルタイム同期を再接続しています。');
        if(retry!==undefined)window.clearTimeout(retry);
        retry=window.setTimeout(()=>{listen();void refresh()},Math.min(30000,1000*2**Math.min(failures++,5)));
      });
    };
    const resume=()=>{if(document.visibilityState==='visible'){setToday(jpDay());void refresh()}};
    listen();void refresh();
    const tick=window.setInterval(resume,15000);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('focus',resume);window.addEventListener('pageshow',resume);window.addEventListener('online',resume);
    return()=>{live=false;unsub?.();if(retry!==undefined)window.clearTimeout(retry);window.clearInterval(tick);document.removeEventListener('visibilitychange',resume);window.removeEventListener('focus',resume);window.removeEventListener('pageshow',resume);window.removeEventListener('online',resume);refreshRef.current=async()=>{};commitRef.current=()=>{}};
  },[user]);
  useEffect(()=>{const id=window.setInterval(()=>setToday(jpDay()),15000);return()=>window.clearInterval(id)},[]);

  useEffect(()=>{const tick=()=>{const t=data.activeTimer;if(!t){document.title='無 — Time Atlas';return}const v=timerView(t,Date.now());const sec=Math.floor(v.seconds);const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),ss=sec%60;document.title=`${v.name} ${h?String(h).padStart(2,'0')+':':''}${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')} — Time Atlas`};tick();const id=setInterval(tick,1000);return()=>clearInterval(id)},[data.activeTimer]);

  // All changes are transactions against the latest server document; refresh after commit.
  const mutate=async(fn:(s:Persisted)=>Persisted)=>{
    if(user?.uid==='demo'){setData(s=>fn(s));return true}
    if(!db||!user)return false;
    const session=sessionRef.current;
    if(!navigator.onLine){setSyncError('オフラインのため保存できません。接続後に再度操作してください。');return false}
    const userRef=doc(db,'users',user.uid);
    try{
      const committed=await runTransaction(db,async tx=>{
        const snap=await tx.get(userRef);
        if(!snap.exists())throw new Error('Firestoreデータがありません');
        const current=migrate(snap.data());const next=fn(current);
        if(next===current)return null;
        const finalState={...next,_syncRevision:syncVersion(current)+1};
        tx.set(userRef,clean(finalState),{merge:false});return finalState;
      });
      // This is the transaction result after the Firestore server has acknowledged commit.
      // No optimistic/local-only changes; it is safe even if the mobile listener is late.
      if(committed&&session===sessionRef.current)commitRef.current(committed);
    }catch(e){console.error(e);if(session===sessionRef.current)setSyncError('保存できませんでした。通信を確認して再度操作してください。');return false}
    if(session===sessionRef.current)void refreshRef.current();
    return true;
  };
  // Reconcile only at boundaries. All writes remain transactions against the latest state.
  const autoMutation=useRef(mutate);autoMutation.current=mutate;
  useEffect(()=>{
    if(!hasLoaded||!online||!user||(user.uid!=='demo'&&cloudState==='empty'))return;
    let busy=false,stopped=false,lastAttempt=0;
    const tick=async()=>{const now=Date.now();if(data.activeTimer?.mode==='sns'){if(now>=data.activeTimer.startedAt+(data.activeTimer.snsStartBalance||0)*1000)void entertainmentCall('finishEntertainment',data.activeTimer.id).catch(console.error);return;}if(busy||stopped||now-lastAttempt<8000||advance(data,now)===data)return;busy=true;lastAttempt=now;try{await autoMutation.current(s=>advance(s,Date.now()))}finally{busy=false}};
    void tick();const interval=window.setInterval(()=>void tick(),1000);
    return()=>{stopped=true;window.clearInterval(interval)};
  },[data,hasLoaded,online,user,cloudState]);
  // Live notifications only; closing a browser cannot deliver Web Notification events.
  const phaseRef=useRef('');
  useEffect(()=>{const tick=()=>{const t=data.activeTimer;const v=t?timerView(t,Date.now()):null;const ended=t&&v&&!t.cycle&&t.mode!=='countup'&&v.seconds===0&&(!v.interval||t.mode==='countdown');const key=t&&v?`${t.id}:${ended?'end':`${v.cycle}:${v.interval}`}`:'';const before=phaseRef.current;phaseRef.current=key;if(t&&v&&before.startsWith(t.id+':')&&before!==key&&typeof Notification!=='undefined'&&Notification.permission==='granted'){try{new Notification(ended?'タイマー終了':v.interval?'インターバル開始':'勉強タイマー再開')}catch{}}};tick();const id=window.setInterval(tick,1000);return()=>window.clearInterval(id)},[data.activeTimer]);
  const createCloudData=async()=>{
    if(!db||!user||user.uid==='demo')return;
    const session=sessionRef.current;
    try{const ref=doc(db,'users',user.uid);await runTransaction(db,async tx=>{const snap=await tx.get(ref);if(!snap.exists())tx.set(ref,clean(initial))});if(session===sessionRef.current)await refreshRef.current()}
    catch(e){console.error(e);setSyncError('初期データの作成に失敗しました。')}
  };

  const extensionPayload=()=>({uid:user?.uid||'',activeTimer:data.activeTimer,freeDeclaration:data.activeTimer?(data.freeDeclaration||''):'',siteRules:data.siteRules,updatedAt:Date.now()});
  useEffect(()=>{if(!user||!hasLoaded)return;const payload=extensionPayload();try{localStorage.setItem('time-atlas-extension-state',JSON.stringify(payload))}catch{};window.postMessage({source:'TIME_ATLAS_APP',type:'TA_STATE',payload},'*')},[user,hasLoaded,data.activeTimer,data.freeDeclaration,data.siteRules]);
  useEffect(()=>{const onMsg=(e:MessageEvent)=>{if(e.source!==window||e.data?.source!=='TIME_ATLAS_EXTENSION'||e.data?.type!=='TA_REQUEST_STATE'||!user||!hasLoaded)return;const payload=extensionPayload();window.postMessage({source:'TIME_ATLAS_APP',type:'TA_STATE',payload},'*')};window.addEventListener('message',onMsg);return()=>window.removeEventListener('message',onMsg)},[user,hasLoaded,data.activeTimer,data.freeDeclaration,data.siteRules]);

  const day=today;const goals=data.goals[day]||[];
  const api=useMemo(()=>({data,user,availableSeconds,authKnown,online,firebaseReady,cloudState,hasLoaded,syncError,refresh:()=>refreshRef.current(),createCloudData,day,goals,
    login:(e:string,p:string)=>auth?signInWithEmailAndPassword(auth,e,p):Promise.reject(new Error('Firebase未設定')),
    register:async(e:string,p:string)=>{if(!auth)throw new Error('Firebase未設定');return createUserWithEmailAndPassword(auth,e,p)},
    logout:()=>auth?signOut(auth):Promise.resolve(),reset:(e:string)=>auth?sendPasswordResetEmail(auth,e):Promise.reject(new Error('Firebase未設定')),
    demo:()=>{setUser({uid:'demo',email:'demo@local'} as User);setData(initial);setHasLoaded(true);setCloudState('synced')},
    addGoal:(text:string)=>mutate(s=>s.goalClaims[day]?s:{...s,goals:{...s.goals,[day]:[...(s.goals[day]||[]),{id:crypto.randomUUID(),text,done:false}]}}),
    toggleGoal:(id:string)=>mutate(s=>s.goalClaims[day]?s:{...s,goals:{...s.goals,[day]:(s.goals[day]||[]).map(g=>g.id===id?{...g,done:!g.done}:g)}}),
    claimGoal:()=>mutate(s=>{const gs=s.goals[day]||[];if(!gs.length||!gs.every(g=>g.done)||s.goalClaims[day])return s;return {...s,goalClaims:{...s.goalClaims,[day]:true}}}),
    startTimer:(t:ActiveTimer)=>t.mode==='sns'?entertainmentCall('startEntertainment').catch(e=>{setSyncError(e.message);return false}):mutate(s=>startActivity(s,t,Date.now())),
    stopTimer:(id:string)=>data.activeTimer?.mode==='sns'?entertainmentCall('finishEntertainment',id).catch(e=>{setSyncError(e.message);return false}):mutate(s=>stopActivity(s,id,Date.now())),

    setDeclaration:(v:string)=>mutate(s=>s.activeTimer?{...s,freeDeclaration:v||''}:s),
    addZone:(z:Zone)=>mutate(s=>({...s,zones:[...s.zones,z]})),
    updateZone:(id:string,patch:Partial<Zone>)=>mutate(s=>({...s,zones:s.zones.map(z=>z.id===id?{...z,...patch,...(['無','インターバル','娯楽'].includes(z.name)?{name:z.name}:{})}:z)})),
    deleteZone:(id:string)=>mutate(s=>{if(['study','sns','sleep','__ta_idle','__ta_interval'].includes(id)||s.zones.some(z=>z.id===id&&['無','インターバル'].includes(z.name)))return s;return {...s,zones:s.zones.filter(z=>z.id!==id),classNodes:s.classNodes.filter(n=>n.zoneId!==id)}}),
    addClassNode:(n:ClassNode)=>mutate(s=>({...s,classNodes:[...s.classNodes,n]})),
    deleteClassNode:(id:string)=>mutate(s=>{const ids=new Set([id]);let changed=true;while(changed){changed=false;s.classNodes.forEach(n=>{if(n.parentId&&ids.has(n.parentId)&&!ids.has(n.id)){ids.add(n.id);changed=true}})}return {...s,classNodes:s.classNodes.filter(n=>!ids.has(n.id))}}),
    setSiteRules:(r:SiteRule[])=>mutate(s=>({...s,siteRules:r})),
    resetDemo:()=>{if(user?.uid==='demo')setData(initial)}
  }),[data,user,availableSeconds,authKnown,online,cloudState,hasLoaded,syncError,day,goals]);
  return <C.Provider value={api}>{children}</C.Provider>;
}
export const useApp=()=>useContext(C);
