function kbPushReview_() {
  pushMsgs_(uid, msgs);
}

function pushMsgs_(to, messages) {
  var token = PropertiesService.getScriptProperties().getProperty('LINE_TOKEN');
  var url = 'https://api.line.me/v2/bot/message/push';
  var payload = {
    to: to,
    messages: messages
  };
  var options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: 'Bearer ' + token
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };
  var res = UrlFetchApp.fetch(url, options);
  var code = res.getResponseCode();
  if (code !== 200) {
    console.log(code, res.getContentText().slice(0, 300));
  }
}
