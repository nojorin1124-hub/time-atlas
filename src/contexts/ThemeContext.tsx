import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
export type Theme={id:string;name:string;preview:string;accent:string;bg:string;art?:string;portrait?:string};
const builtins:Theme[]=[{id:'io',name:'Io Edition',preview:'/themes/io-bg.webp',accent:'#00dcd0',bg:'#032c40'},{id:'raeve',name:'RAEVE · Maeve',preview:'/themes/raeve-art-v21.webp',accent:'#fa3ad8',bg:'#140923'},{id:'default',name:'Time Atlas',preview:'',accent:'#3f8ff7',bg:'#edf5ff'},{id:'pastel',name:'Dreamscape · Pastel',preview:'/themes/pastel-art.webp',accent:'#b88ce8',bg:'#f9efff'}];
const KEY='ta-custom-themes-v1';const CHOICE='ta-theme-v1';
const get=(key:string,fallback:string)=>{try{return localStorage.getItem(key)||fallback}catch{return fallback}};
const isColor=(s:unknown):s is string=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s);
const isImage=(s:unknown):s is string=>typeof s==='string'&&(/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(s)||/^https:\/\//.test(s));
function loadCustom():Theme[]{try{return JSON.parse(get(KEY,'[]')).filter((t:Theme)=>t.id.startsWith('custom-')&&isColor(t.bg)&&isColor(t.accent)&&(!t.preview||isImage(t.preview))&&(!t.art||isImage(t.art))&&(!t.portrait||isImage(t.portrait)))}catch{return []}}
const C=createContext<{theme:Theme;themes:Theme[];choose:(id:string)=>void;importTheme:(file:File)=>Promise<void>;remove:(id:string)=>void}>({theme:builtins[0],themes:builtins,choose:()=>{},importTheme:async()=>{},remove:()=>{}});
export function ThemeProvider({children}:{children:ReactNode}){
 const [custom,setCustom]=useState<Theme[]>(loadCustom),[id,setId]=useState(()=>get(CHOICE,'io'));const themes=[...builtins,...custom],theme=themes.find(t=>t.id===id)||builtins[0];
 useEffect(()=>{document.documentElement.dataset.theme=theme.id.startsWith('custom-')?'custom':theme.id;const s=document.documentElement.style;s.setProperty('--custom-accent',theme.accent);s.setProperty('--custom-bg',theme.bg);s.setProperty('--custom-art',theme.art?`url(${JSON.stringify(theme.art)})`:'none');s.setProperty('--custom-portrait',theme.portrait?`url(${JSON.stringify(theme.portrait)})`:'none');try{localStorage.setItem(CHOICE,theme.id)}catch{}},[theme]);
 const importTheme=async(file:File)=>{if(file.size>3500000)throw new Error('テーマJSONは3.5MB以下にしてください');const raw=JSON.parse(await file.text());if(typeof raw.name!=='string'||!raw.name.trim()||!isColor(raw.accent)||!isColor(raw.bg))throw new Error('name、accent、bgを指定してください');for(const k of ['preview','art','portrait'])if(raw[k]&&!isImage(raw[k]))throw new Error('画像はHTTPS URLまたはPNG/JPEG/WebPデータURLにしてください');const t:Theme={id:'custom-'+crypto.randomUUID(),name:raw.name.slice(0,60),accent:raw.accent,bg:raw.bg,preview:raw.preview||raw.art||'',art:raw.art||'',portrait:raw.portrait||''};const next=[...custom,t];localStorage.setItem(KEY,JSON.stringify(next));setCustom(next);setId(t.id)};
 const remove=(rid:string)=>{const next=custom.filter(t=>t.id!==rid);localStorage.setItem(KEY,JSON.stringify(next));setCustom(next);if(id===rid)setId('io')};
 return <C.Provider value={{theme,themes,choose:setId,importTheme,remove}}>{children}</C.Provider>
}
export const useTheme=()=>useContext(C);
