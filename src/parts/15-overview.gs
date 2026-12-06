/* ---------- 📋 全部項目總覽 ---------- */
// 快速選單最左邊「📋 總覽」→ 每個分類一張卡，卡上直接列題目，點題目＝看全文。
var OV_PER_CARD = 12;   // 每張卡最多列幾題，超過就放「看全部 N 題」（整則超過 LINE 50KB 上限時自動減少）

function overviewMsg_(per) {
  per = per || OV_PER_CARD;
  var rows = rows_(), groups = {};
  rows.forEach(function (r, i) {
    var c = String(r[3] || '').trim() || '未分類';
    (groups[c] = groups[c] || []).push(i);
  });
  var cats = Object.keys(groups).sort(function (a, b) { return groups[b].length - groups[a].length; }).slice(0, 12);
  if (!cats.length) return { type: 'text', text: t_('no_data') };

  var bubbles = cats.map(function (c) {
    var list = groups[c];
    var items = list.slice(0, per).map(function (i, k) {
      return {
        type: 'box', layout: 'horizontal', spacing: 'sm', paddingTop: '6px', paddingBottom: '6px',
        action: { type: 'postback', label: t_('read_full'), data: 'full=' + i, displayText: t_('read_full') + '：' + cut_(qText_(rows[i]), 20) },
        contents: [
          { type: 'text', text: String(k + 1) + '.', size: 'sm', color: '#9CA3AF', flex: 0 },
          { type: 'text', text: cut_(qText_(rows[i]), 40), size: 'sm', color: '#1F2937', wrap: true, flex: 1 }
        ]
      };
    });
    var body = [
      { type: 'text', text: catIcon_(c) + ' ' + c, weight: 'bold', size: 'lg', color: '#111827', wrap: true },
      { type: 'text', text: t_('total_questions_prefix') + list.length + t_('total_questions_suffix'), size: 'xs', color: '#6B7280', margin: 'xs' },
      { type: 'separator', margin: 'md', color: '#E5E7EB' },
      { type: 'box', layout: 'vertical', margin: 'sm', contents: items }
    ];
    var b = { type: 'bubble', size: 'mega', body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: body } };
    if (list.length > per) {
      b.footer = {
        type: 'box', layout: 'vertical', paddingAll: '8px',
        contents: [{ type: 'button', style: 'link', height: 'sm',
          action: { type: 'postback', label: t_('view_all_prefix') + list.length + t_('view_all_suffix'), data: 'cat=' + c, displayText: c } }]
      };
    }
    return b;
  });
  var msg = { type: 'flex', altText: t_('btn_overview') + '（' + rows.length + t_('total_questions_suffix').split('・')[0] + '）', contents: { type: 'carousel', contents: bubbles } };
  if (per > 4 && encodeURIComponent(JSON.stringify(msg)).replace(/%[0-9A-F]{2}/g, 'x').length > 45000) return overviewMsg_(per - 2);
  return msg;
}
