/* ---------- 回覆排版：問題／答案／來源出處 分開 ---------- */
// 答案文字最後的「出典／出處／來源 …」會被拆出來，放到卡片最下面「📎 來源出處」。
// 重點字（搜尋的關鍵字、AFM/ECD 這類英文縮寫、數字＋單位）自動加粗變色。
var SRC_RE = /\n\s*[【\[（(]?\s*(?:出典|出處|出处|來源|来源|出所|ソース|Source)\s*[】\]）)]?\s*(?:[:：]\s*|\n\s*)/i;
var SRC_INLINE = /[（(]\s*(?:出典|出處|出处|來源|来源|出所)\s*[:：]([^）)]+)[）)]\s*$/;
var KEY_COLOR = '#0B5394';

function qText_(r) { return (LANG_ === 'ja' ? r[7] : r[6]) || r[1]; }
function aText_(r) { return (LANG_ === 'ja' ? r[9] : r[8]) || r[2]; }

// '答案…\n出典\n2026/10/21 エーサット、\n2026/10/23 ポシブル' → { body: '答案…', src: ['2026/10/21 エーサット', '2026/10/23 ポシブル'] }
function splitSrc_(s) {
  s = String(s || '').replace(/\r/g, '').trim();
  var m = SRC_RE.exec(s), src = [], tail = null;
  if (m) { tail = s.slice(m.index + m[0].length); s = s.slice(0, m.index).trim(); }
  else if ((m = SRC_INLINE.exec(s))) { tail = m[1]; s = s.slice(0, m.index).trim(); }
  if (tail !== null) {
    src = tail.split(/[、，,;；\n]+/).map(function (x) { return x.replace(/[)）】\]]\s*$/, '').trim(); }).filter(String);
  }
  return { body: s, src: src };
}

// 長段落依句號切成約 90 字一段
function paras_(s) {
  var out = [];
  String(s || '').split(/\n+/).forEach(function (line) {
    line = line.trim();
    if (!line) return;
    if (line.length <= 90) return out.push(line);
    var buf = '';
    (line.match(/[^。！？!?]+[。！？!?」』）)]*/g) || [line]).forEach(function (sen) {
      if (buf && (buf + sen).length > 90) { out.push(buf); buf = ''; }
      buf += sen;
    });
    if (buf) out.push(buf);
  });
  return out;
}

// 一段文字 → Flex text，重點字變粗體
function richText_(s, words, extra) {
  var esc = function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  var parts = ['[A-Z][A-Z0-9]*[-‐]?[A-Z0-9]{1,}', '\\d[\\d,.]*\\s?(?:%|％|℃|mm|cm|kg|年|ヶ月|か月|ヵ月|日|件|台|名|人|社|万|萬|億|円|元)'];
  (words || []).forEach(function (w) { if (w && w.length >= 2) parts.unshift(esc(w)); });
  var re = new RegExp(parts.join('|'), 'g'), spans = [], last = 0, m;
  while ((m = re.exec(s))) {
    if (!m[0]) { re.lastIndex++; continue; }
    if (m.index > last) spans.push({ type: 'span', text: s.slice(last, m.index) });
    spans.push({ type: 'span', text: m[0], weight: 'bold', color: KEY_COLOR });
    last = m.index + m[0].length;
  }
  var t = { type: 'text', text: s, wrap: true, size: 'sm', color: '#374151', lineSpacing: '4px' };
  if (spans.length) {
    if (last < s.length) spans.push({ type: 'span', text: s.slice(last) });
    t.contents = spans;
  }
  for (var k in extra || {}) t[k] = extra[k];
  return t;
}

function srcBox_(src, size) {
  if (!src.length) return null;
  return {
    type: 'box', layout: 'vertical', margin: 'lg', spacing: 'xs',
    contents: [{ type: 'separator', color: '#E5E7EB' },
      { type: 'text', text: t_('src_title'), size: 'xxs', weight: 'bold', color: '#6B7280', margin: 'md' }]
      .concat(src.slice(0, 6).map(function (x) { return { type: 'text', text: '・' + x, size: size || 'xxs', color: '#6B7280', wrap: true }; }))
  };
}

function catPill_(cat) {
  return { type: 'box', layout: 'horizontal', contents: [{
    type: 'box', layout: 'vertical', flex: 0, paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
    cornerRadius: '10px', backgroundColor: '#EEF2F7',
    contents: [{ type: 'text', text: catIcon_(cat) + ' ' + cat, size: 'xxs', color: '#4B5563' }] }] };
}

// 搜尋結果小卡：分類 → 問題（粗體）→ 答案前幾行 → 來源
function bubble_(r, i, q) {
  var cat = String(r[3] || '').trim() || t_('uncategorized'), sp = splitSrc_(aText_(r));
  var words = String(q || '').trim().split(/\s+/).filter(String);
  var body = [catPill_(cat),
    { type: 'text', text: cut_(qText_(r), 60), weight: 'bold', size: 'lg', color: '#111827', wrap: true, margin: 'md' },
    { type: 'separator', margin: 'md', color: '#E5E7EB' },
    richText_(cut_(sp.body, 80), words, { margin: 'md' })];
  if (sp.src.length) body.push({ type: 'text', text: '📎 ' + cut_(sp.src.join('、'), 40), size: 'xxs', color: '#9CA3AF', wrap: true, margin: 'md' });
  var data = 'full=' + i + (q ? '&q=' + encodeURIComponent(String(q).slice(0, 20)) : '');
  return {
    type: 'bubble', size: 'kilo',
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: body },
    footer: { type: 'box', layout: 'vertical', paddingAll: '8px', contents: [
      { type: 'button', style: 'link', height: 'sm', action: { type: 'postback', label: t_('read_full'), data: data, displayText: t_('read_full') + '：' + cut_(qText_(r), 20) } }] }
  };
}

// 看全文：上＝問題、中＝答案（分段＋重點粗體）、下＝來源出處
function fullText_(i, q) {
  var r = rows_()[i];
  if (!r) return { type: 'text', text: t_('data_updated') };
  var cat = String(r[3] || '').trim() || t_('uncategorized'), sp = splitSrc_(aText_(r));
  var words = String(q || '').trim().split(/\s+/).filter(String);
  var ps = paras_(sp.body), used = 0, ansBox = [];
  for (var k = 0; k < ps.length && k < 25; k++) {
    if (used > 2500) { ansBox.push({ type: 'text', text: t_('content_truncated'), size: 'xs', color: '#9CA3AF', margin: 'md' }); break; }
    used += ps[k].length;
    ansBox.push(richText_(ps[k], words, { margin: k ? 'md' : 'none' }));
  }
  if (!ansBox.length) ansBox.push({ type: 'text', text: t_('no_answer'), size: 'sm', color: '#9CA3AF' });
  var body = [{ type: 'text', text: t_('ans_header'), size: 'xs', weight: 'bold', color: KEY_COLOR },
    { type: 'box', layout: 'vertical', margin: 'sm', contents: ansBox }];
  var sb = srcBox_(sp.src, 'xs');
  if (sb) body.push(sb);
  return {
    type: 'flex', altText: cut_(qText_(r), 60),
    contents: {
      type: 'bubble', size: 'giga',
      header: { type: 'box', layout: 'vertical', paddingAll: '16px', backgroundColor: '#F3F4F6', contents: [
        catPill_(cat),
        { type: 'text', text: 'Q. ' + String(qText_(r) || '').slice(0, 300), weight: 'bold', size: 'lg', color: '#111827', wrap: true, margin: 'md' }] },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: body }
    }
  };
}
