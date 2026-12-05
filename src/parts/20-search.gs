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
