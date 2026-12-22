import {useEffect,useState} from 'react';
import {doc,onSnapshot} from 'firebase/firestore';
import {getFunctions,httpsCallable} from 'firebase/functions';
import {app,db} from './firebase';
export function entertainmentCall(name:'startEntertainment'|'finishEntertainment',id?:string){
 if(!app)throw new Error('Firebase未設定');
 return httpsCallable(getFunctions(app),name)({id}).then(r=>(r.data as {ok:boolean}).ok);
}
export function useEntertainment(uid?:string){
 const [seconds,setSeconds]=useState(0);
 useEffect(()=>{
  setSeconds(0);
  if(!db||!uid||uid==='demo')return;
  return onSnapshot(doc(db,'entitlements',uid),s=>setSeconds(s.data()?.availableSeconds||0),()=>setSeconds(0));
 },[uid]);
 return seconds;
}
