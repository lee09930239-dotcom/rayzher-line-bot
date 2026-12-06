/* ---------- 自動中日翻譯（Gemini） ---------- */
function ensureLangProps_() {
  var db = prop_('NOTION_DB', DEFAULT_DB);
  var dbInfo = notion_('databases/' + db, null, 'get');
  var props = (dbInfo && dbInfo.properties) || {};
  var missing = {};
  ['題目_中文', '題目_日文', '答案_中文', '答案_日文'].forEach(function (k) {
    if (!props[k]) missing[k] = { rich_text: {} };
  });
  if (Object.keys(missing).length > 0) {
    notion_('databases/' + db, { properties: missing }, 'patch');
  }
}

function toRichText_(text) {
  var str = String(text || '');
  if (!str) return { rich_text: [] };
  var chunks = [];
  for (var i = 0; i < str.length; i += 2000) {
    chunks.push({ type: 'text', text: { content: str.slice(i, i + 2000) } });
  }
  return { rich_text: chunks };
}

function callGemini_(prompt, apiKey) {
  var models = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  for (var i = 0; i < models.length; i++) {
    try {
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + models[i] + ':generateContent?key=' + apiKey;
      var payload = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: 'application/json'
        }
      };
      var res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify(payload)
      });
      if (res.getResponseCode() === 200) {
        var json = JSON.parse(res.getContentText());
        var cand = json.candidates && json.candidates[0];
        if (!cand || cand.finishReason !== 'STOP') return null;
        var text = cand.content && cand.content.parts && cand.content.parts[0] && cand.content.parts[0].text;
        if (!text) return null;
        return JSON.parse(text);
      }
    } catch (e) {
      console.log('Gemini model ' + models[i] + ' 錯誤：' + e);
    }
  }
  return null;
}

// 每次最多叫 Gemini 15 次（免費額度）；原文語言看「題目」有沒有假名（答案裡常有日文公司名，不拿來判斷）
function fillTranslations() {
  var apiKey = prop_('GEMINI_KEY');
  if (!apiKey) return;
  ensureLangProps_();
  var rows = rows_(), calls = 0;
  for (var i = 0; i < rows.length && calls < 15; i++) {
    var r = rows[i], id = r[0], q = String(r[1] || ''), a = String(r[2] || '');
    var t = { qZh: String(r[6] || ''), qJa: String(r[7] || ''), aZh: String(r[8] || ''), aJa: String(r[9] || '') };
    if (!q && !a) continue;
    var isJa = /[぀-ヿ]/.test(q || a);
    var src = isJa ? 'Ja' : 'Zh', dst = isJa ? 'Zh' : 'Ja';
    var needSrc = !t['q' + src] || (a && !t['a' + src]);
    var needDst = !t['q' + dst] || (a && !t['a' + dst]);
    if (!needSrc && !needDst) continue;
    if (!t['q' + src]) t['q' + src] = q;
    if (!t['a' + src]) t['a' + src] = a;
    if (needDst) {
      calls++;
      var res = callGemini_((isJa ? '請將以下日文問答翻譯成台灣繁體中文。' : '請將以下中文問答翻譯成自然的商務日文。') +
        '請只回覆 JSON 格式 {"q":"翻譯後的題目","a":"翻譯後的答案"}（沒有答案就回空字串）。\n題目：' + q + '\n答案：' + a, apiKey);
      if (!res || !res.q) continue;
      t['q' + dst] = res.q;
      t['a' + dst] = res.a || '';
    }
    notion_('pages/' + id, { properties: {
      '題目_中文': toRichText_(t.qZh), '題目_日文': toRichText_(t.qJa),
      '答案_中文': toRichText_(t.aZh), '答案_日文': toRichText_(t.aJa) } }, 'patch');
  }
}
