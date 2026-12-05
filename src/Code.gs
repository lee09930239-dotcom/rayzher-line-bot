// RayZher LINE Bot 主程式（由 gas/Loader.gs 從 GitHub 載入）
// 功能：打任何字＝在公司知識庫（Notion 問卷資料庫）找關鍵字，回字卡。不用 AI。
// 每小時 syncIndex 把 Notion 複製成一張 Google Sheet 索引，搜尋只讀這張表（回覆快、不即時叫 Notion）。
// 指令碼屬性：LINE_TOKEN（必填）、NOTION_KEY（必填）、NOTION_DB（可不填，預設問卷資料庫）、INDEX_SHEET（setup 自動建）
var SERVER_VER = 'v0.2.1';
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
  var words = norm_(q
