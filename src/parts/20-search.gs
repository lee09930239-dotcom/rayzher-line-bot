/* ---------- 搜尋 ---------- */
function norm_(s) {
  return String(s || '').normalize('NFKC').toLowerCase();
}

// rows: [[id, 題目, 答案, 分類, url, last_edited, 題目_中文, 題目_日文, 答案_中文, 答案_日文], ...]
function search_(rows, q) {
  var words = norm_(q).split(/\s+/).filter(String);
  var hits = [];
  rows.forEach(function (r, i) {
    var t = norm_(r[1]), a = norm_(r[2]);
    var tZh = norm_(r[6]), tJa = norm_(r[7]), aZh = norm_(r[8]), aJa = norm_(r[9]);
    var ok = words.every(function (w) { return t.indexOf(w) >= 0 || a.indexOf(w) >= 0 || tZh.indexOf(w) >= 0 || tJa.indexOf(w) >= 0 || aZh.indexOf(w) >= 0 || aJa.indexOf(w) >= 0; });
    if (!ok) return;
    var score = words.filter(function (w) { return t.indexOf(w) >= 0 || tZh.indexOf(w) >= 0 || tJa.indexOf(w) >= 0; }).length;
    hits.push({ i: i, score: score });
  });
  hits.sort(function (x, y) { return y.score - x.score || x.i - y.i; });
  return hits.slice(0, MAX_HITS).map(function (h) { return h.i; });
}

function searchMsg_(q) {
  var rows = rows_();
  var idx = search_(rows, q);
  if (!idx.length) return { type: 'text', text: '找不到「' + q + '」，試試換個關鍵字，或點下方「📋 總覽」看所有項目。' };
  var bubbles = idx.map(function (i) { return bubble_(rows[i], i, q); });
  return { type: 'flex', altText: '「' + q + '」找到 ' + idx.length + ' 筆', contents: { type: 'carousel', contents: bubbles } };
}

function cut_(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : (s || '（尚無答案）');
}
