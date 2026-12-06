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

function fillTranslations() {
  var apiKey = prop_('GEMINI_KEY');
  if (!apiKey) return;
  ensureLangProps_();
  var rows = rows_();
  var count = 0;
  for (var i = 0; i < rows.length; i++) {
    if (count >= 15) break;
    var row = rows[i];
    var id = row[0];
    var q = String(row[1] || '');
    var a = String(row[2] || '');
    var qZh = String(row[6] || '');
    var qJa = String(row[7] || '');
    var aZh = String(row[8] || '');
    var aJa = String(row[9] || '');

    if (!q && !a) continue;

    var isJa = /[぀-ヿ]/.test(q + a);
    var needZh = !qZh || !aZh;
    var needJa = !qJa || !aJa;

    if (isJa) {
      if (!needZh && !needJa) continue;
      var targetQJa = qJa || q;
      var targetAJa = aJa || a;
      var targetQZh = qZh;
      var targetAZh = aZh;

      if (needZh) {
        var prompt = '請將以下日文問答翻譯成台灣繁體中文。請只回覆 JSON 格式 {"q":"翻譯後的題目","a":"翻譯後的答案"}。\n題目：' + q + '\n答案：' + a;
        var res = callGemini_(prompt, apiKey);
        if (!res || !res.q || !res.a) continue;
        targetQZh = res.q;
        targetAZh = res.a;
      }

      var patchProps = {
        '題目_中文': toRichText_(targetQZh),
        '題目_日文': toRichText_(targetQJa),
        '答案_中文': toRichText_(targetAZh),
        '答案_日文': toRichText_(targetAJa)
      };
      notion_('pages/' + id, { properties: patchProps }, 'patch');
      count++;
    } else {
      if (!needZh && !needJa) continue;
      var targetQZh = qZh || q;
      var targetAZh = aZh || a;
      var targetQJa = qJa;
      var targetAJa = aJa;

      if (needJa) {
        var prompt = '請將以下中文問答翻譯成自然的商務日文。請只回覆 JSON 格式 {"q":"翻譯後的題目","a":"翻譯後的答案"}。\n題目：' + q + '\n答案：' + a;
        var res = callGemini_(prompt, apiKey);
        if (!res || !res.q || !res.a) continue;
        targetQJa = res.q;
        targetAJa = res.a;
      }

      var patchProps = {
        '題目_中文': toRichText_(targetQZh),
        '題目_日文': toRichText_(targetQJa),
        '答案_中文': toRichText_(targetAZh),
        '答案_日文': toRichText_(targetAJa)
      };
      notion_('pages/' + id, { properties: patchProps }, 'patch');
      count++;
    }
  }
}
