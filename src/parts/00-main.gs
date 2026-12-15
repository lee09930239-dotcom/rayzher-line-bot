// RayZher LINE Bot 主程式（由 gas/Loader.gs 從 GitHub 載入）
// ⚠️ 不要直接改 src/Code.gs：改 src/parts/ 裡的小檔，GitHub 會自動合成 Code.gs（build.js）。
// 功能：打任何字＝在公司知識庫（Notion 問卷資料庫）找關鍵字，回字卡。不用 AI。
// 每小時 syncIndex 把 Notion 複製成一張 Google Sheet 索引，搜尋只讀這張表（回覆快、不即時叫 Notion）。
// 指令碼屬性：LINE_TOKEN（必填）、NOTION_KEY（必填）、NOTION_DB（可不填，預設問卷資料庫）、INDEX_SHEET（setup 自動建）、GEMINI_KEY（選填，自動補中日翻譯）
var SERVER_VER = 'v0.5.1';
var DEFAULT_DB = '429b79df8eac8166a6f5c0fc4910d680';
var KB_SOURCES = ['33e24562-e1da-45e9-a1d4-c99c3431f70a', '82fd0283-0bfa-4f34-ab82-e2c5056b6e51'];
var LANG_ = 'ja';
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
  var q = ev.type === 'message' && ev.message.type === 'text' ? String(ev.message.text || '').trim() : '';
  if (ev.type === 'unfollow') return;
  if (gate_(ev, q)) return;   // 🔑 沒輸入邀請碼的人到這裡就停（50-invite.gs）
  LANG_ = getLang_(ev.source && ev.source.userId);   // 🔑 沒輸入邀請碼的人到這裡就停（50-invite.gs）
  if (ev.type === 'follow') return reply_(ev.replyToken, [{ type: 'text', text: t_('welcome') }, overviewMsg_()]);
  if (ev.type === 'postback') {
    var data = ev.postback.data || '';
    if (typeof handleQuizPostback_ === 'function' && handleQuizPostback_(ev)) return;
    var m = /^full=(\d+)(?:&q=(.*))?$/.exec(data);
    if (m) return reply_(ev.replyToken, [fullText_(Number(m[1]), m[2] ? decodeURIComponent(m[2]) : '')]);
    var cm = /^cat=([^&]+)(?:&p=(\d+))?$/.exec(data);
    if (cm) return reply_(ev.replyToken, [catListMsg_(cm[1], Number(cm[2] || 1))]);
    var kbm = /^kb(ok|no)=([a-zA-Z0-9-]+)$/.exec(data);
    if (kbm) {
      if (!isAdmin_(ev.source.userId)) return reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
      var act = kbm[1];
      var pgId = kbm[2];
      try {
        var pg = notion_('pages/' + pgId, null, 'get');
        if (!pg || pg.archived) return reply_(ev.replyToken, [{ type: 'text', text: '這題已經處理過了' }]);
        var st = pg.properties && pg.properties['狀態'] && pg.properties['狀態'].select;
        if (!st || st.name !== 'AI待審') return reply_(ev.replyToken, [{ type: 'text', text: '這題已經處理過了' }]);
        if (act === 'ok') {
          notion_('pages/' + pgId, { properties: { '狀態': { select: null } } }, 'patch');
          return reply_(ev.replyToken, [{ type: 'text', text: '✅ 已採用，1 小時內同事就搜得到' }]);
        } else {
          notion_('pages/' + pgId, { archived: true }, 'patch');
          return reply_(ev.replyToken, [{ type: 'text', text: '🗑 已刪除' }]);
        }
      } catch (err) {
        return reply_(ev.replyToken, [{ type: 'text', text: '這題已經處理過了' }]);
      }
    }
    return;
  }
  if (!q) return;
  if (typeof handleQuizCmd_ === 'function' && handleQuizCmd_(ev, q)) return;
  if (adminCmd_(ev, q)) return;
  if (q === '日本語') { setLang_(ev.source.userId, 'ja'); LANG_ = 'ja'; return reply_(ev.replyToken, [{ type: 'text', text: '表示言語を日本語に切り替えました。' }]); }
  if (q === '中文') { setLang_(ev.source.userId, 'zh'); LANG_ = 'zh'; return reply_(ev.replyToken, [{ type: 'text', text: '已切換成繁體中文。' }]); }
  if (q === '🌐 中／日') {
    var next = getLang_(ev.source.userId) === 'zh' ? 'ja' : 'zh';
    setLang_(ev.source.userId, next);
    LANG_ = next;
    return reply_(ev.replyToken, [{ type: 'text', text: next === 'zh' ? '已切換成繁體中文。' : '表示言語を日本語に切り替えました。' }]);
  }
  if (/^(📋\s*)?(總覽|全部|全部項目|一覧)$/.test(q)) return reply_(ev.replyToken, [overviewMsg_()]);
  if (q === '選單' || q === 'メニュー' || q === '?' || q === '？') return reply_(ev.replyToken, [catMenuMsg_()]);
  if (q === 'AI待審') {
    if (!isAdmin_(ev.source.userId)) return reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
    var count = kbPushReview_();
    if (!count) return reply_(ev.replyToken, [{ type: 'text', text: '目前沒有「AI待審」的候選題目。' }]);
    return reply_(ev.replyToken, [{ type: 'text', text: '已推送 ' + count + ' 題「AI待審」問答至管理員 LINE。' }]);
  }
  if (q === '補資料') {
    if (!isAdmin_(ev.source.userId)) return reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
    reply_(ev.replyToken, [{ type: 'text', text: '開始補資料，約需 1～5 分鐘' }]);
    var res = kbRunNow_();
    var srcTxt = [];
    if (res && res.sourceDetails) {
      for (var k in res.sourceDetails) {
        srcTxt.push(k + ' ' + res.sourceDetails[k] + ' 頁');
      }
    }
    var srcStr = srcTxt.length ? '（' + srcTxt.join('、') + '）' : '';
    var geminiErrStr = (res && res.geminiErrors && res.geminiErrors.length) ? '，代碼：' + res.geminiErrors.join(',') : '';
    var stopStr = (res && res.stoppedEarly) ? ('是（' + res.stoppedEarly + '）') : '否';
    var msg = '補資料執行統計：\n' +
      '• 掃描來源：共 ' + (res && res.sourcePages || 0) + ' 頁' + srcStr + '\n' +
      '• Gemini 呼叫：' + (res && res.callCount || 0) + ' 次（成功 ' + (res && res.geminiSuccess || 0) + '、失敗 ' + (res && res.geminiFail || 0) + geminiErrStr + '）\n' +
      '• 候選題目：Gemini 回傳 ' + (res && res.candidateCount || 0) + ' 題\n' +
      '• 重複略過：既有重複略過 ' + (res && res.dupCount || 0) + ' 題\n' +
      '• 實際寫入：新增 ' + (res && res.writtenCount || 0) + ' 題待審問答\n' +
      '• 提早停止：' + stopStr +
      (res && res.error ? '\n• 備註：' + res.error : '');
    return pushMsgs_(ev.source.userId, [{ type: 'text', text: msg }]);
  }
  var sbMatch = /^試Supabase\s+(.+)$/.exec(q);
  if (sbMatch) {
    if (!isAdmin_(ev.source.userId) && admins_().length) return reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
    var sbKw = sbMatch[1].trim();
    try {
      var sbRows = supaRows_();
      var sbHits = search_(sbRows, sbKw);   // search_ 回傳的是列的編號
      if (!sbHits || !sbHits.length) return reply_(ev.replyToken, [{ type: 'text', text: 'Supabase 查無資料' }]);
      var sbBubbles = sbHits.slice(0, MAX_HITS).map(function (i) { var b = bubble_(sbRows[i], i, sbKw); delete b.footer; return b; });   // 拿掉「看全文」鈕：它會去讀 Notion 索引，對不上 Supabase 的列
      return reply_(ev.replyToken, [{
        type: 'flex',
        altText: 'Supabase 搜尋：' + sbKw,
        contents: sbBubbles.length === 1 ? sbBubbles[0] : { type: 'carousel', contents: sbBubbles }
      }]);
    } catch (err) {
      return reply_(ev.replyToken, [{ type: 'text', text: '⚠️ ' + (err && err.message || err) }]);
    }
  }
  if ((q === '合併QA試跑' || q === '合併QA執行') && !isAdmin_(ev.source.userId) && admins_().length) return reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
  if (q === '合併QA試跑') return reply_(ev.replyToken, [{ type: 'text', text: mergePlan_().text }]);
  if (q === '合併QA執行') {
    reply_(ev.replyToken, [{ type: 'text', text: t_('merge_start') }]);
    return push_(ev.source.userId, mergeRun_());
  }
  // 下方圖文選單的按鈕送出「分類名」（例：安全衛生）→ 直接列出該分類的題目
  var cat = q.replace(/^[^\u4e00-\u9fffA-Za-z]+/, '').trim();
  if (catNames_()[cat]) return reply_(ev.replyToken, [catListMsg_(cat, 1)]);
  if (q === '版本') return reply_(ev.replyToken, [{ type: 'text', text: t_('version_prefix') + SERVER_VER + t_('version_index') + rows_().length }]);
  reply_(ev.replyToken, [searchMsg_(q)]);
}
