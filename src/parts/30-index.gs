/* ---------- 索引（Google Sheet） ---------- */
function prop_(k, d) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  return v ? String(v).trim() : (d || '');
}

function sheet_() {
  var id = prop_('INDEX_SHEET');
  if (!id) throw new Error(t_('no_index'));
  return SpreadsheetApp.openById(id).getSheets()[0];
}

function rows_() {
  var sh = sheet_(), n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, 10).getValues();
}

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!prop_('INDEX_SHEET')) {
    var ss = SpreadsheetApp.create('RayZherBot_索引');
    ss.getSheets()[0].getRange(1, 1, 1, 10).setValues([['id', '題目', '答案', '分類', 'url', 'last_edited', '題目_中文', '題目_日文', '答案_中文', '答案_日文']]);
    props.setProperty('INDEX_SHEET', ss.getId());
  }
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncIndex') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncIndex').timeBased().everyHours(1).create();
  var n = syncIndex();
  console.log('OK：索引表 https://docs.google.com/spreadsheets/d/' + prop_('INDEX_SHEET') + ' ，' + n + ' 筆；每小時自動同步已設定。');
}

function notion_(path, body, method, ver) {
  var r = UrlFetchApp.fetch('https://api.notion.com/v1/' + path, {
    method: method || 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('NOTION_KEY'), 'Notion-Version': ver || '2022-06-28' },
    payload: method === 'get' ? undefined : JSON.stringify(body || {})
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
      if (txt_(pr['狀態']) === 'AI待審') return;
      out.push([pg.id, txt_(pr['題目']), txt_(pr['標準答案']).slice(0, 45000), txt_(pr['分類']), pg.url, pg.last_edited_time, txt_(pr['題目_中文']), txt_(pr['題目_日文']), txt_(pr['答案_中文']).slice(0, 45000), txt_(pr['答案_日文']).slice(0, 45000)]);
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  var sh = sheet_(), old = sh.getLastRow();
  if (old > 1) sh.getRange(2, 1, old - 1, 10).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, 10).setValues(out);
  try { fillTranslations(); } catch (e) { console.log('翻譯失敗：' + e); }
  try { monthlyKbMaybe_(); } catch (e) { console.log('每月補資料失敗：' + e); }
  return out.length;
}

/* ---------- LINE 回覆 ---------- */
// 每則回覆下方都帶一排分類按鈕（Quick Reply，跟 LINE 小秘書一樣；手機和電腦版都看得到）
// 最左邊固定「📋 總覽」，再來是已經有的按鈕（例如「下一頁」），總數最多 13 顆。
function addButtons_(messages) {
  var last = messages[messages.length - 1];
  if (!last) return messages;
  var items = [
    // 語言鈕直接寫要切去哪個語言（以前「中／日」來回切，看不出現在是哪個）
    { type: 'action', action: { type: 'message', label: LANG_ === 'zh' ? '🌐 日本語' : '🌐 切換中文', text: LANG_ === 'zh' ? '日本語' : '中文' } },
    { type: 'action', action: { type: 'message', label: t_('btn_overview'), text: '總覽' } }
  ].concat((last.quickReply && last.quickReply.items) || []);
  try {
    var m = catNames_();
    Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 13 - items.length).forEach(function (c) {
      var label = catIcon_(c) + ' ' + c;
      items.push({ type: 'action', action: { type: 'message', label: label.slice(0, 20), text: c } });
    });
  } catch (e) {}
  if (items.length) last.quickReply = { items: items.slice(0, 13) };
  return messages;
}

function reply_(token, messages, plain) {   // plain＝不加下方按鈕（還沒輸入邀請碼的人）
  var tok = prop_('LINE_TOKEN');
  if (!tok) {
    console.log('LINE_TOKEN 沒有設定');
    return;
  }
  var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok },
    payload: JSON.stringify({ replyToken: token, messages: plain ? messages : addButtons_(messages) })
  });
  if (r.getResponseCode() !== 200) console.log('LINE 回覆失敗 ' + r.getResponseCode() + '：' + r.getContentText().slice(0, 300));
}
