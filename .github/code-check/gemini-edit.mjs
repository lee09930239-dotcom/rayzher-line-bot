// Gemini 改程式（給 .github/workflows/gemini-task.yml 用）：直接呼叫 Gemini API，不用 Gemini CLI。
// 1) 給 Gemini 任務＋檔案清單，讓它選要改的檔（最多 3 個）
// 2) 給它那幾個檔的內容，要它回「找這段 → 換成這段」的 JSON（只改需要的地方，不會整份重寫、不會被截斷）
// 3) 套用；找不到原文就不改並回報。結果寫到 /tmp/gemini-summary.txt、錯誤寫到 /tmp/gemini-error.txt
// 多步驟：Issue 內文用「## 步驟 1」「## 步驟 2」…分段時，依序每步各做 1)〜3)（每步最多 3 個檔），全部改在同一個分支、開一個 PR。
//         前面的共同說明會帶給每一步；某一步失敗就停，已完成的步驟照樣開 PR。
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const key = process.env.GEMINI_API_KEY;
const body0 = process.env.TASK_BODY || '';
const parts = body0.split(/^(?=#{2,3}\s*步驟)/m);
const common = parts.length > 1 ? parts.shift() : '';
const steps = parts.length ? parts : [body0];
const taskOf = st => `標題：${process.env.TASK_TITLE || ''}\n內容：\n${common}${st}\n補充：\n${process.env.TASK_COMMENT || ''}`;
const rules = fs.existsSync('GEMINI.md') ? fs.readFileSync('GEMINI.md', 'utf8') : '';
const fail = m => { fs.writeFileSync('/tmp/gemini-error.txt', m); console.log('錯誤：' + m); process.exit(0); };
if (!key) fail('沒有設定 GEMINI_API_KEY');

const TEXT = /\.(js|gs|mjs|html|css|json|md|py|txt|yml|yaml|webmanifest)$/i;
const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n')
  .filter(f => f && TEXT.test(f) && !f.startsWith('.github/') && fs.statSync(f).size < 300000);

async function ask(prompt) {
  const models = (process.env.GEMINI_MODELS || 'gemini-flash-latest,gemini-3.5-flash,gemini-3.5-flash-lite,gemini-flash-lite-latest').split(',');
  const errs = [];
  for (const m of models) for (let tryN = 0; tryN < 2; tryN++) {
    if (tryN) await new Promise(ok => setTimeout(ok, 20000));   // 503 忙線：等 20 秒再試一次
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 65536, responseMimeType: 'application/json' } })
      });
    } catch (x) {   // 例如 5 分鐘沒回應（Headers Timeout）→ 換下一個模型
      errs.push(`${m}: 連線失敗／逾時（${String(x.cause && x.cause.code || x.message).slice(0, 60)}）`);
      break;
    }
    const j = await r.json().catch(() => ({}));
    const c = j?.candidates?.[0] || {};
    const t = (c.content?.parts || []).map(p => p.text || '').join('').trim();
    if (r.ok && t && c.finishReason === 'STOP') {
      const body = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
      try { return JSON.parse(body); } catch {}
      // 常見壞法：程式裡的 \s、\d 等沒有寫成 \\s → JSON 不合法。把不合法的反斜線補成兩個再試一次
      try { return JSON.parse(body.replace(/\\([\s\S])/g, (all, ch) => '"\\/bfnrtu'.includes(ch) ? all : '\\\\' + ch)); } catch (x) { errs.push(`${m}: 回傳不是 JSON（長度 ${t.length} 字；${String(x.message).slice(0, 80)}）`); break; }
    }
    const why = c.finishReason === 'MAX_TOKENS' ? '輸出太長被截斷，任務請拆小' : (j?.error?.message || '');
    if (r.status === 503 && !tryN) continue;
    errs.push(`${m}: HTTP ${r.status} ${c.finishReason || ''} ${why}`.slice(0, 200));
    break;
  }
  throw new Error('Gemini 沒有可用的回應（' + errs.join('；') + '）。若是任務太大，請把 Issue 拆成一次只改一兩個檔案的小任務。');
}

async function runStep(task) {

  const pick = await ask(`你要在一個程式 repo 裡完成以下任務。先只選出需要修改的檔案（最多 3 個；要新增檔案就寫新檔名）。
  這個 repo 的規則（選檔時要遵守，例如有些檔是自動產生的、不能直接改）：
  ${rules}
  回 JSON：{"files":["路徑", ...]}
  任務：
  ${task}

  repo 檔案清單：
  ${files.join('\n')}`);
  const chosen = (pick.files || []).slice(0, 3);
  if (!chosen.length) throw new Error('Gemini 沒有選到要改的檔案');

  const shown = chosen.map(f => `===== ${f} =====\n${fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '（新檔案，目前不存在）'}`).join('\n\n');
  const res = await ask(`你要在一個程式 repo 裡完成以下任務。遵守規則：
  ${rules}

  任務：
  ${task}

  只用「找這段 → 換成這段」的方式修改，不要整份重寫。回 JSON：
  {"edits":[{"file":"路徑","search":"原檔中一字不差、而且只出現一次的一段文字（要包含足夠前後文）","replace":"換成的文字"}],"summary":"一兩句繁體中文說明改了什麼"}
  新增檔案時 search 給空字串、replace 給整個檔案內容。

  檔案內容：
  ${shown}`);

  const done = [], bad = [];
  for (const e of res.edits || []) {
    if (!e || typeof e.file !== 'string' || e.file.startsWith('.github/') || e.file.includes('..')) { bad.push(`${e && e.file}：不允許的路徑`); continue; }
    if (!e.search) {
      if (fs.existsSync(e.file)) { bad.push(`${e.file}：檔案已存在，不能整份覆蓋`); continue; }
      fs.mkdirSync(e.file.split('/').slice(0, -1).join('/') || '.', { recursive: true });
      fs.writeFileSync(e.file, e.replace || ''); done.push(e.file + '（新增）'); continue;
    }
    if (!fs.existsSync(e.file)) { bad.push(`${e.file}：檔案不存在`); continue; }
    const src = fs.readFileSync(e.file, 'utf8');
    const n = src.split(e.search).length - 1;
    if (n !== 1) { bad.push(`${e.file}：要找的原文出現 ${n} 次（要剛好 1 次）`); continue; }
    fs.writeFileSync(e.file, src.replace(e.search, () => e.replace ?? '')); done.push(e.file);
  }
  return { summary: `${res.summary || '（無說明）'}\n改了：${done.join('、') || '無'}${bad.length ? '\n沒套用：' + bad.join('；') : ''}`, done, bad };
}

const out = [];
let anyDone = false, err = '';
for (let k = 0; k < steps.length; k++) {
  const label = steps.length > 1 ? `【步驟 ${k + 1}/${steps.length}】` : '';
  try {
    const r = await runStep(taskOf(steps[k]));
    out.push(label + r.summary);
    if (r.done.length) anyDone = true;
    if (!r.done.length && r.bad.length) { err = label + r.bad.join('；'); break; }
  } catch (x) { err = label + x.message; break; }
}
if (err && steps.length > 1) out.push(`⚠️ 在 ${err.slice(0, 12)} 停下來了，後面的步驟沒做。`);
fs.writeFileSync('/tmp/gemini-summary.txt', out.join('\n\n'));
if (err && (!anyDone || steps.length > 1)) fs.writeFileSync('/tmp/gemini-error.txt', err);
console.log(out.join('\n\n'), err);
