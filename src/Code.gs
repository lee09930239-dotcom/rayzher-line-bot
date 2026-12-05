// RayZher LINE Bot 主程式（由 gas/Loader.gs 從 GitHub 載入）
// 功能：打任何字＝在公司知識庫（Notion 問卷資料庫）找關鍵字，回字卡。不用 AI。
// 每小時 syncIndex 把 Notion 複製成一張 Google Sheet 索引，搜尋只讀這張表（回覆快、不即時叫 Notion）。
// 指令碼屬性：LINE_TOKEN（必填）、NOTION_KEY（必填）、NOTION_DB（可不填，預設問卷資料庫）、INDEX_SHEET（setup 自動建）
var SERVER_VER = 'v0.1.0';
var DEFAULT_DB = '429b79df8eac8166a6f5c0fc4910d680';
var MAX_HITS = 10;

/* ---------- LINE 進來 ---------- */
function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (x) {}
  (body.events || []).forEach(function (ev) {
    try { handle_(ev); } catch (err) {
      console.log('處理失敗：' + (err && err.stack || err));
      if (ev.replyToken) reply_(ev.replyToken, [{ type: 'text', text: '⚠️ ' + (err && err.message || err) + '（' + SERVER_VER + '）' }]);
    }
  });
  return ContentService.createTextOutput('ok');
}

function handle_(ev) {
  if (ev.type === 'postback') {
    var m = /^full=(\d+)$/.exec(ev.postback.data || '');
    if (m) return reply_(ev.replyToken, [fullText_(Number(m[1]))]);
    return;
  }
  if (ev.type !== 'message' || ev.message.type !== 'text') return;
  var q = String(ev.message.text || '').trim();
  if (!q) return;
  if (q === '選單' || q === '?' || q === '？') return reply_(ev.replyToken, [{ type: 'text', text: '部門選單製作中，先直接打關鍵字搜尋，例如「ISO」「保險」「AFM」。' }]);
  if (q === '版本') return reply_(ev.replyToken, [{ type: 'text', text: 'RayZher LINE Bot ' + SERVER_VER + '\n索引筆數：' + rows_().length }]);
  reply_(ev.replyToken, [searchMsg_(q)]);
}

/* ---------- 搜尋 ---------- */
function norm_(s) { return String(s || '').normalize('NFKC').toLowerCase(); }

// rows: [[id, 題目, 答案, 分類, url, last_edited], ...]
function search_(rows, q) {
  var words = norm_(q).split(/\s+/).filter(String);
  var hits = [];
  rows.forEach(function (r, i) {
    var t = norm_(r[1]), a = norm_(r[2]);
    var ok = words.every(function (w) { return t.indexOf(w) >= 0 || a.indexOf(w) >= 0; });
    if (!ok) return;
    var score = words.filter(function (w) { return t.indexOf(w) >= 0; }).length;
    hits.push({ i: i, score: score });
  });
  hits.sort(function (x, y) { return y.score - x.score || x.i - y.i; });
  return hits.slice(0, MAX_HITS).map(function (h) { return h.i; });
}

function searchMsg_(q) {
  var rows = rows_();
  var idx = search_(rows, q);
  if (!idx.length) return { type: 'text', text: '找不到「' + q + '」，試試換個關鍵字，或打「選單」。' };
  var bubbles = idx.map(function (i) { return bubble_(rows[i], i); });
  return { type: 'flex', altText: '「' + q + '」找到 ' + idx.length + ' 筆', contents: { type: 'carousel', contents: bubbles } };
}

function cut_(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : (s || '（尚無答案）'); }

function bubble_(r, i) {
  return {
    type: 'bubble', size: 'kilo',
    body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: [
      { type: 'text', text: r[3] || '未分類', size: 'xs', color: '#888888' },
      { type: 'text', text: cut_(r[1], 60), weight: 'bold', size: 'md', wrap: true },
      { type: 'text', text: cut_(r[2], 80), size: 'sm', wrap: true, color: '#333333' }
    ] },
    footer: { type: 'box', layout: 'vertical', contents: [
      { type: 'button', style: 'link', height: 'sm', action: { type: 'postback', label: '看全文', data: 'full=' + i, displayText: '看全文：' + cut_(r[1], 20) } }
    ] }
  };
}

function fullText_(i) {
  var r = rows_()[i];
  if (!r) return { type: 'text', text: '這筆資料已更新，請重新搜尋一次。' };
  var t = '【' + (r[3] || '未分類') + '】' + r[1] + '\n\n' + (r[2] || '（尚無答案）');
  return { type: 'text', text: t.slice(0, 4900) };
}

/* ---------- 索引（Google Sheet） ---------- */
function prop_(k, d) { var v = PropertiesService.getScriptProperties().getProperty(k); return v ? String(v).trim() : (d || ''); }

function sheet_() {
  var id = prop_('INDEX_SHEET');
  if (!id) throw new Error('還沒建立索引，請先在 GAS 執行 setup');
  return SpreadsheetApp.openById(id).getSheets()[0];
}

function rows_() {
  var sh = sheet_(), n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, 6).getValues();
}

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!prop_('INDEX_SHEET')) {
    var ss = SpreadsheetApp.create('RayZherBot_索引');
    ss.getSheets()[0].getRange(1, 1, 1, 6).setValues([['id', '題目', '答案', '分類', 'url', 'last_edited']]);
    props.setProperty('INDEX_SHEET', ss.getId());
  }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncIndex') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncIndex').timeBased().everyHours(1).create();
  var n = syncIndex();
  console.log('OK：索引表 https://docs.google.com/spreadsheets/d/' + prop_('INDEX_SHEET') + ' ，' + n + ' 筆；每小時自動同步已設定。');
}

function notion_(path, body) {
  var r = UrlFetchApp.fetch('https://api.notion.com/v1/' + path, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('NOTION_KEY'), 'Notion-Version': '2022-06-28' },
    payload: JSON.stringify(body || {})
  });
  if (r.getResponseCode() !== 200) throw new Error('Notion ' + r.getResponseCode() + '：' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

function txt_(p) {
  if (!p) return '';
  if (p.type === 'title') return p.title.map(function (x) { return x.plain_text; }).join('');
  if (p.type === 'rich_text') return p.rich_text.map(function (x) { return x.plain_text; }).join('');
  if (p.type === 'select') return p.select ? p.select.name : '';
  return '';
}

function syncIndex() {
  var db = prop_('NOTION_DB', DEFAULT_DB), out = [], cur = null;
  for (var k = 0; k < 30; k++) {
    var r = notion_('databases/' + db + '/query', cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 });
    (r.results || []).forEach(function (pg) {
      var pr = pg.properties || {};
      out.push([pg.id, txt_(pr['題目']), txt_(pr['標準答案']).slice(0, 45000), txt_(pr['分類']), pg.url, pg.last_edited_time]);
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  var sh = sheet_(), old = sh.getLastRow();
  if (old > 1) sh.getRange(2, 1, old - 1, 6).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, 6).setValues(out);
  return out.length;
}

/* ---------- LINE 回覆 ---------- */
function reply_(token, messages) {
  var tok = prop_('LINE_TOKEN');
  if (!tok) { console.log('LINE_TOKEN 沒有設定'); return; }
  var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok },
    payload: JSON.stringify({ replyToken: token, messages: messages })
  });
  if (r.getResponseCode() !== 200) console.log('LINE 回覆失敗 ' + r.getResponseCode() + '：' + r.getContentText().slice(0, 300));
}
