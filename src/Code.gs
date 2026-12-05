// RayZher LINE Bot 主程式（由 gas/Loader.gs 從 GitHub 載入）
// v0.0.1 = 接線測試用：收到文字就回「收到：…」，確認 LINE → GAS → 回覆 這條路通了。
// 正式功能（知識庫關鍵字搜尋、部門選單、每小時索引同步）之後依 spec 補上。
var SERVER_VER = 'v0.0.1';

function doPost(e) {
  var body = JSON.parse(e.postData.contents || '{}');
  (body.events || []).forEach(function (ev) {
    if (ev.type === 'message' && ev.message.type === 'text') {
      reply_(ev.replyToken, [{ type: 'text', text: '收到：' + ev.message.text + '\n（' + SERVER_VER + ' 接線測試中）' }]);
    }
  });
  return ContentService.createTextOutput('ok');
}

function setup() { console.log('setup：' + SERVER_VER + ' 尚無需要設定的項目'); }
function syncIndex() {}

function reply_(token, messages) {
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + PropertiesService.getScriptProperties().getProperty('LINE_TOKEN') },
    payload: JSON.stringify({ replyToken: token, messages: messages })
  });
}
