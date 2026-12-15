/**
 * RayZher LINE Bot・載入器（只貼這一次，之後不用再改、不用再部署）
 * 真正的程式在 GitHub：rayzher-line-bot/src/Code.gs，GitHub 更新後最慢 5 分鐘自動換新版。
 * 想馬上換新版：在編輯器選 refreshCode → 執行。
 * 新版出問題想退回：指令碼屬性加 CODE_REF＝舊版 commit 代號，再執行 refreshCode；刪掉 CODE_REF 就回到最新版。
 * 指令碼屬性：LINE_TOKEN（長期 Channel access token）、NOTION_KEY
 */
const GH = { repo: 'lee09930239-dotcom/rayzher-line-bot', path: 'src/Code.gs', ttl: 300 };
let APP_ = null;

function doPost(e) { return app_().doPost(e); }
function doGet() { return ContentService.createTextOutput('RayZher LINE Bot OK ' + app_().ver); }
function setup() { return app_().setup(); }           // 第一次執行：建索引表、排每小時同步
function syncIndex() { return app_().syncIndex(); }   // 每小時自動執行
function dailyQuizPush() { return app_().dailyQuizPush(); } // 每日測驗推播（平日 08:30 JST）
function setupQuizTrigger() { return app_().setupQuizTrigger(); } // 建立每日測驗觸發
function refreshCode() { CacheService.getScriptCache().remove('SRC'); APP_ = null; app_(); console.log('OK：已重新從 GitHub 讀取程式，版本 ' + APP_.ver); }

// 不會被執行：讓 Google 一次給齊 GitHub 上程式要用的權限
function permissions_() {
  DriveApp.getRootFolder(); DriveApp.createFile('', ''); SpreadsheetApp.create(''); UrlFetchApp.fetch('');
  LockService.getScriptLock(); CacheService.getScriptCache(); ContentService.createTextOutput(''); ScriptApp.getProjectTriggers();
}

function app_() {
  if (!APP_) APP_ = new Function(src_() + '\n;return { doPost: doPost, setup: setup, syncIndex: syncIndex, dailyQuizPush: dailyQuizPush, setupQuizTrigger: setupQuizTrigger, ver: SERVER_VER };')();
  return APP_;
}
function src_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('SRC');
  if (hit) return hit;
  const ref = PropertiesService.getScriptProperties().getProperty('CODE_REF') || 'main';
  let s = '';
  try {
    const r = UrlFetchApp.fetch('https://raw.githubusercontent.com/' + GH.repo + '/' + ref + '/' + GH.path + '?t=' + Date.now(), { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) s = r.getContentText('UTF-8');
  } catch (e) {}
  const bak = backupFile_();
  if (s && s.indexOf('SERVER_VER') >= 0) {
    if (s.length < 95000) cache.put('SRC', s, GH.ttl);
    if (bak.getBlob().getDataAsString('UTF-8') !== s) bak.setContent(s);
    return s;
  }
  s = bak.getBlob().getDataAsString('UTF-8');   // GitHub 連不到時用上一次的版本
  if (!s) throw new Error('GitHub 讀不到程式，也沒有備份');
  return s;
}
function backupFile_() {
  const name = 'RayZherLINEBot_程式備份(勿刪).js';
  const it = DriveApp.getFilesByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFile(name, '', MimeType.PLAIN_TEXT);
}
