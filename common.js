/* 前台與後台共用：讀取考試資料、台灣時間、瀏覽次數 */
(function(){
  const CFG = window.CLOCK_CONFIG || {};
  const qs = new URLSearchParams(location.search);
  const API = qs.get("api") || CFG.API_URL || "";
  const CACHE_KEY = "bz-clock-exams";

  function store(k, v){ try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch(e){ return null; } }

  /* 一律用台灣時間（UTC+8），不受電腦時區設定影響；offset 用來修正電腦時鐘誤差 */
  let offset = 0;
  function now(){ return new Date(Date.now() + offset); }
  function tw(d){ const t = new Date((d || now()).getTime() + 8*3600e3);
    return { y:t.getUTCFullYear(), m:t.getUTCMonth()+1, d:t.getUTCDate(), w:t.getUTCDay(),
             h:t.getUTCHours(), mi:t.getUTCMinutes(), s:t.getUTCSeconds(), ms:t.getUTCMilliseconds() }; }
  const pad = n => String(n).padStart(2, "0");
  function todayStr(d){ const t = tw(d); return `${t.y}-${pad(t.m)}-${pad(t.d)}`; }
  function secOfDay(d){ const t = tw(d); return t.h*3600 + t.mi*60 + t.s + t.ms/1000; }
  function toSec(hhmm){ const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ""); return m ? (+m[1])*3600 + (+m[2])*60 : NaN; }

  /* 用網站伺服器回應的 Date 標頭校正電腦時間（誤差超過 2 秒才修正） */
  async function syncTime(){
    if (!/^https?:/.test(location.protocol)) return;
    try {
      const t0 = Date.now();
      const r = await fetch(location.pathname + "?t=" + t0, { method:"HEAD", cache:"no-store" });
      const t1 = Date.now(); const h = r.headers.get("date"); if (!h) return;
      const server = Date.parse(h) + 500;               // Date 標頭只到秒，取中間值
      const diff = server - (t0 + t1) / 2;
      offset = Math.abs(diff) > 2000 ? diff : 0;
    } catch(e){}
  }

  function normalize(list){
    return (Array.isArray(list) ? list : []).map(x => ({
      date: String(x.date || "").slice(0,10), grade: String(x.grade || ""), period: String(x.period || "").trim(),
      subject: String(x.subject || "").trim(), start: String(x.start || "").slice(0,5), end: String(x.end || "").slice(0,5)
    })).filter(x => x.date && x.subject && toSec(x.start) < toSec(x.end))
       .sort((a,b) => a.date.localeCompare(b.date) || a.grade.localeCompare(b.grade) || toSec(a.start) - toSec(b.start));
  }

  async function loadExams(){
    if (!API) return { ok:false, exams:[], reason:"no-api" };
    try {
      const r = await fetch(API + (API.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache:"no-store" });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "讀取失敗");
      const exams = normalize(j.exams);
      store(CACHE_KEY, JSON.stringify(exams));
      return { ok:true, exams };
    } catch(e){
      let cached = []; try { cached = normalize(JSON.parse(store(CACHE_KEY) || "[]")); } catch(_){}
      return { ok:false, exams:cached, reason:"offline", error:String(e.message || e) };
    }
  }

  /* 寫入用 text/plain，避免 Apps Script 不支援的 CORS 預檢 */
  async function post(body){
    if (!API) throw new Error("還沒有設定資料庫網址（config.js 的 API_URL）");
    const r = await fetch(API, { method:"POST", body: JSON.stringify(body) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "儲存失敗");
    return j;
  }

  /* 瀏覽次數：跟 seer-q-gallery 一樣的免費計數服務，失敗就不顯示 */
  async function countViews(onValue){
    if (!/^https?:/.test(location.protocol) || /claude|anthropic/.test(location.hostname)) return;
    const NS = "ericson1617-beizheng-clock", KEY = "visits";
    const counters = [
      () => fetch(`https://abacus.jasoncameron.dev/hit/${NS}/${KEY}`).then(r=>r.json()).then(d=>d.value),
      () => fetch(`https://api.counterapi.dev/v1/${NS}/${KEY}/up`).then(r=>r.json()).then(d=>d.count),
    ];
    for (const hit of counters){
      try { const n = await hit(); if (Number.isFinite(n)) { onValue(n); return; } } catch(e){}
    }
  }

  const GRADES = { "7":"七年級", "8":"八年級", "9":"九年級" };
  window.BZ = { GRADES, API, now, tw, pad, todayStr, secOfDay, toSec, syncTime, loadExams, post, normalize, countViews, store, qs };
})();
