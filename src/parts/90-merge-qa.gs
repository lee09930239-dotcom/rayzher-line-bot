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
