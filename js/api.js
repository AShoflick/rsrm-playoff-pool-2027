// RSRM Playoff Pool: talks to the backend. The demo runs the backend's own code in this browser.
'use strict';
const isDemo = () => new URLSearchParams(location.search).has('demo');

const Demo = {base:null, games:[], seeds:{}, mem:{}};
function demoEnv() {
  const K = 'rsrm-demo-db';
  const seed = () => {
    const {picks, brackets, ...config} = Demo.base, db = {config};
    for (const r of [1, 2, 3]) for (const n in picks[r]) db[`sub|${r}|${n}`] = {approved:{picks:picks[r][n], bracket:r === 1 ? brackets[n] : null, at:0}, pending:null, note:null};
    return db;
  };
  const db = store.get(K) || seed(), save = () => store.set(K, db);
  return {noLock:true, now:() => Date.now(), all:() => JSON.parse(JSON.stringify(db)), defaults:() => ({}), oops:e => console.error(e),
    put(k, v) { db[k] = v; save(); }, del(k) { delete db[k]; save(); }, log() {},
    recall:k => Demo.mem[k], remember:(k, v) => { Demo.mem[k] = v; }, password:() => 'demo',
    hash:s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h.toString(36); },
    lock:f => f(), games:() => Demo.games, seeds:() => Demo.seeds};
}
const backendOn = () => isDemo() || !!BACKEND_URL;
async function api(op, data) {
  let out;
  if (isDemo()) out = JSON.parse(JSON.stringify(handle(demoEnv(), {op, ...data})));
  else {
    let r;
    try { r = await fetch(BACKEND_URL, {method:'POST', credentials:'omit', body:JSON.stringify({op, ...data})}); out = await r.json(); }
    catch (e) { console.error(e); throw new Error("Couldn't reach the pool. Nothing was sent. Check your connection and try again."); }
  }
  if (out.error) throw new Error(out.error);
  return out;
}
