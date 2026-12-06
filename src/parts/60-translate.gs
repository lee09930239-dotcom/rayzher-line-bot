function ensureLangProps_() {
  var db = prop_('NOTION_DB', DEFAULT_DB);
  var r = notion_('databases/' + db, {}, 'get');
  var props = r.properties || {};
  var missing = {};
  ['題目_中文', '題目_日文', '答案_中文', '答案_日文'].forEach(function (p) {
    if (!props[p]) missing[p] = { rich_text: {} };
  });
  if (Object.keys(missing).length > 0) {
    notion_('databases/' + db, { properties: missing }, 'patch');
  }
}

function chunkText_(str, size) {
  var res = [];
  var s = String(str || '');
  for (var i = 0; i < s.length; i += size) {
    res.push({ type: 'text', text: { content: s.slice(i, i + size) } });
  }
  if (res.length === 0) res.push({ type: 'text', text: { content: '' } });
  return res;
}

function callGemini_(prompt) {
  var key = prop_('GEMINI_KEY');
  if (!key) return null;
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + key;
  var payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: 'application/json'
    }
  };
  var r = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify(payload)
  });
  if (r.getResponseCode() !== 200) return null;
  var data = JSON.parse(r.getContentText());
  var cand = (data.candidates || [])[0];
  if (!cand || cand.finishReason !== 'STOP') return null;
  var part = ((cand.content || {}.parts || [])[0]) || (cand.content && cand.content.parts && cand.content.parts[0]);
  var text = part && part.text ? part.text : '';
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function fillTranslations() {
  var key = prop_('GEMINI_KEY');
  if (!key) return;
  ensureLangProps_();
  var db = prop_('NOTION_DB', DEFAULT_DB);
  var rows = rows_();
  var count = 0;

  for (var i = 0; i < rows.length && count < 15; i++) {
    var row = rows[i];
    var id = row[0];
    var qText = row[1];
    var aText = row[2];

    var pg = notion_('pages/' + id, {}, 'get');
    var pr = pg.properties || {};
    var qZh = txt_(pr['題目_中文']);
    var qJa = txt_(pr['題目_日文']);
    var aZh = txt_(pr['答案_中文']);
    var aJa = txt_(pr['答案_日文']);

    if (qZh && qJa && aZh && aJa) continue;

    var isJa = /[぀-ヿ]/.test(qText + aText);
    var origQ = qText;
    var origA = aText;
    var targetLang = isJa ? '台灣繁體中文' : '自然的商務日文';

    var prompt = '請將以下Q&A翻譯成' + targetLang + '，並以 JSON 格式回覆，key 分別為 q 與 a。
Q: ' + origQ + '

A: ' + origA;
    var trans = callGemini_(prompt);
    if (!trans) continue;

    var patchQZh = isJa ? trans.q : origQ;
    var patchQJa = isJa ? origQ : trans.q;
    var patchAZh = isJa ? trans.a : origA;
    var patchAJa = isJa ? origA : trans.a;

    notion_('pages/' + id, {
      properties: {
        '題目_中文': { rich_text: chunkText_(patchQZh, 2000) },
        '題目_日文': { rich_text: chunkText_(patchQJa, 2000) },
        '答案_中文': { rich_text: chunkText_(patchAZh, 2000) },
        '答案_日文': { rich_text: chunkText_(patchAJa, 2000) }
      }
    }, 'patch');
    count++;
  }
}
