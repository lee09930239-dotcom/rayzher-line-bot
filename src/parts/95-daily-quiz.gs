/**
 * RayZher 每日測驗模組（管材學習）v1.0.2
 */

function quizHash_(str) {
  var h = 0;
  for (var i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
  }
  return 'q_' + Math.abs(h);
}

function getQuizSpreadsheet_() {
  var prop = PropertiesService.getScriptProperties();
  var sheetId = prop.getProperty('QUIZ_SHEET');
  if (!sheetId) return null;
  try {
    return SpreadsheetApp.openById(sheetId);
  } catch (e) {
    console.log('開啟 QUIZ_SHEET 失敗: ' + e);
    return null;
  }
}

function getQuizBank_() {
  var ss = getQuizSpreadsheet_();
  if (!ss) return [];
  var sheet = ss.getSheetByName('題庫') || ss.getSheets()[0];
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var colCount = sheet.getLastColumn();
  if (colCount < 2) return [];
  var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, colCount).getValues();
  var bank = [];
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var cat = String(r[0] || '').trim();
    var q = String(r[1] || '').trim();
    var a = String(r[2] || '').trim();
    var note = r.length > 3 ? String(r[3] || '').trim() : '';
    var explain = r.length > 4 ? String(r[4] || '').trim() : '';
    if (q && a) {
      bank.push({ id: quizHash_(q), cat: cat, q: q, a: a, note: note, explain: explain });
    }
  }
  return bank;
}

function findQuizById_(qid) {
  var bank = getQuizBank_();
  for (var i = 0; i < bank.length; i++) {
    if (bank[i].id === qid) return bank[i];
  }
  return null;
}

function getQuizLogSheet_() {
  var ss = getQuizSpreadsheet_();
  if (!ss) return null;
  var sheet = ss.getSheetByName('quiz_log');
  if (!sheet) {
    sheet = ss.insertSheet('quiz_log');
    sheet.appendRow(['日期', 'userId', '題目', '結果']);
  }
  return sheet;
}

function logQuizResult_(userId, question, result) {
  var sheet = getQuizLogSheet_();
  if (sheet) {
    var nowStr = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm:ss');
    sheet.appendRow([nowStr, userId, question, result]);
  }
}

function pickNextQuiz_(userId) {
  var bank = getQuizBank_();
  if (!bank.length) return null;

  var sheet = getQuizLogSheet_();
  var userLogs = [];
  if (sheet && sheet.getLastRow() > 1) {
    var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
    for (var i = 0; i < data.length; i++) {
      if (String(data[i][1]) === String(userId)) {
        userLogs.push({
          q: String(data[i][2]),
          res: String(data[i][3])
        });
      }
    }
  }

  var answeredTitles = {};
  for (var j = userLogs.length - 1; j >= 0; j--) {
    var t = userLogs[j].q;
    answeredTitles[t] = true;
    if (Object.keys(answeredTitles).length >= bank.length) {
      answeredTitles = {};
      break;
    }
  }

  var candidates = bank.filter(function (item) { return !answeredTitles[item.q]; });
  if (!candidates.length) candidates = bank.slice();

  var unfamiliarCount = {};
  for (var k = 0; k < userLogs.length; k++) {
    if (userLogs[k].res === '不熟') {
      unfamiliarCount[userLogs[k].q] = (unfamiliarCount[userLogs[k].q] || 0) + 1;
    }
  }

  var weighted = [];
  for (var c = 0; c < candidates.length; c++) {
    var item = candidates[c];
    var weight = 1 + (unfamiliarCount[item.q] || 0) * 2;
    for (var w = 0; w < weight; w++) {
      weighted.push(item);
    }
  }

  var idx = Math.floor(Math.random() * weighted.length);
  return weighted[idx];
}

function makeQuizQuestionMsg_(quiz) {
  return {
    type: 'flex',
    altText: '【RayZher 每日測驗】' + quiz.q,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#1E3A8A',
        contents: [
          { type: 'text', text: '📝 RayZher 管材學習測驗', color: '#FFFFFF', weight: 'bold', size: 'sm' }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: [
          { type: 'text', text: quiz.q, wrap: true, size: 'md', weight: 'bold', color: '#111827' },
          { type: 'text', text: '依單價表整理，未經現場確認', size: 'xxs', color: '#9CA3AF', margin: 'lg' }
        ]
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: '#2563EB',
            action: {
              type: 'postback',
              label: '看答案',
              data: 'quiz_act=ans&qid=' + quiz.id
            }
          }
        ]
      }
    }
  };
}

function makeQuizAnswerMsg_(quiz) {
  var bodyContents = [
    { type: 'text', text: '題目：' + quiz.q, wrap: true, size: 'xs', color: '#4B5563' },
    { type: 'separator' },
    { type: 'text', text: quiz.a, wrap: true, size: 'md', weight: 'bold', color: '#111827' }
  ];
  if (quiz.explain) {
    bodyContents.push({ type: 'text', text: '📖 ' + quiz.explain, wrap: true, size: 'md', color: '#111827' });
  }
  if (quiz.note) {
    bodyContents.push({ type: 'text', text: quiz.note, wrap: true, size: 'xs', color: '#6B7280' });
  }
  bodyContents.push({ type: 'text', text: '依單價表整理，未經現場確認', size: 'xxs', color: '#9CA3AF', margin: 'lg' });

  return {
    type: 'flex',
    altText: '【測驗答案】' + quiz.q,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#065F46',
        contents: [
          { type: 'text', text: '💡 標準答案', color: '#FFFFFF', weight: 'bold', size: 'sm' }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: bodyContents
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'md',
        contents: [
          {
            type: 'button',
            style: 'secondary',
            action: {
              type: 'postback',
              label: '記得',
              data: 'quiz_act=fb&res=記得&qid=' + quiz.id
            }
          },
          {
            type: 'button',
            style: 'primary',
            color: '#DC2626',
            action: {
              type: 'postback',
              label: '不熟',
              data: 'quiz_act=fb&res=不熟&qid=' + quiz.id
            }
          }
        ]
      }
    }
  };
}

function getQuizSubscribers_() {
  var prop = PropertiesService.getScriptProperties();
  var raw = prop.getProperty('QUIZ_SUBSCRIBERS') || '[]';
  try {
    return JSON.parse(raw);
  } catch (e) {
    return [];
  }
}

function addQuizSubscriber_(userId) {
  if (!userId) return false;
  var list = getQuizSubscribers_();
  if (list.indexOf(userId) === -1) {
    list.push(userId);
    PropertiesService.getScriptProperties().setProperty('QUIZ_SUBSCRIBERS', JSON.stringify(list));
  }
  return true;
}

function removeQuizSubscriber_(userId) {
  if (!userId) return false;
  var list = getQuizSubscribers_();
  var idx = list.indexOf(userId);
  if (idx !== -1) {
    list.splice(idx, 1);
    PropertiesService.getScriptProperties().setProperty('QUIZ_SUBSCRIBERS', JSON.stringify(list));
  }
  return true;
}

function getQuizPushKey_() {
  return 'QUIZ_PUSH_' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMM');
}

function canSendPush_() {
  var key = getQuizPushKey_();
  var count = parseInt(PropertiesService.getScriptProperties().getProperty(key) || '0', 10);
  if (count >= 60) {
    console.log('本月測驗推播次數已達上限(' + count + ' >= 60)，停止推播');
    return false;
  }
  return true;
}

function recordSendPush_() {
  var key = getQuizPushKey_();
  var prop = PropertiesService.getScriptProperties();
  var count = parseInt(prop.getProperty(key) || '0', 10);
  prop.setProperty(key, String(count + 1));
}

function pushQuizMsg_(userId, msg) {
  if (!canSendPush_()) {
    console.log('推播已達上限，取消發送');
    return false;
  }
  var payload = {
    to: userId,
    messages: Array.isArray(msg) ? msg : [msg]
  };
  var res = null;
  if (typeof line_ === 'function') {
    res = line_('message/push', payload);
  } else {
    var token = PropertiesService.getScriptProperties().getProperty('LINE_TOKEN');
    res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  }
  recordSendPush_();
  return res;
}

function dailyQuizPush() {
  var now = new Date();
  var dayOfWeek = parseInt(Utilities.formatDate(now, 'Asia/Tokyo', 'u'), 10);
  if (dayOfWeek > 5) {
    console.log('週末不推播每日測驗');
    return;
  }
  var todayStr = Utilities.formatDate(now, 'Asia/Tokyo', 'yyyy-MM-dd');
  var subscribers = getQuizSubscribers_();
  if (!subscribers || !subscribers.length) {
    console.log('無測驗訂閱者');
    return;
  }
  var prop = PropertiesService.getScriptProperties();
  for (var i = 0; i < subscribers.length; i++) {
    var uid = subscribers[i];
    var lastPushKey = 'QUIZ_LAST_PUSH_' + uid;
    if (prop.getProperty(lastPushKey) === todayStr) {
      continue;
    }
    var quiz = pickNextQuiz_(uid);
    if (!quiz) {
      console.log('題庫無內容或選題失敗');
      break;
    }
    if (!canSendPush_()) {
      console.log('推播已達上限，中斷推播');
      break;
    }
    try {
      var msg = makeQuizQuestionMsg_(quiz);
      pushQuizMsg_(uid, msg);
      prop.setProperty(lastPushKey, todayStr);
    } catch (err) {
      console.log('推播失敗 userId: ' + uid + ', ' + err);
    }
  }
}

function handleQuizCmd_(ev, q) {
  var userId = ev.source && ev.source.userId;
  if (q === '測驗開始') {
    addQuizSubscriber_(userId);
    reply_(ev.replyToken, [{
      type: 'text',
      text: '✅ 已成功訂閱 RayZher 每日測驗（' + SERVER_VER + '）！\n平日 08:30（日本時間）將為您推播一題管材學習測驗。\n隨時可輸入「測驗停止」取消，或輸入「測驗」立刻練習。'
    }]);
    return true;
  }
  if (q === '測驗停止') {
    removeQuizSubscriber_(userId);
    reply_(ev.replyToken, [{
      type: 'text',
      text: '已停止 RayZher 每日測驗訂閱。若想再次開始，隨時輸入「測驗開始」即可！'
    }]);
    return true;
  }
  if (q === '測驗') {
    var bank = getQuizBank_();
    if (!bank || !bank.length) {
      reply_(ev.replyToken, [{ type: 'text', text: '題庫還沒有內容' }]);
      return true;
    }
    var quiz = pickNextQuiz_(userId);
    if (!quiz) {
      reply_(ev.replyToken, [{ type: 'text', text: '題庫還沒有內容' }]);
      return true;
    }
    reply_(ev.replyToken, [makeQuizQuestionMsg_(quiz)]);
    return true;
  }
  return false;
}

function handleQuizPostback_(ev) {
  var data = ev.postback && ev.postback.data || '';
  if (data.indexOf('quiz_act=ans') === 0) {
    var m = /qid=([^&]+)/.exec(data);
    var qid = m ? m[1] : '';
    var quiz = findQuizById_(qid);
    if (!quiz) {
      reply_(ev.replyToken, [{ type: 'text', text: '找不到此題目或題庫已更新。' }]);
      return true;
    }
    reply_(ev.replyToken, [makeQuizAnswerMsg_(quiz)]);
    return true;
  }
  if (data.indexOf('quiz_act=fb') === 0) {
    var rm = /res=([^&]+)/.exec(data);
    var qm = /qid=([^&]+)/.exec(data);
    var res = rm ? decodeURIComponent(rm[1]) : '';
    var qidFb = qm ? qm[1] : '';
    var quizFb = findQuizById_(qidFb);
    var qTitle = quizFb ? quizFb.q : qidFb;
    logQuizResult_(ev.source && ev.source.userId, qTitle, res);
    var fbText = res === '記得'
      ? '✅ 已記錄（記得）！繼續保持～\n依單價表整理，未經現場確認'
      : '📝 已記錄（不熟），之後會再加強出題複習！\n依單價表整理，未經現場確認';
    reply_(ev.replyToken, [{ type: 'text', text: fbText }]);
    return true;
  }
  return false;
}

function setupQuizTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'dailyQuizPush') {
      console.log('dailyQuizPush 觸發程序已存在，略過建立');
      return;
    }
  }
  ScriptApp.newTrigger('dailyQuizPush')
    .timeBased()
    .everyDays(1)
    .atHour(8)
    .inTimezone('Asia/Tokyo')
    .create();
  console.log('已建立 dailyQuizPush 每日 08:30 JST 觸發程序');
}
