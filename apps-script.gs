/**
 * 北政國中考試時鐘：Google 試算表後端
 * 用法：在 Google 試算表選「擴充功能 → Apps Script」，把這整份貼上，
 *       改掉下面的密碼，再「部署 → 新增部署作業 → 網頁應用程式」
 *       （執行身分：我；誰可以存取：所有人），把拿到的網址交給網站。
 */
const ADMIN_PASSWORD = '請改成老師們的後台密碼';
const SHEET_NAME = '考程';
const HEADERS = ['日期', '節次', '科目', '開始', '結束'];
const TZ = 'Asia/Taipei';

function doGet() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('exams');
  if (hit) return out_(hit);
  const body = JSON.stringify({ ok: true, exams: readFrom_(daysAgo_(30)) });
  cache.put('exams', body, 60);           // 快取 60 秒，全校大屏同時讀也不怕
  return out_(body);
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: '資料格式錯誤' }); }
  if (String(req.password || '') !== ADMIN_PASSWORD) {
    Utilities.sleep(800);                 // 放慢亂猜密碼
    return json_({ ok: false, error: '密碼錯誤' });
  }
  if (req.action === 'check') return json_({ ok: true });
  if (req.action !== 'save') return json_({ ok: false, error: '不認得的動作' });

  const date = String(req.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json_({ ok: false, error: '日期格式錯誤' });
  const rows = (req.exams || []).map(x => [
    date, clean_(x.period, 20), clean_(x.subject, 30), time_(x.start), time_(x.end)
  ]).filter(r => r[2] && r[3] && r[4] && r[3] < r[4]);
  if (rows.length > 20) return json_({ ok: false, error: '一天最多 20 節' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    const all = sh.getDataRange().getValues().slice(1).map(normRow_)
      .filter(r => r[0] && r[0] !== date && r[0] >= daysAgo_(400));   // 一年多以前的自動清掉
    const merged = all.concat(rows).sort((a, b) => (a[0] + a[3]).localeCompare(b[0] + b[3]));
    sh.getRange(2, 1, Math.max(sh.getLastRow(), 1), HEADERS.length).clearContent();
    if (merged.length) sh.getRange(2, 1, merged.length, HEADERS.length).setValues(merged);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove('exams');
  return json_({ ok: true, exams: readFrom_(daysAgo_(30)) });
}

/* ---------- 小工具 ---------- */
function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) sh.appendRow(HEADERS);
  sh.getRange('A:E').setNumberFormat('@');  // 全部存成文字，避免被自動轉成日期/時間
  sh.setFrozenRows(1);
  return sh;
}
function readFrom_(fromDate) {
  return sheet_().getDataRange().getValues().slice(1).map(normRow_)
    .filter(r => r[0] && r[0] >= fromDate && r[2] && r[3] && r[4])
    .map(r => ({ date: r[0], period: r[1], subject: r[2], start: r[3], end: r[4] }));
}
/* 老師直接在試算表手打也能讀：日期可打 2026/12/3，時間可打 9:15 */
function normRow_(r) {
  return [date_(r[0]), String(r[1] || '').trim(), String(r[2] || '').trim(), time_(r[3]), time_(r[4])];
}
function date_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(String(v || '').trim());
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}
function time_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  const m = /^(\d{1,2})[:：](\d{2})/.exec(String(v || '').trim());
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}
function clean_(v, n) { return String(v || '').replace(/[\r\n\t]/g, ' ').replace(/^[=+\-@]+/, '').trim().slice(0, n); }
function daysAgo_(n) { return Utilities.formatDate(new Date(Date.now() - n * 864e5), TZ, 'yyyy-MM-dd'); }
function out_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON); }
function json_(o) { return out_(JSON.stringify(o)); }
