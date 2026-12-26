import {useEffect,useState} from 'react';
import {collection,query,orderBy,limit,onSnapshot} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {useApp} from '../contexts/AppContext';
import {fmt} from '../lib/time';
export default function AIPage(){
 const {user,availableSeconds}=useApp();
 const [grants,setGrants]=useState<any[]>([]),[error,setError]=useState('');
 useEffect(()=>{if(!db||!user||user.uid==='demo')return;
 return onSnapshot(query(collection(db,'entitlements',user.uid,'grants'),orderBy('createdAt','desc'),limit(30)),s=>{setGrants(s.docs.map(d=>d.data()));setError('')},()=>setError('付与履歴を読み込めません。連携設定を確認してください。'));
 },[user]);
 return <div className="page settings"><section className="card"><h1>AI連携</h1><p>AIは許可された連携を通じて生活記録と予定を参照できます。予定の登録は内容を確認してから依頼してください。</p><p>娯楽時間の付与は AI 連携から申請します。開始時に付与残高を消費します。</p><h2>付与残高</h2><strong>{fmt(availableSeconds)}</strong><h2>接続設定</h2><p>管理者が Firebase Functions の TIME_ATLAS_AI_CONFIG と MCP クライアントの認証を設定してください。接続方法は AI-CONNECTION.md を参照してください。</p></section><section className="card"><h2>付与履歴</h2>{error&&<p role="alert">{error}</p>}{!grants.length&&<p>付与履歴はまだありません。</p>}{grants.map((g,i)=><article className="setting-row" key={g.requestId||i}><div><b>{fmt(g.seconds)}</b><span>{g.reason}</span><small>{new Date(g.createdAt).toLocaleString('ja-JP')}</small></div></article>)}</section></div>
}