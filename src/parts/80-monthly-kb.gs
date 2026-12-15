/* ---------- 每月自動擷取 QA 候選 ---------- */
function kbRunNow_() {
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('KB_MONTH_DONE');
  props.deleteProperty('KB_CURSOR');
  props.deleteProperty('KB_CALL_COUNT');
  props.deleteProperty('KB_WRITTEN_COUNT');
  return monthlyKbMaybe_(true);
}

function monthlyKbMaybe_(force) {
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var thisMonth = Utilities.formatDate(now, 'Asia/Taipei', 'yyyy-MM');
  if (!force && props.getProperty('KB_MONTH_DONE') === thisMonth) return;

  var kbDay = Number(prop_('KB_DAY', '1')) || 1;
  var todayDay = Number(Utilities.formatDate(now, 'Asia/Taipei', 'd'));
  if (!force && todayDay < kbDay) return;

  var geminiKey = prop_('GEMINI_KEY');
  if (!geminiKey) {
    console.log('未設定 GEMINI_KEY，略過每月 QA 候選擷取');
    return { error: '未設定 GEMINI_KEY', sourcePages: 0, callCount: 0, writtenCount: 0 };
  }

  var startTime = Date.now();
  var sourceIds = (prop_('KB_SOURCES') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  if (!sourceIds.length) sourceIds = KB_SOURCES.slice();

  var sinceIso = new Date(Date.now() - 31 * 86400000).toISOString();
  var allPages = [];
  sourceIds.forEach(function (srcId) {
    try {
      var res = notion_('data_sources/' + srcId + '/query', {
        filter: { timestamp: 'last_edited_time', last_edited_time: { on_or_after: sinceIso } },
        page_size: 30
      }, 'post', '2025-09-03');
      (res.results || []).forEach(function (pg) {
        allPages.push({
          id: pg.id,
          url: pg.url || ('https://www.notion.so/' + pg.id.replace(/-/g, '')),
          title: extractPageTitle_(pg)
        });
      });
    } catch (err) {
      console.log('讀取資料來源失敗 ' + srcId + '：' + err);
    }
  });

  if (!allPages.length) {
    props.setProperty('KB_MONTH_DONE', thisMonth);
    props.deleteProperty('KB_CURSOR');
    props.deleteProperty('KB_CALL_COUNT');
    props.deleteProperty('KB_WRITTEN_COUNT');
    return { sourcePages: 0, callCount: 0, writtenCount: 0, done: true };
  }

  var cursor = Number(props.getProperty('KB_CURSOR') || '0');
  var callCount = Number(props.getProperty('KB_CALL_COUNT') || '0');
  var writtenCount = Number(props.getProperty('KB_WRITTEN_COUNT') || '0');

  var existingQs = rows_().map(function (r) { return String(r[1] || '').trim(); }).filter(Boolean);

  while (cursor < allPages.length && callCount < 6 && writtenCount < 10) {
    if (Date.now() - startTime > 240000) {
      props.setProperty('KB_CURSOR', String(cursor));
      props.setProperty('KB_CALL_COUNT', String(callCount));
      props.setProperty('KB_WRITTEN_COUNT', String(writtenCount));
      return { sourcePages: allPages.length, cursor: cursor, callCount: callCount, writtenCount: writtenCount, done: false };
    }

    var batch = allPages.slice(cursor, cursor + 5);
    var batchTexts = [];
    batch.forEach(function (pg) {
      var txt = fetchPageBody_(pg.id);
      if (txt && txt.length > 20) {
        batchTexts.push('【來源標題：' + (pg.title || '無標題') + '】（URL: ' + pg.url + '）\n' + txt);
      }
    });

    if (batchTexts.length) {
      var prompt = '你是一位知識庫整理助手。請從以下內部文件內容中，挑選出「以後同事或客戶問卷會再問到、而且答案不會因案件而變」的知識（公司規定、流程、資格、設備規格、聯絡窗口的部門）。\n' +
        '嚴格禁止包含：案件進度、金額、客戶個人姓名、電話、email。\n' +
        '請直接輸出 JSON 陣列，格式如下，若無符合內容請回傳空陣列 []，每次最多 5 題：\n' +
        '[{"q":"題目","a":"標準答案（繁體中文，最後一行寫『同義詞：…』）","cat":"分類","src":"來源頁標題"}]\n\n' +
        '文件內容：\n' + batchTexts.join('\n\n---\n\n');

      var items = null;
      var models = ['gemini-2.5-flash', 'gemini-flash-lite-latest'];
      for (var mi = 0; mi < models.length; mi++) {
        var mName = models[mi];
        var success = false;
        for (var attempt = 1; attempt <= 2; attempt++) {
          try {
            callCount++;
            var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + mName + ':generateContent?key=' + geminiKey;
            var payload = { contents: [{ parts: [{ text: prompt }] }] };
            var options = {
              method: 'post',
              contentType: 'application/json',
              payload: JSON.stringify(payload),
              muteHttpExceptions: true
            };
            var resp = UrlFetchApp.fetch(url, options);
            var rCode = resp.getResponseCode();
            if (rCode === 200) {
              var j = JSON.parse(resp.getContentText());
              var txt = (((j.candidates || [])[0] || {}).content || {}).parts || [];
              var rawStr = txt.map(function (p) { return p.text || ''; }).join('').trim();
              rawStr = rawStr.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
              items = JSON.parse(rawStr);
              success = true;
              break;
            } else if ((rCode === 503 || rCode === 429) && attempt === 1) {
              console.log('Gemini ' + mName + ' 回傳 ' + rCode + '，20秒後重試');
              Utilities.sleep(20000);
            } else {
              console.log('Gemini ' + mName + ' 失敗，HTTP ' + rCode);
              break;
            }
          } catch (ge) {
            console.log('Gemini 呼叫例外 (' + mName + ')：' + ge);
            if (attempt === 1) {
              Utilities.sleep(20000);
            } else {
              break;
            }
          }
        }
        if (success) break;
      }
      if (Array.isArray(items)) {
        for (var i = 0; i < items.length && writtenCount < 10; i++) {
          var it = items[i];
          if (!it || !it.q || !it.a) continue;
          if (isKbDup_(it.q, existingQs)) continue;

          var matchedPg = null;
          for (var k = 0; k < batch.length; k++) {
            if (batch[k].title === it.src) { matchedPg = batch[k]; break; }
          }
          if (!matchedPg) matchedPg = batch[0];

          writeKbCandidate_(it, matchedPg);
          existingQs.push(it.q);
          writtenCount++;
        }
      }
    }

    cursor += batch.length;
    props.setProperty('KB_CURSOR', String(cursor));
    props.setProperty('KB_CALL_COUNT', String(callCount));
    props.setProperty('KB_WRITTEN_COUNT', String(writtenCount));

    if (cursor < allPages.length && callCount < 6 && writtenCount < 10) {
      Utilities.sleep(13000);
    }
  }

  var isDone = cursor >= allPages.length || callCount >= 6 || writtenCount >= 10;
  if (isDone) {
    props.setProperty('KB_MONTH_DONE', thisMonth);
    props.deleteProperty('KB_CURSOR');
    props.deleteProperty('KB_CALL_COUNT');
    props.deleteProperty('KB_WRITTEN_COUNT');
    try { kbPushReview_(); } catch (pe) { console.log('kbPushReview_ 失敗：' + pe); }
  }
  return {
    sourcePages: allPages.length,
    cursor: cursor,
    callCount: callCount,
    writtenCount: writtenCount,
    done: isDone
  };
}

function extractPageTitle_(pg) {
  var pr = pg && pg.properties || {};
  for (var k in pr) {
    if (pr[k] && pr[k].type === 'title') {
      return (pr[k].title || []).map(function (x) { return x.plain_text; }).join('').trim();
    }
  }
  return '';
}

function fetchPageBody_(pageId) {
  var blocks = [];
  try {
    var r = notion_('blocks/' + pageId + '/children?page_size=100', null, 'get');
    blocks = r.results || [];
  } catch (e) {
    return '';
  }
  var texts = [];
  blocks.forEach(function (b) {
    var t = blockText_(b);
    if (t) texts.push(t);
    if (b.type === 'toggle' && b.has_children) {
      try {
        var cr = notion_('blocks/' + b.id + '/children?page_size=100', null, 'get');
        (cr.results || []).forEach(function (cb) {
          var ct = blockText_(cb);
          if (ct) texts.push(ct);
        });
      } catch (x) {}
    }
  });
  return texts.join('\n').slice(0, 4000);
}

function blockText_(b) {
  var allowed = ['paragraph', 'bulleted_list_item', 'numbered_list_item', 'heading_1', 'heading_2', 'heading_3', 'toggle'];
  if (!b || allowed.indexOf(b.type) === -1) return '';
  var obj = b[b.type];
  if (!obj || !obj.rich_text) return '';
  return obj.rich_text.map(function (x) { return x.plain_text; }).join('').trim();
}

function normQ_(s) {
  return String(s || '').toLowerCase().replace(/[^0-9a-zA-Z\u4e00-\u9fff\u3040-\u30ff]/g, '');
}

function isKbDup_(q, list) {
  var nq = normQ_(q);
  if (!nq) return true;
  for (var i = 0; i < list.length; i++) {
    var eq = normQ_(list[i]);
    if (!eq) continue;
    if (nq === eq || nq.indexOf(eq) !== -1 || eq.indexOf(nq) !== -1) return true;
  }
  return false;
}

function writeKbCandidate_(it, pg) {
  var db = prop_('NOTION_DB', DEFAULT_DB);
  var today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  var srcText = 'AI每月整理｜' + (pg.title || it.src || '未命名') + '｜' + (pg.url || '');
  var body = {
    parent: { database_id: db },
    properties: {
      '題目': { title: [{ text: { content: it.q } }] },
      '標準答案': { rich_text: [{ text: { content: it.a } }] },
      '分類': { select: { name: it.cat || '其他' } },
      '狀態': { select: { name: 'AI待審' } },
      '來源檔案': { rich_text: [{ text: { content: srcText } }] },
      '最終更新': { date: { start: today } },
      '社外秘': { checkbox: true }
    }
  };
  notion_('pages', body, 'post');
}

function kbPushReview_() {
  var admins = typeof admins_ === 'function' ? admins_() : [];
  if (!admins.length) return 0;
  var db = prop_('NOTION_DB', DEFAULT_DB);
  var res;
  try {
    res = notion_('databases/' + db + '/query', {
      filter: { property: '狀態', select: { equals: 'AI待審' } },
      page_size: 10
    }, 'post');
  } catch (e) {
    console.log('查詢 AI待審 候選失敗：' + e);
    return 0;
  }
  var pages = (res && res.results) || [];
  if (!pages.length) return 0;

  var bubbles = pages.map(function (pg) {
    var title = extractPageTitle_(pg) || '未命名題目';
    var ans = '';
    if (pg.properties && pg.properties['標準答案'] && pg.properties['標準答案'].rich_text) {
      ans = pg.properties['標準答案'].rich_text.map(function (x) { return x.plain_text; }).join('');
    }
    ans = (ans || '（無答案）').slice(0, 300);
    var src = '';
    if (pg.properties && pg.properties['來源檔案'] && pg.properties['來源檔案'].rich_text) {
      src = pg.properties['來源檔案'].rich_text.map(function (x) { return x.plain_text; }).join('');
    }
    src = src.slice(0, 100);

    var contents = [
      { type: 'text', text: title, weight: 'bold', size: 'md', wrap: true },
      { type: 'text', text: ans, size: 'sm', color: '#555555', wrap: true }
    ];
    if (src) contents.push({ type: 'text', text: '來源：' + src, size: 'xs', color: '#888888', wrap: true });

    return {
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: contents
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            style: 'primary',
            height: 'sm',
            color: '#1DB446',
            action: { type: 'postback', label: '✅ 採用', data: 'kbok=' + pg.id }
          },
          {
            type: 'button',
            style: 'secondary',
            height: 'sm',
            action: { type: 'postback', label: '❌ 不要', data: 'kbno=' + pg.id }
          }
        ]
      }
    };
  });

  var msgs = [
    { type: 'text', text: '📥 本月 AI 整理了 ' + pages.length + ' 題新問答，請按採用或不要' },
    { type: 'flex', altText: 'AI待審問答（' + pages.length + '題）', contents: { type: 'carousel', contents: bubbles } }
  ];

  admins.forEach(function (uid) {
    try { pushMsgs_(uid, msgs); } catch (e) { console.log('推播審核給管理員失敗 ' + uid + '：' + e); }
  });
  return pages.length;
}

function pushMsgs_(to, messages) {
  var token = prop_('LINE_TOKEN');
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token
    },
    payload: JSON.stringify({ to: to, messages: messages }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code !== 200) {
    console.log('pushMsgs_ 失敗 ' + code + '：' + res.getContentText().slice(0, 300));
  }
}
