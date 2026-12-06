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
  if (!cats.length) return { type: 'text', text: t_('no_cat_data') };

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
    altText: t_('select_cat_title'),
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
            text: t_('select_cat_title'),
            weight: 'bold',
            size: 'md',
            color: '#111827'
          },
          {
            type: 'text',
            text: t_('select_cat_sub'),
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
  if (!matched.length) return { type: 'text', text: t_('no_cat_matched') + cat + t_('no_cat_matched_suffix') };

  var start = (p - 1) * 10;
  var slice = matched.slice(start, start + 10);
  if (!slice.length) return { type: 'text', text: '「' + cat + '」' + t_('no_more_items') };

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
          label: t_('next_page'),
          data: 'cat=' + cat + '&p=' + (p + 1),
          displayText: cat + ' ' + t_('next_page')
        }
      }]
    };
  }
  return msg;
}
