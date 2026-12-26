import {onCall,onRequest,HttpsError} from 'firebase-functions/v2/https';
import {defineSecret} from 'firebase-functions/params';
import {initializeApp} from 'firebase-admin/app';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {timingSafeEqual,createHash} from 'node:crypto';
initializeApp();
const db=getFirestore();
const aiConfig=defineSecret('TIME_ATLAS_AI_CONFIG');
const MAX=86400;
const valid=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX;
const uidOf=req=>{if(!req.auth)throw new HttpsError('unauthenticated','ログインしてください');return req.auth.uid};
const entitlement=uid=>db.doc('entitlements/'+uid);
const user=uid=>db.doc('users/'+uid);
export const startEntertainment=onCall(async req=>{
 const uid=uidOf(req);
 return db.runTransaction(async tx=>{
  const [u,e]=await Promise.all([tx.get(user(uid)),tx.get(entitlement(uid))]);
  const state=u.data()||{}, balance=e.data()?.availableSeconds||0;
  if(state.activeTimer)throw new HttpsError('failed-precondition','現在の計測を終了してください');
  if(!valid(balance))throw new HttpsError('failed-precondition','AIからの付与が必要です');
  const now=Date.now(), id=crypto.randomUUID();
  const timer={id,zoneId:'sns',zoneName:'娯楽',zoneKind:'sns',mode:'sns',startedAt:now,snsStartBalance:balance};
  const records=[...(state.records||[])];
  if(Number.isFinite(state.idleSince)&&now>state.idleSince)records.push({id:'idle:'+state.idleSince,zoneId:'__ta_idle',zoneName:'無',zoneKind:'normal',startAt:state.idleSince,endAt:now,studySeconds:0,snsUsedSeconds:0});
  tx.set(user(uid),{activeTimer:timer,records,idleSince:FieldValue.delete(),snsBalance:0,freeDeclaration:'',_syncRevision:(state._syncRevision||0)+1},{merge:true});
  tx.set(entitlement(uid),{availableSeconds:0},{merge:true});
  return {ok:true};
 });
});
export const finishEntertainment=onCall(async req=>{
 const uid=uidOf(req);
 return db.runTransaction(async tx=>{
  const snap=await tx.get(user(uid)), state=snap.data(), t=state?.activeTimer;
  if(!t||t.mode!=='sns'||t.id!==req.data?.id)return {ok:false};
  const end=Math.min(Date.now(),t.startedAt+t.snsStartBalance*1000);
  const records=[...(state.records||[])];
  if(end>t.startedAt)records.push({id:t.id+':'+t.startedAt,zoneId:t.zoneId,zoneName:'娯楽',zoneKind:'sns',startAt:t.startedAt,endAt:end,studySeconds:0,snsUsedSeconds:(end-t.startedAt)/1000});
  tx.update(user(uid),{activeTimer:null,records,idleSince:end,snsBalance:0,freeDeclaration:'',_syncRevision:(state._syncRevision||0)+1});
  return {ok:true};
 });
});
const tools=[
 {name:'list_plans',description:'指定日の予定を取得します。',inputSchema:{type:'object',properties:{date:{type:'string'}},required:['date'],additionalProperties:false}},
 {name:'add_plan',description:'本人が確認した予定を登録します。',inputSchema:{type:'object',properties:{date:{type:'string'},minute:{type:'integer'},text:{type:'string'},requestId:{type:'string'}},required:['date','minute','text','requestId'],additionalProperties:false}},
 {name:'get_context',description:'生活記録と付与残高を取得します。',inputSchema:{type:'object',properties:{},additionalProperties:false}},
 {name:'grant_entertainment',description:'本人の申請を検討し、承認した娯楽時間を一度だけ追加します。',inputSchema:{type:'object',properties:{requestId:{type:'string'},seconds:{type:'integer',minimum:1,maximum:MAX},reason:{type:'string'}},required:['requestId','seconds','reason'],additionalProperties:false}}
];
const equal=(a,b)=>{const hash=s=>createHash('sha256').update(s).digest();return timingSafeEqual(hash(a),hash(b))};
export const aiBridge=onRequest({secrets:[aiConfig],cors:false},async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(req.method!=='POST'){res.status(405).end();return}
 let config;try{config=JSON.parse(aiConfig.value())}catch{res.status(503).json({error:'AI configuration missing'});return}
 const bearer=(req.get('authorization')||'').replace(/^Bearer /,'');
 if(!config.uid||typeof config.token!=='string'||config.token.length<32||!equal(bearer,config.token)){res.status(401).end();return}
 const {id,method,params}=req.body||{};
 const reply=result=>res.json({jsonrpc:'2.0',id:id??null,result});
 if(method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'Time Atlas',version:'1.0.0'}});
 if(method==='notifications/initialized'){res.status(202).end();return}
 if(method==='ping')return reply({});
 if(method==='tools/list')return reply({tools});
 if(method!=='tools/call')return res.json({jsonrpc:'2.0',id,error:{code:-32601,message:'Method not found'}});
 try{
  let data;
  if(params?.name==='list_plans'||params?.name==='add_plan'){
   const a=params.arguments||{};
   if(typeof a.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(a.date)||!Number.isFinite(Date.parse(a.date))||new Date(a.date).toISOString().slice(0,10)!==a.date)throw Error('日付が不正です');
   const ref=user(config.uid).collection('calendarDays').doc(a.date);
   if(params.name==='list_plans'){const d=(await ref.get()).data()||{};data=(d.notes||[]).filter(n=>n.kind==='plan')}
   else {
    if(!Number.isInteger(a.minute)||a.minute<0||a.minute>1439||typeof a.text!=='string'||!a.text.trim()||a.text.length>2000||typeof a.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(a.requestId))throw Error('予定の形式が不正です');
    data=await db.runTransaction(async tx=>{const snap=await tx.get(ref),d=snap.data()||{},notes=d.notes||[];const old=notes.find(n=>n.id==='ai-'+a.requestId);if(old){if(old.text!==a.text.trim()||old.minute!==a.minute)throw Error('申請IDが重複しています');return old}const note={id:'ai-'+a.requestId,minute:a.minute,kind:'plan',text:a.text.trim()};tx.set(ref,{notes:[...notes,note],_syncRevision:(d._syncRevision||0)+1},{merge:true});return note});
   }
  }else if(params?.name==='get_context'){ 
   const [u,e]=await Promise.all([user(config.uid).get(),entitlement(config.uid).get()]);
   const s=u.data()||{};
   data={date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'}),records:(s.records||[]).filter(r=>r.endAt>Date.now()-7*86400000),goals:s.goals||{},activeTimer:s.activeTimer||null,availableSeconds:e.data()?.availableSeconds||0};
  }else if(params?.name==='grant_entertainment'){
   const a=params.arguments||{};
   if(!valid(a.seconds)||typeof a.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(a.requestId)||typeof a.reason!=='string'||!a.reason.trim()||a.reason.length>1000)throw Error('引数が不正です');
   const ref=entitlement(config.uid), log=ref.collection('grants').doc(a.requestId);
   data=await db.runTransaction(async tx=>{
    const [e,l]=await Promise.all([tx.get(ref),tx.get(log)]);
    if(l.exists){const old=l.data();if(old.seconds!==a.seconds||old.reason!==a.reason)throw Error('申請IDが重複しています');return old}
    const available=(e.data()?.availableSeconds||0)+a.seconds;
    if(available>MAX)throw Error('残高上限を超えます');
    const entry={seconds:a.seconds,reason:a.reason,createdAt:Date.now(),requestId:a.requestId};
    tx.set(ref,{availableSeconds:available},{merge:true});tx.create(log,entry);return entry;
   });
  }else throw Error('許可されていない操作です');
  return reply({content:[{type:'text',text:JSON.stringify(data)}]});
 }catch(e){return reply({isError:true,content:[{type:'text',text:String(e.message)}]})}
});
