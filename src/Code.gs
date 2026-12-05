// RayZher LINE Bot 主程式（由 gas/Loader.gs 從 GitHub 載入）
// ⚠️ 不要直接改 src/Code.gs：改 src/parts/ 裡的小檔，GitHub 會自動合成 Code.gs（build.js）。
// 功能：打任何字＝在公司知識庫（Notion 問卷資料庫）找關鍵字，回字卡。不用 AI。
// 每小時 syncIndex 把 Notion 複製成一張 Google Sheet 索引，搜尋只讀這張表（回覆快、不即時叫 Notion）。
// 指令碼屬性：LINE_TOKEN（必填）、NOTION_KEY（必填）、NOTION_DB（可不填，預設問卷資料庫）、INDEX_SHEET（setup 自動建）
var SERVER_VER = 'v0.2.2';
var DEFAULT_DB = '429b79df8eac8166a6f5c0fc4910d680';
var MAX_HITS = 10;

/* ---------- LINE 進來 ---------- */
function doPost(e) {
  var body = {};
  try {
    body = JSON.parse(e.postData.contents || '{}');
  } catch (x) {}
  (body.events || []).forEach(function (ev) {
    try {
      handle_(ev);
    } catch (err) {
      console.log('處理失敗：' + (err && err.stack || err));
      if (ev.replyToken) reply_(ev.replyToken, [{ type: 'text', text: '⚠️ ' + (err && err.message || err) + '（' + SERVER_VER + '）' }]);
    }
  });
  return ContentService.createTextOutput('ok');
}

function handle_(ev) {
  if (ev.type === 'postback') {
    var data = ev.postback.data || '';
    var m = /^full=(\d+)$/.exec(data);
    if (m) return reply_(ev.replyToken, [fullText_(Number(m[1]))]);
    var cm = /^cat=([^&]+)(?:&p=(\d+))?$/.exec(data);
    if (cm) return reply_(ev.replyToken, [catListMsg_(cm[1], Number(cm[2] || 1))]);
    return;
  }
  if (ev.type !== 'message' || ev.message.type !== 'text') return;
  var q = String(ev.message.text || '').trim();
  if (!q) return;
  if (q === '選單' || q === '?' || q === '？') return reply_(ev.replyToken, [catMenuMsg_()]);
  if (q === '合併QA試跑') return reply_(ev.replyToken, [{ type: 'text', text: mergePlan_().text }]);
  if (q === '合併QA執行') {
    reply_(ev.replyToken, [{ type: 'text', text: '開始搬移営業QA，約 1 分鐘，完成後會再通知你。' }]);
    return push_(ev.source.userId, mergeRun_());
  }
  // 下方圖文選單的按鈕送出「分類名」（例：安全衛生）→ 直接列出該分類的題目
  var cat = q.replace(/^[^\u4e00-\u9fffA-Za-z]+/, '').trim();
  if (catNames_()[cat]) return reply_(ev.replyToken, [catListMsg_(cat, 1)]);
  if (q === '版本') return reply_(ev.replyToken, [{ type: 'text', text: 'RayZher LINE Bot ' + SERVER_VER + '\n索引筆數：' + rows_().length }]);
  reply_(ev.replyToken, [searchMsg_(q)]);
}

/* ---------- 部門選單 ---------- */
function catIcon_(cat) {
  var s = String(cat || '');
  if (s.indexOf('公司') >= 0 || s.indexOf('總務') >= 0 || s.indexOf('人事') >= 0 || s.indexOf('管理') >= 0) return '🏢';
  if (s.indexOf('設備') >= 0 || s.indexOf('機') >= 0 || s.indexOf('工') >= 0 || s.indexOf('技') >= 0 || s.indexOf('研') >= 0) return '⚙️';
  if (s.indexOf('營業') >= 0 || s.indexOf('業務') >= 0 || s.indexOf('客') >= 0 || s.indexOf('銷') >= 0) return '💼';
  if (s.indexOf('ISO') >= 0 || s.indexOf('安') >= 0 || s.indexOf('環') >= 0 || s.indexOf('品') >= 0 || s.indexOf('法') >= 0) return '🛡️';
  if (s.indexOf('財') >= 0 || s.indexOf('會') >= 0 || s.indexOf('帳') >= 0) return '📊';
  if (s.indexOf('IT') >= 0 || s.indexOf('資') >= 0 || s.indexOf('網') >= 0 || s.indexOf('系') >= 0) return '💻';
  return '📁';
}

// 目前索引裡有哪些分類 {名稱: 題數}
function catNames_() {
  var m = {};
  rows_().forEach(function (r) { var c = String(r[3] || '').trim() || '未分類'; m[c] = (m[c] || 0) + 1; });
  return m;
}

function catMenuMsg_() {
  var rows = rows_();
  var counts = {};
  rows.forEach(function (r) {
    var c = String(r[3] || '').trim() || '未分類';
    counts[c] = (counts[c] || 0) + 1;
  });
  var cats = Object.keys(counts).sort(function (a, b) {
    return counts[b] - counts[a];
  }).slice(0, 13);
  if (!cats.length) return { type: 'text', text: '目前索引尚無任何分類資料。' };

  var rowBoxes = cats.map(function (c) {
    var n = counts[c];
    var icon = catIcon_(c);
    var labelName = c.length > 14 ? c.slice(0, 14) + '…' : c;
    return {
      type: 'box',
      layout: 'horizontal',
      alignItems: 'center',
      paddingAll: '10px',
      cornerRadius: '8px',
      backgroundColor: '#FFFFFF',
      borderColor: '#D6DCE2',
      borderWidth: 'light',
      action: {
        type: 'postback',
        label: labelName,
        data: 'cat=' + c,
        displayText: c
      },
      contents: [
        {
          type: 'box',
          layout: 'vertical',
          width: '24px',
          height: '24px',
          cornerRadius: '6px',
          backgroundColor: '#F0F4F8',
          justifyContent: 'center',
          alignItems: 'center',
          contents: [
            { type: 'text', text: icon, size: 'sm', align: 'center', gravity: 'center' }
          ]
        },
        {
          type: 'text',
          text: labelName,
          size: 'sm',
          weight: 'bold',
          color: '#1F2937',
          flex: 1,
          margin: 'md',
          gravity: 'center',
          wrap: true
        },
        {
          type: 'text',
          text: String(n),
          size: 'xs',
          color: '#4B5563',
          align: 'end',
          gravity: 'center',
          flex: 0
        }
      ]
    };
  });

  return {
    type: 'flex',
    altText: '請選部門／分類：',
    contents: {
      type: 'bubble',
      size: 'mega',
      styles: {
        body: {
          backgroundColor: '#FFFFFF'
        }
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '14px',
        spacing: 'sm',
        backgroundColor: '#FFFFFF',
        cornerRadius: '12px',
        borderColor: '#CBD5E1',
        borderWidth: 'normal',
        contents: [
          {
            type: 'text',
            text: '請選部門／分類：',
            weight: 'bold',
            size: 'md',
            color: '#111827'
          },
          {
            type: 'text',
            text: '點選下方分類查看該部門題目',
            size: 'xs',
            color: '#6B7280'
          },
          {
            type: 'separator',
            margin: 'sm',
            color: '#E5E7EB'
          },
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'xs',
            margin: 'sm',
            contents: rowBoxes
          }
        ]
      }
    }
  };
}

function catListMsg_(cat, page) {
  var rows = rows_();
  var p = page > 0 ? page : 1;
  var matched = [];
  rows.forEach(function (r, i) {
    var c = String(r[3] || '').trim() || '未分類';
    if (c === cat) matched.push({ r: r, i: i });
  });
  if (!matched.length) return { type: 'text', text: '找不到分類「' + cat + '」的題目，請重新輸入「選單」。' };

  var start = (p - 1) * 10;
  var slice = matched.slice(start, start + 10);
  if (!slice.length) return { type: 'text', text: '「' + cat + '」沒有更多題目了。' };

  var bubbles = slice.map(function (item) {
    return bubble_(item.r, item.i);
  });

  var msg = {
    type: 'flex',
    altText: '【' + cat + '】第 ' + p + ' 頁（共 ' + matched.length + ' 題）',
    contents: { type: 'carousel', contents: bubbles }
  };

  if (start + 10 < matched.length) {
    msg.quickReply = {
      items: [{
        type: 'action',
        action: {
          type: 'postback',
          label: '下一頁',
          data: 'cat=' + cat + '&p=' + (p + 1),
          displayText: cat + ' 下一頁'
        }
      }]
    };
  }
  return msg;
}

/* ---------- 搜尋 ---------- */
function norm_(s) {
  return String(s || '').normalize('NFKC').toLowerCase();
}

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

function cut_(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : (s || '（尚無答案）');
}

function bubble_(r, i) {
  return {
    type: 'bubble',
    size: 'kilo',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        { type: 'text', text: r[3] || '未分類', size: 'xs', color: '#888888' },
        { type: 'text', text: cut_(r[1], 60), weight: 'bold', size: 'md', wrap: true },
        { type: 'text', text: cut_(r[2], 80), size: 'sm', wrap: true, color: '#333333' }
      ]
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      contents: [
        { type: 'button', style: 'link', height: 'sm', action: { type: 'postback', label: '看全文', data: 'full=' + i, displayText: '看全文：' + cut_(r[1], 20) } }
      ]
    }
  };
}

function fullText_(i) {
  var r = rows_()[i];
  if (!r) return { type: 'text', text: '這筆資料已更新，請重新搜尋一次。' };
  var t = '【' + (r[3] || '未分類') + '】' + r[1] + '\n\n' + (r[2] || '（尚無答案）');
  return { type: 'text', text: t.slice(0, 4900) };
}

/* ---------- 索引（Google Sheet） ---------- */
function prop_(k, d) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  return v ? String(v).trim() : (d || '');
}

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
// 每則回覆下方都帶一排分類按鈕（Quick Reply，跟 LINE 小秘書一樣；手機和電腦版都看得到）
// 已經有按鈕（例如「下一頁」）的就排在最前面，總數最多 13 顆。
function addButtons_(messages) {
  var last = messages[messages.length - 1];
  if (!last) return messages;
  var items = (last.quickReply && last.quickReply.items) || [];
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

function reply_(token, messages) {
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
    payload: JSON.stringify({ replyToken: token, messages: addButtons_(messages) })
  });
  if (r.getResponseCode() !== 200) console.log('LINE 回覆失敗 ' + r.getResponseCode() + '：' + r.getContentText().slice(0, 300));
}

/* ---------- 一次性：営業QA 複製進問卷資料庫（原 DB 不動） ---------- */
// LINE 打「合併QA試跑」看清單、「合併QA執行」正式搬。題目完全相同的會跳過，所以重跑也安全。
var QA_DS = 'c2e766a0-29c3-410f-8b55-1f38e9c253ef';
var QA_CAT = { '会社情報': '公司概要', '製品情報': '設備', '単語': '設備', 'その他': '營業' };

function qaRows_() {
  var out = [], cur = null;
  for (var k = 0; k < 10; k++) {
    var r = notion_('data_sources/' + QA_DS + '/query', cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 }, null, '2025-09-03');
    (r.results || []).forEach(function (pg) {
      var pr = pg.properties || {};
      out.push({
        id: pg.id,
        url: pg.url,
        q: txt_(pr['質問']),
        cat: txt_(pr['分類']),
        st: pr['状態'] && pr['状態'].status ? pr['状態'].status.name : '',
        kw: (pr['キーワード'] && pr['キーワード'].multi_select || []).map(function (x) { return x.name; })
      });
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  return out;
}

function existingTitles_() {
  var db = prop_('NOTION_DB', DEFAULT_DB), set = {}, cur = null;
  for (var k = 0; k < 30; k++) {
    var r = notion_('databases/' + db + '/query', cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 });
    (r.results || []).forEach(function (pg) {
      set[txt_((pg.properties || {})['題目']).trim()] = 1;
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  return set;
}

function mergePlan_() {
  var rows = qaRows_(), have = existingTitles_();
  var todo = rows.filter(function (r) { return r.q && !have[r.q.trim()]; });
  var lines = todo.map(function (r) { return '・[' + (QA_CAT[r.cat] || '營業') + '] ' + r.q; });
  return {
    todo: todo,
    text: ('営業QA 共 ' + rows.length + ' 題，要搬 ' + todo.length + ' 題（已存在 ' + (rows.length - todo.length) + ' 題跳過）\n' + lines.join('\n') + '\n\n沒問題就打「合併QA執行」').slice(0, 4900)
  };
}

function bodyText_(id, depth) {
  var out = [], cur = null;
  for (var k = 0; k < 5; k++) {
    var r = notion_('blocks/' + id + '/children?page_size=100' + (cur ? '&start_cursor=' + cur : ''), null, 'get');
    (r.results || []).forEach(function (b) {
      var v = b[b.type] || {};
      var t = (v.rich_text || []).map(function (x) { return x.plain_text; }).join('');
      if (t) out.push((b.type.indexOf('list') >= 0 ? '・' : '') + t);
      if (b.has_children && depth < 2 && b.type !== 'child_page' && b.type !== 'child_database') out.push(bodyText_(b.id, depth + 1));
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  return out.filter(String).join('\n');
}

function mergeRun_() {
  var plan = mergePlan_(), db = prop_('NOTION_DB', DEFAULT_DB), ok = 0, errs = [];
  plan.todo.forEach(function (r) {
    try {
      var ans = bodyText_(r.id, 0);
      var rt = function (s) {
        var a = [];
        s = String(s || '');
        for (var i = 0; i < s.length && a.length < 50; i += 1900) a.push({ type: 'text', text: { content: s.slice(i, i + 1900) } });
        return a;
      };
      notion_('pages', {
        parent: { database_id: db },
        properties: {
          '題目': { title: rt(r.q).slice(0, 1) },
          '標準答案': { rich_text: rt(ans) },
          '分類': { select: { name: QA_CAT[r.cat] || '營業' } },
          '狀態': { select: { name: r.st === '確認済み' ? '已提交' : '待確認' } },
          '來源檔案': { rich_text: rt('営業QA') },
          '備註': { rich_text: rt('[営業QA] ' + (r.kw.length ? 'キーワード：' + r.kw.join('、') + ' ' : '') + r.url) }
        }
      });
      ok++;
    } catch (e) {
      errs.push(r.q.slice(0, 20) + '：' + e.message);
    }
  });
  var n = syncIndex();
  return '営業QA 搬移完成：新增 ' + ok + ' 題' + (errs.length ? '，失敗 ' + errs.length + ' 題\n' + errs.join('\n') : '') + '\n索引已更新，共 ' + n + ' 筆，現在可以搜 AFM 了。';
}

function push_(to, text) {
  if (!to) return;
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] })
  });
}
