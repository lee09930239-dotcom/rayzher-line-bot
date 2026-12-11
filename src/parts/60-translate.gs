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

// 先試 flash，失敗（額度、格式不對、被截斷）就換 flash-lite；每次失敗都寫 log，方便在 GAS「執行作業」看原因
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
      var code = res.getResponseCode();
      if (code !== 200) { console.log('Gemini ' + models[i] + ' HTTP ' + code + '：' + res.getContentText().slice(0, 200)); continue; }
      var json = JSON.parse(res.getContentText());
      var cand = json.candidates && json.candidates[0];
      var text = cand && cand.content && cand.content.parts && cand.content.parts[0] && cand.content.parts[0].text;
      if (!cand || cand.finishReason !== 'STOP' || !text) { console.log('Gemini ' + models[i] + ' 沒有完整回覆：' + (cand && cand.finishReason)); continue; }
      return JSON.parse(text);
    } catch (e) {
      console.log('Gemini model ' + models[i] + ' 錯誤：' + e);
    }
  }
  return null;
}

// 補中日翻譯：一次叫 Gemini 翻 8 題（以前一次 1 題、每小時最多 15 題，又一直重試同幾題，後面的題目永遠輪不到）。
// 原文語言看「題目」有沒有假名（答案裡常有日文公司名，不拿來判斷）。
// 翻好的同時寫回 Notion 和索引表，切換語言馬上生效，不用等下一次同步。
var TR_BATCH = 8, TR_MAX_CALLS = 15;
function fillTranslations() {
  var apiKey = prop_('GEMINI_KEY');
  if (!apiKey) { console.log('沒有設定 GEMINI_KEY，跳過自動翻譯'); return 0; }
  ensureLangProps_();
  var sh = sheet_(), rows = rows_(), jobs = { Ja: [], Zh: [] }, saved = 0, calls = 0;
  function save(job) {
    var t = job.t;
    notion_('pages/' + job.id, { properties: {
      '題目_中文': toRichText_(t.qZh), '題目_日文': toRichText_(t.qJa),
      '答案_中文': toRichText_(t.aZh), '答案_日文': toRichText_(t.aJa) } }, 'patch');
    sh.getRange(job.row + 2, 7, 1, 4).setValues([[t.qZh, t.qJa, t.aZh.slice(0, 45000), t.aJa.slice(0, 45000)]]);
    saved++;
  }
  rows.forEach(function (r, idx) {
    var q = String(r[1] || ''), a = String(r[2] || '');
    if (!q && !a) return;
    var t = { qZh: String(r[6] || ''), qJa: String(r[7] || ''), aZh: String(r[8] || ''), aJa: String(r[9] || '') };
    var src = /[぀-ヿ]/.test(q || a) ? 'Ja' : 'Zh', dst = src === 'Ja' ? 'Zh' : 'Ja';
    var needSrc = !t['q' + src] || (a && !t['a' + src]);
    var needDst = !t['q' + dst] || (a && !t['a' + dst]);
    if (!needSrc && !needDst) return;
    if (!t['q' + src]) t['q' + src] = q;
    if (!t['a' + src]) t['a' + src] = a;
    var job = { id: r[0], row: idx, t: t, q: q, a: a, dst: dst };
    if (needDst) jobs[src].push(job);
    else { try { save(job); } catch (e) { console.log('寫入失敗 ' + job.id + '：' + e); } }
  });
  ['Ja', 'Zh'].forEach(function (src) {
    var list = jobs[src];
    for (var k = 0; k < list.length && calls < TR_MAX_CALLS; k += TR_BATCH) {
      var batch = list.slice(k, k + TR_BATCH);
      if (calls++) Utilities.sleep(4500);   // 免費額度每分鐘約 10～15 次，放慢一點
      var res = callGemini_((src === 'Ja' ? '請將以下日文問答翻譯成台灣繁體中文。' : '請將以下中文問答翻譯成自然的商務日文。') +
        '公司名、人名、型號、數字照原文。請只回覆 JSON：{"items":[{"i":編號,"q":"翻譯後的題目","a":"翻譯後的答案"}]}（沒有答案就回空字串），每一題都要回。\n' +
        JSON.stringify(batch.map(function (j, n) { return { i: n, q: j.q, a: j.a }; })), apiKey);
      var items = (res && res.items) || [];
      if (!items.length) { console.log('這批翻譯失敗，下次再試（' + batch.length + ' 題）'); continue; }
      items.forEach(function (it) {
        var job = batch[it && it.i];
        if (!job || !it.q) return;
        job.t['q' + job.dst] = String(it.q);
        job.t['a' + job.dst] = String(it.a || '');
        try { save(job); } catch (e) { console.log('寫入失敗 ' + job.id + '：' + e); }
      });
    }
  });
  console.log('自動翻譯：寫入 ' + saved + ' 題，呼叫 Gemini ' + calls + ' 次');
  return saved;
}
