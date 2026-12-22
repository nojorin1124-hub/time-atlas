const defaults = {
  rules: [
    {host:'youtube.com', mode:'always', zoneIds:[]},
    {host:'x.com', mode:'zones', zoneIds:['study','school']}
  ],
  activeTimer: null,
  freeDeclaration: ''
};

let miniWindowId = null;
let miniWindowCreating = false;

async function broadcast(){
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id) chrome.tabs.sendMessage(t.id,{type:'TA_STATE_CHANGED'}).catch(()=>{});
  }
  chrome.runtime.sendMessage({type:'TA_MINI_STATE_CHANGED'}).catch(()=>{});
}

async function requestAppState(){
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id) chrome.tabs.sendMessage(t.id,{type:'TA_REQUEST_APP_STATE'}).catch(()=>{});
  }
}

async function closeMiniWindow(){
  if (miniWindowId == null) return;
  const id = miniWindowId;
  miniWindowId = null;
  try { await chrome.windows.remove(id); } catch {}
}

async function ensureMiniWindow(){
  if (miniWindowCreating) return;
  const state = await chrome.storage.local.get(['activeTimer']);
  const timer = state.activeTimer;
  const shouldShow = !!timer && !timer.hidden;
  if (!shouldShow) {
    await closeMiniWindow();
    return;
  }

  if (miniWindowId != null) {
    try {
      const existing = await chrome.windows.get(miniWindowId);
      if (existing) return;
    } catch { miniWindowId = null; }
  }

  miniWindowCreating = true;
  try {
    const w = await chrome.windows.create({
      url: chrome.runtime.getURL('mini.html'),
      type: 'popup',
      width: 360,
      height: 190,
      focused: false
    });
    miniWindowId = w.id ?? null;
  } finally {
    miniWindowCreating = false;
  }
}

chrome.windows.onRemoved.addListener(id=>{
  if (id === miniWindowId) miniWindowId = null;
});

chrome.runtime.onInstalled.addListener(async()=>{
  const x = await chrome.storage.local.get(['rules']);
  if (!x.rules) await chrome.storage.local.set(defaults);
  await requestAppState();
  setTimeout(()=>ensureMiniWindow(),400);
});
chrome.runtime.onStartup.addListener(async()=>{
  await requestAppState();
  setTimeout(()=>ensureMiniWindow(),500);
});

chrome.runtime.onMessage.addListener((msg,sender,send)=>{
  if (msg.type==='TA_CLOSE_TAB' && sender.tab?.id) chrome.tabs.remove(sender.tab.id);
  if (msg.type==='TA_GET_STATE') chrome.storage.local.get(['rules','activeTimer','freeDeclaration']).then(send);
  if (msg.type==='TA_APP_STATE') {
    const p=msg.payload||{};
    chrome.storage.local.set({
      rules:p.siteRules||[],
      activeTimer:p.activeTimer||null,
      freeDeclaration:p.activeTimer?(p.freeDeclaration||''):''
    }).then(async()=>{
      await broadcast();
    });
  }
  if (msg.type==='TA_OPEN_MINI') ensureMiniWindow().then(()=>send({ok:true}));
  return true;
});
