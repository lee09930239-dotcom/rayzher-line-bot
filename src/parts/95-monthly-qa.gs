/* ---------- 每月自動從議事錄・工作進度抓新 QA 候選，LINE 推給管理員採用 ---------- */

function getPageTitle_(pg) {
  var pr = pg.properties || {};
  for (var k in pr) {
    if (pr[k] && pr[k].type === 'title') {
      return (pr[k].title || []).map(function (t) { return t.plain_text; }).join('').trim();
    }
  }
  return '未命名頁面';
}

function findRecentPages_() {
  var pages = [];
  var dbs = [prop_('NOTION_MINUTES_DB'), prop_('NOTION_PROGRESS_DB')].filter(Boolean);

  dbs.forEach(function (dbId) {
    try {
      var r = notion_('databases/' + dbId + '/query', { page_size: 10 });
      (r.results || []).forEach(function (p) { pages.push(p); });
    } catch (e) {
      console.log('查詢指定 DB 失敗(' + dbId + ')：' + e);
    }
  });

  try {
    var sr = notion_('search', {
      query: '',
      filter: { value: 'page', property: 'object' },
      sort: { direction: 'descending', timestamp: 'last_edited_time' },
      page_size: 20
    });
    var mainDb = prop_('NOTION_DB', DEFAULT_DB);
    (sr.results || []).forEach(function (p) {
      if (p.parent && (p.parent.database_id === mainDb || p.parent.database_id === QA_DS)) return;
      if (pages.some(function (x) { return x.id === p.id; })) return;
      var title = getPageTitle_(p);
      if (/議事|會議|進度|週報|工作|ミーティング|日報|業務/i.test(title) || (!dbs.length && pages.length < 5)) {
        pages.push(p);
      }
    });
  } catch (e) {
    console.log('Notion 搜尋近期頁面失敗：' + e);
  }

  return pages.slice(0, 6);
}

function extractQaFromDoc_(title, content, haveTitles) {
  var key = prop_('GEMINI_KEY');
  if (!key || !content) return [];
  var existingList = Object.keys(haveTitles).slice(0, 50).join('\n');
  var prompt = '你是一位企業知識庫助手。請根據以下會議記錄或工作進度的內文，提煉出適合加入公司知識庫的 1~3 個常見問答（Q&A）。\n' +
    '要求：\n' +
    '1. 輸出標準 JSON Array，不要附帶 Markdown 標籤，每個物件包含：\n' +
    '   - "q": 問題題目\n' +
    '   - "a": 完整答案\n' +
    '   - "cat": 分類（選一：公司概要、營業、設備、安全衛生、品質、人事、一般）\n' +
    '2. 題目不要與現有題目重複：\n' + existingList + '\n\n' +
    '標題：' + title + '\n' +
    '內文：\n' + content.slice(0, 4000);

  var url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + key;
  try {
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    });
    if (res.getResponseCode() !== 200) return [];
    var body = JSON.parse(res.getContentText());
    var txt = body.candidates && body.candidates[0] && body.candidates[0].content && body.candidates[0].content.parts[0].text;
    if (!txt) return [];
    var list = JSON.parse(txt);
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.log('Gemini 提煉 QA 失敗：' + err);
    return [];
  }
}

function getMonthlyStore_() {
  var raw = prop_('MONTHLY_QA_STORE', '{}');
  try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
}

function saveMonthlyStore_(store) {
  PropertiesService.getScriptProperties().setProperty('MONTHLY_QA_STORE', JSON.stringify(store));
}

function pushMessages_(to, messages) {
  if (!to || !messages || !messages.length) return;
  var token = prop_('LINE_TOKEN');
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: messages })
  });
}

function pushToAdmins_(messages) {
  var adm = admins_();
  if (!adm || !adm.length) return;
  adm.forEach(function (uid) { pushMessages_(uid, messages); });
}

function monthlyFlexMsg_(candidates) {
  var bubbles = candidates.slice(0, 10).map(function (c, idx) {
    return {
      type: 'bubble',
      size: 'kilo',
      header: {
        type: 'box',
        layout: 'vertical',
        paddingAll: 'md',
        backgroundColor: '#F3F4F6',
        contents: [
          { type: 'text', text: '💡 QA 候選 #' + (idx + 1), weight: 'bold', size: 'sm', color: '#10B981' },
          { type: 'text', text: '分類：' + (c.cat || '一般'), size: 'xs', color: '#6B7280', margin: 'xs' }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: 'md',
        contents: [
          { type: 'text', text: 'Q: ' + c.q, weight: 'bold', size: 'sm', wrap: true },
          { type: 'text', text: 'A: ' + c.a, size: 'xs', color: '#374151', wrap: true, maxLines: 6 },
          { type: 'text', text: '來源：' + (c.src || '議事錄/進度'), size: 'xxs', color: '#9CA3AF', margin: 'md', wrap: true }
        ]
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        paddingAll: 'sm',
        contents: [
          {
            type: 'button',
            style: 'primary',
            height: 'sm',
            color: '#10B981',
            action: {
              type: 'postback',
              label: '採用此題',
              data: 'act=adopt_qa&id=' + c.id,
              displayText: '採用：' + c.q.slice(0, 20)
            }
          },
          {
            type: 'button',
            style: 'secondary',
            height: 'sm',
            action: {
              type: 'postback',
              label: '忽略',
              data: 'act=reject_qa&id=' + c.id,
              displayText: '忽略：' + c.q.slice(0, 20)
            }
          }
        ]
      }
    };
  });

  return {
    type: 'flex',
    altText: '📋 抓取到 ' + candidates.length + ' 個新 QA 候選題目',
    contents: bubbles.length === 1 ? bubbles[0] : { type: 'carousel', contents: bubbles }
  };
}

function monthlyQaCmd_(ev, q) {
  if (!/^(抓新QA|每月QA|QA候選|議事錄QA)$/i.test(q)) return false;
  var uid = ev.source && ev.source.userId;
  if (!isAdmin_(uid) && admins_().length) {
    reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
    return true;
  }
  reply_(ev.replyToken, [{ type: 'text', text: '🔍 正在掃描議事錄與工作進度，提煉新 QA 候選中，請稍候...' }]);
  monthlyQaJob(uid);
  return true;
}

function monthlyQaPostback_(ev, data) {
  var mAdopt = /^act=adopt_qa&id=(.+)$/.exec(data);
  var mReject = /^act=reject_qa&id=(.+)$/.exec(data);
  if (!mAdopt && !mReject) return false;

  var userId = ev.source && ev.source.userId;
  if (!isAdmin_(userId) && admins_().length) {
    reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
    return true;
  }

  var store = getMonthlyStore_();
  var id = mAdopt ? mAdopt[1] : mReject[1];
  var cand = store[id];

  if (!cand) {
    reply_(ev.replyToken, [{ type: 'text', text: '⚠️ 此 QA 候選已處理或過期。' }]);
    return true;
  }

  if (mReject) {
    delete store[id];
    saveMonthlyStore_(store);
    reply_(ev.replyToken, [{ type: 'text', text: '🗑️ 已忽略 QA 候選：「' + cand.q + '」' }]);
    return true;
  }

  try {
    var db = prop_('NOTION_DB', DEFAULT_DB);
    var rt = function (s) {
      var a = [];
      s = String(s || '');
      for (var i = 0; i < s.length && a.length < 50; i += 1900) {
        a.push({ type: 'text', text: { content: s.slice(i, i + 1900) } });
      }
      return a;
    };
    notion_('pages', {
      parent: { database_id: db },
      properties: {
        '題目': { title: rt(cand.q).slice(0, 1) },
        '標準答案': { rich_text: rt(cand.a) },
        '分類': { select: { name: cand.cat || '營業' } },
        '狀態': { select: { name: '待確認' } },
        '來源檔案': { rich_text: rt(cand.src || '每月議事錄/進度') },
        '備註': { rich_text: rt('[每月自動推薦] 來源：' + (cand.url || cand.src || '')) }
      }
    });
    delete store[id];
    saveMonthlyStore_(store);
    var n = syncIndex();
    reply_(ev.replyToken, [{
      type: 'text',
      text: '✅ 已成功採用並寫入問卷資料庫！\n' +
            '【題目】' + cand.q + '\n' +
            '【分類】' + (cand.cat || '營業') + '\n' +
            '【狀態】待確認\n' +
            '索引已重新同步，目前共 ' + n + ' 筆。'
    }]);
  } catch (err) {
    reply_(ev.replyToken, [{ type: 'text', text: '⚠️ 寫入失敗：' + (err && err.message || err) }]);
  }
  return true;
}

function monthlyQaJob(targetUserId) {
  try {
    var pages = findRecentPages_();
    if (!pages || !pages.length) {
      var noPageMsg = [{ type: 'text', text: '本期未找到近期的議事錄或工作進度頁面。' }];
      if (targetUserId) pushMessages_(targetUserId, noPageMsg);
      else pushToAdmins_(noPageMsg);
      return;
    }

    var have = existingTitles_();
    var candidates = [];
    var store = getMonthlyStore_();

    pages.forEach(function (pg) {
      if (candidates.length >= 8) return;
      var title = getPageTitle_(pg);
      var body = bodyText_(pg.id, 0);
      if (!body || body.length < 30) return;
      var extracted = extractQaFromDoc_(title, body, have);
      extracted.forEach(function (item) {
        if (!item.q || have[item.q.trim()]) return;
        var candId = 'qa_' + Utilities.getUuid().slice(0, 8);
        var cand = {
          id: candId,
          q: String(item.q).trim(),
          a: String(item.a).trim(),
          cat: item.cat || '營業',
          src: title,
          url: pg.url || ''
        };
        candidates.push(cand);
        store[candId] = cand;
      });
    });

    saveMonthlyStore_(store);

    if (!candidates.length) {
      var noCandMsg = [{ type: 'text', text: '📋 已掃描近期議事錄與進度（共 ' + pages.length + ' 篇），未發現重複以外的新 QA 候選。' }];
      if (targetUserId) pushMessages_(targetUserId, noCandMsg);
      else pushToAdmins_(noCandMsg);
      return;
    }

    var flexMsg = monthlyFlexMsg_(candidates);
    var notifyMsg = [
      { type: 'text', text: '📢 每月 QA 自動抓取完成！從議事錄與工作進度提煉出 ' + candidates.length + ' 筆新題目候選，請管理員審核採用：' },
      flexMsg
    ];

    if (targetUserId) {
      pushMessages_(targetUserId, notifyMsg);
    } else {
      pushToAdmins_(notifyMsg);
    }
  } catch (err) {
    console.log('monthlyQaJob 失敗：' + (err && err.stack || err));
    var errMsg = [{ type: 'text', text: '⚠️ 抓取新 QA 候選失敗：' + (err && err.message || err) }];
    if (targetUserId) pushMessages_(targetUserId, errMsg);
    else pushToAdmins_(errMsg);
  }
}