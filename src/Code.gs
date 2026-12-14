// RayZher LINE Bot 主程式（由 gas/Loader.gs 從 GitHub 載入）
// ⚠️ 不要直接改 src/Code.gs：改 src/parts/ 裡的小檔，GitHub 會自動合成 Code.gs（build.js）。
// 功能：打任何字＝在公司知識庫（Notion 問卷資料庫）找關鍵字，回字卡。不用 AI。
// 每小時 syncIndex 把 Notion 複製成一張 Google Sheet 索引，搜尋只讀這張表（回覆快、不即時叫 Notion）。
// 指令碼屬性：LINE_TOKEN（必填）、NOTION_KEY（必填）、NOTION_DB（可不填，預設問卷資料庫）、INDEX_SHEET（setup 自動建）、GEMINI_KEY（選填，自動補中日翻譯）
var SERVER_VER = 'v0.5.0';
var DEFAULT_DB = '429b79df8eac8166a6f5c0fc4910d680';
var LANG_ = 'ja';
var MAX_HITS = 10;

/* ---------- LINE 進來 ---------- */
function doPost(e) {
  var body = {};
  try {
    body = JSON.parse(e.postData.contents || '{}');
  } catch (x) {}
  (body.events || []).forEach(function (ev) {
    try {
      handle_(ev);
    } catch (err) {
      console.log('處理失敗：' + (err && err.stack || err));
      if (ev.replyToken) reply_(ev.replyToken, [{ type: 'text', text: '⚠️ ' + (err && err.message || err) + '（' + SERVER_VER + '）' }]);
    }
  });
  return ContentService.createTextOutput('ok');
}

function handle_(ev) {
  var q = ev.type === 'message' && ev.message.type === 'text' ? String(ev.message.text || '').trim() : '';
  if (ev.type === 'unfollow') return;
  if (gate_(ev, q)) return;   // 🔑 沒輸入邀請碼的人到這裡就停（50-invite.gs）
  LANG_ = getLang_(ev.source && ev.source.userId);   // 🔑 沒輸入邀請碼的人到這裡就停（50-invite.gs）
  if (ev.type === 'follow') return reply_(ev.replyToken, [{ type: 'text', text: t_('welcome') }, overviewMsg_()]);
  if (ev.type === 'postback') {
    var data = ev.postback.data || '';
    var m = /^full=(\d+)(?:&q=(.*))?$/.exec(data);
    if (m) return reply_(ev.replyToken, [fullText_(Number(m[1]), m[2] ? decodeURIComponent(m[2]) : '')]);
    var cm = /^cat=([^&]+)(?:&p=(\d+))?$/.exec(data);
    if (cm) return reply_(ev.replyToken, [catListMsg_(cm[1], Number(cm[2] || 1))]);
    if (monthlyQaPostback_(ev, data)) return;
    return;
  }
  if (!q) return;
  if (adminCmd_(ev, q)) return;
  if (monthlyQaCmd_(ev, q)) return;
  if (q === '日本語') { setLang_(ev.source.userId, 'ja'); return reply_(ev.replyToken, [{ type: 'text', text: '表示言語を日本語に切り替えました。' }]); }
  if (q === '中文') { setLang_(ev.source.userId, 'zh'); return reply_(ev.replyToken, [{ type: 'text', text: '已切換成繁體中文。' }]); }
  if (q === '🌐 中／日') {
    var next = getLang_(ev.source.userId) === 'zh' ? 'ja' : 'zh';
    setLang_(ev.source.userId, next);
    return reply_(ev.replyToken, [{ type: 'text', text: next === 'zh' ? '已切換成繁體中文。' : '表示言語を日本語に切り替えました。' }]);
  }
  if (/^(📋\s*)?(總覽|全部|全部項目|一覧)$/.test(q)) return reply_(ev.replyToken, [overviewMsg_()]);
  if (q === '選單' || q === 'メニュー' || q === '?' || q === '？') return reply_(ev.replyToken, [catMenuMsg_()]);
  var sbMatch = /^試Supabase\s+(.+)$/.exec(q);
  if (sbMatch) {
    if (!isAdmin_(ev.source.userId) && admins_().length) return reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
    var sbKw = sbMatch[1].trim();
    try {
      var sbRows = supaRows_();
      var sbHits = search_(sbRows, sbKw);   // search_ 回傳的是列的編號
      if (!sbHits || !sbHits.length) return reply_(ev.replyToken, [{ type: 'text', text: 'Supabase 查無資料' }]);
      var sbBubbles = sbHits.slice(0, MAX_HITS).map(function (i) { var b = bubble_(sbRows[i], i, sbKw); delete b.footer; return b; });   // 拿掉「看全文」鈕：它會去讀 Notion 索引，對不上 Supabase 的列
      return reply_(ev.replyToken, [{
        type: 'flex',
        altText: 'Supabase 搜尋：' + sbKw,
        contents: sbBubbles.length === 1 ? sbBubbles[0] : { type: 'carousel', contents: sbBubbles }
      }]);
    } catch (err) {
      return reply_(ev.replyToken, [{ type: 'text', text: '⚠️ ' + (err && err.message || err) }]);
    }
  }
  if ((q === '合併QA試跑' || q === '合併QA執行') && !isAdmin_(ev.source.userId) && admins_().length) return reply_(ev.replyToken, [{ type: 'text', text: t_('admin_only') }]);
  if (q === '合併QA試跑') return reply_(ev.replyToken, [{ type: 'text', text: mergePlan_().text }]);
  if (q === '合併QA執行') {
    reply_(ev.replyToken, [{ type: 'text', text: t_('merge_start') }]);
    return push_(ev.source.userId, mergeRun_());
  }
  // 下方圖文選單的按鈕送出「分類名」（例：安全衛生）→ 直接列出該分類的題目
  var cat = q.replace(/^[^\u4e00-\u9fffA-Za-z]+/, '').trim();
  if (catNames_()[cat]) return reply_(ev.replyToken, [catListMsg_(cat, 1)]);
  if (q === '版本') return reply_(ev.replyToken, [{ type: 'text', text: t_('version_prefix') + SERVER_VER + t_('version_index') + rows_().length }]);
  reply_(ev.replyToken, [searchMsg_(q)]);
}

/* ---------- 國際化 (i18n) 對照表與翻譯函式 ---------- */
var I18N = {
  welcome: {
    zh: '歡迎使用公司 Q&A 小幫手！直接打字就能搜尋，或點下方「📋 總覽」。',
    ja: '社内Q&Aアシスタントへようこそ！直接入力して検索するか、下の「📋 一覧」をタップしてください。'
  },
  admin_only: {
    zh: '這個指令只有管理員能用。',
    ja: 'このコマンドは管理者のみ実行できます。'
  },
  merge_start: {
    zh: '開始搬移営業QA，約 1 分鐘，完成後會再通知你。',
    ja: '営業QAの移行を開始します。約1分かかりますので、完了次第お知らせします。'
  },
  no_index: {
    zh: '還沒建立索引，請先在 GAS 執行 setup',
    ja: 'インデックスがまだ作成されていません。GASでsetupを実行してください。'
  },
  btn_overview: {
    zh: '📋 總覽',
    ja: '📋 一覧'
  },
  version_prefix: {
    zh: 'RayZher LINE Bot ',
    ja: 'RayZher LINE Bot '
  },
  version_index: {
    zh: '\n索引筆數：',
    ja: '\nインデックス件数：'
  },
  no_cat_data: {
    zh: '目前索引尚無任何分類資料。',
    ja: '現在インデックスに分類データがありません。'
  },
  select_cat_title: {
    zh: '請選部門／分類：',
    ja: '部署/カテゴリを選択してください：'
  },
  select_cat_sub: {
    zh: '點選下方分類查看該部門題目',
    ja: '下のカテゴリをタップしてその部署の質問を表示'
  },
  no_cat_matched: {
    zh: '找不到分類「',
    ja: 'カテゴリ「'
  },
  no_cat_matched_suffix: {
    zh: '」的題目，請重新輸入「選單」。',
    ja: '」の質問が見つかりません。「メニュー」と再入力してください。'
  },
  no_more_items: {
    zh: '」沒有更多題目了。',
    ja: '」のこれ以上の質問はありません。'
  },
  next_page: {
    zh: '下一頁',
    ja: '次のページ'
  },
  no_data: {
    zh: '目前索引尚無任何資料。',
    ja: '現在インデックスにデータがありません。'
  },
  read_full: {
    zh: '看全文',
    ja: '全文を読む'
  },
  total_questions_prefix: {
    zh: '共 ',
    ja: '計 '
  },
  total_questions_suffix: {
    zh: ' 題・點題目看答案',
    ja: ' 問・質問をタップして回答を見る'
  },
  view_all_prefix: {
    zh: '看全部 ',
    ja: 'すべて見る ('
  },
  view_all_suffix: {
    zh: ' 題',
    ja: '問)'
  },
  search_not_found_prefix: {
    zh: '找不到「',
    ja: '「'
  },
  search_not_found_suffix: {
    zh: '」，試試換個關鍵字，或點下方「📋 總覽」看所有項目。',
    ja: '」が見つかりませんでした。キーワードを変更するか、下の「📋 一覧」からすべての項目をご覧ください。'
  },
  search_alt_prefix: {
    zh: '「',
    ja: '「'
  },
  search_alt_suffix: {
    zh: '」找到 ',
    ja: '」の検索結果: '
  },
  search_alt_count: {
    zh: ' 筆',
    ja: '件'
  },
  no_answer: {
    zh: '（尚無答案）',
    ja: '（回答なし）'
  },
  uncategorized: {
    zh: '未分類',
    ja: '未分類'
  },
  src_title: {
    zh: '📎 來源出處',
    ja: '📎 出典'
  },
  data_updated: {
    zh: '這筆資料已更新，請重新搜尋一次。',
    ja: 'このデータは更新されました。もう一度検索してください。'
  },
  content_truncated: {
    zh: '…（內容較長，以上為前段）',
    ja: '…（長文のため、以上は前半部分です）'
  },
  ans_header: {
    zh: 'A. 答案',
    ja: 'A. 回答'
  },
  invite_current: {
    zh: '🔑 目前邀請碼：',
    ja: '🔑 現在の招待コード：'
  },
  invite_forward: {
    zh: '\n\n可直接轉傳下面這段給同事 👇\n────────\n',
    ja: '\n\n以下の内容を同僚に転送してください 👇\n────────\n'
  },
  invite_bot_title: {
    zh: '公司知識庫 Q&A 小幫手（RayZher LINE Bot）\n',
    ja: '社内ナレッジベース Q&A アシスタント（RayZher LINE Bot）\n'
  },
  invite_step_add_friend: {
    zh: '① 加好友：',
    ja: '① 友だち追加：'
  },
  invite_step_send_code: {
    zh: '\n② 傳送邀請碼「',
    ja: '\n② 招待コード「'
  },
  invite_after_add_friend: {
    zh: '加好友後，傳送邀請碼「',
    ja: '友だち追加後、招待コード「'
  },
  invite_usage_tail: {
    zh: '」就能開始用。\n之後直接打字就能搜尋，例如：AFM、ISO、保險。',
    ja: '」を送信すると利用開始できます。\nその後は直接文字を入力して検索できます（例：AFM、ISO、保険）。'
  },
  locked_msg: {
    zh: '🔒 這是公司內部的 Q&A 小幫手。\n請輸入同事給你的「邀請碼」（6 碼英數字）開始使用。',
    ja: '🔒 これは社内専用のQ&Aアシスタントです。\n同僚から共有された「招待コード」（英数字6桁）を入力して利用を開始してください。'
  },
  admin_setup_success: {
    zh: '✅ 你已設為管理員，門禁已開啟（之後同事要輸入邀請碼才能查）。\n\n',
    ja: '✅ 管理者に設定されました。アクセス制限が有効になりました（以降、同僚は招待コードを入力する必要があります）。\n\n'
  },
  invite_welcome: {
    zh: '✅ 歡迎加入！\n\n使用方式：\n・直接打字＝搜尋（例：AFM、ISO、保險）\n・下方「📋 總覽」看所有項目\n・下方分類按鈕看該類題目',
    ja: '✅ ご参加ありがとうございます！\n\n使い方：\n・直接入力＝検索（例：AFM、ISO、保険）\n・下の「📋 一覧」ですべての項目を表示\n・下のカテゴリボタンでその分類の質問を表示'
  },
  invite_too_many_tries: {
    zh: '輸入錯誤太多次，請 30 分鐘後再試。',
    ja: '入力エラーが多すぎます。30分後に再度お試しください。'
  },
  invite_code_invalid: {
    zh: '邀請碼不對，請再確認一次（大小寫不拘）。',
    ja: '招待コードが正しくありません。再度ご確認ください（大文字小文字は区別されません）。'
  },
  invite_code_renewed: {
    zh: '🔄 已換新邀請碼（已加入的同事不受影響）。\n\n',
    ja: '🔄 新しい招待コードを発行しました（すでに追加済みの同僚には影響ありません）。\n\n'
  },
  members_count_prefix: {
    zh: '👥 已加入 ',
    ja: '👥 参加者 '
  },
  members_count_suffix: {
    zh: ' 人：\n',
    ja: ' 名：\n'
  },
  unknown_user: {
    zh: '(未知)',
    ja: '(不明)'
  },
  members_remove_hint: {
    zh: '\n\n要移除請打「移除 編號」',
    ja: '\n\n削除する場合は「移除 番号」と入力してください'
  },
  members_empty: {
    zh: '目前還沒有同事加入。打「邀請碼」取得要轉傳的文字。',
    ja: 'まだ参加している同僚はいません。「邀請碼」と入力すると転送用テキストを取得できます。'
  },
  member_not_found: {
    zh: '沒有這個編號，先打「成員」看清單。',
    ja: '指定された番号がありません。まず「成員」で一覧をご確認ください。'
  },
  member_removed_prefix: {
    zh: '已移除：',
    ja: '削除しました：'
  },
  member_removed_suffix: {
    zh: '（對方下次傳訊息會被要求重新輸入邀請碼；不想讓他再加入請打「換邀請碼」）',
    ja: '（対象者は次回メッセージ送信時に招待コードの再入力が必要になります。再参加を防ぐには「換邀請碼」と入力してください）'
  }
};

function t_(key) {
  var e = I18N[key];
  return e ? (e[LANG_] || e.zh) : key;
}

/* ---------- 部門選單 ---------- */
function catIcon_(cat) {
  var s = String(cat || '');
  if (s.indexOf('公司') >= 0 || s.indexOf('總務') >= 0 || s.indexOf('人事') >= 0 || s.indexOf('管理') >= 0) return '🏢';
  if (s.indexOf('設備') >= 0 || s.indexOf('機') >= 0 || s.indexOf('工') >= 0 || s.indexOf('技') >= 0 || s.indexOf('研') >= 0) return '⚙️';
  if (s.indexOf('營業') >= 0 || s.indexOf('業務') >= 0 || s.indexOf('客') >= 0 || s.indexOf('銷') >= 0) return '💼';
  if (s.indexOf('ISO') >= 0 || s.indexOf('安') >= 0 || s.indexOf('環') >= 0 || s.indexOf('品') >= 0 || s.indexOf('法') >= 0) return '🛡️';
  if (s.indexOf('財') >= 0 || s.indexOf('會') >= 0 || s.indexOf('帳') >= 0) return '📊';
  if (s.indexOf('IT') >= 0 || s.indexOf('資') >= 0 || s.indexOf('網') >= 0 || s.indexOf('系') >= 0) return '💻';
  return '📁';
}

// 目前索引裡有哪些分類 {名稱: 題數}
function catNames_() {
  var m = {};
  rows_().forEach(function (r) { var c = String(r[3] || '').trim() || '未分類'; m[c] = (m[c] || 0) + 1; });
  return m;
}

function catMenuMsg_() {
  var rows = rows_();
  var counts = {};
  rows.forEach(function (r) {
    var c = String(r[3] || '').trim() || '未分類';
    counts[c] = (counts[c] || 0) + 1;
  });
  var cats = Object.keys(counts).sort(function (a, b) {
    return counts[b] - counts[a];
  }).slice(0, 13);
  if (!cats.length) return { type: 'text', text: t_('no_cat_data') };

  var rowBoxes = cats.map(function (c) {
    var n = counts[c];
    var icon = catIcon_(c);
    var labelName = c.length > 14 ? c.slice(0, 14) + '…' : c;
    return {
      type: 'box',
      layout: 'horizontal',
      alignItems: 'center',
      paddingAll: '10px',
      cornerRadius: '8px',
      backgroundColor: '#FFFFFF',
      borderColor: '#D6DCE2',
      borderWidth: 'light',
      action: {
        type: 'postback',
        label: labelName,
        data: 'cat=' + c,
        displayText: c
      },
      contents: [
        {
          type: 'box',
          layout: 'vertical',
          width: '24px',
          height: '24px',
          cornerRadius: '6px',
          backgroundColor: '#F0F4F8',
          justifyContent: 'center',
          alignItems: 'center',
          contents: [
            { type: 'text', text: icon, size: 'sm', align: 'center', gravity: 'center' }
          ]
        },
        {
          type: 'text',
          text: labelName,
          size: 'sm',
          weight: 'bold',
          color: '#1F2937',
          flex: 1,
          margin: 'md',
          gravity: 'center',
          wrap: true
        },
        {
          type: 'text',
          text: String(n),
          size: 'xs',
          color: '#4B5563',
          align: 'end',
          gravity: 'center',
          flex: 0
        }
      ]
    };
  });

  return {
    type: 'flex',
    altText: t_('select_cat_title'),
    contents: {
      type: 'bubble',
      size: 'mega',
      styles: {
        body: {
          backgroundColor: '#FFFFFF'
        }
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '14px',
        spacing: 'sm',
        backgroundColor: '#FFFFFF',
        cornerRadius: '12px',
        borderColor: '#CBD5E1',
        borderWidth: 'normal',
        contents: [
          {
            type: 'text',
            text: t_('select_cat_title'),
            weight: 'bold',
            size: 'md',
            color: '#111827'
          },
          {
            type: 'text',
            text: t_('select_cat_sub'),
            size: 'xs',
            color: '#6B7280'
          },
          {
            type: 'separator',
            margin: 'sm',
            color: '#E5E7EB'
          },
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'xs',
            margin: 'sm',
            contents: rowBoxes
          }
        ]
      }
    }
  };
}

function catListMsg_(cat, page) {
  var rows = rows_();
  var p = page > 0 ? page : 1;
  var matched = [];
  rows.forEach(function (r, i) {
    var c = String(r[3] || '').trim() || '未分類';
    if (c === cat) matched.push({ r: r, i: i });
  });
  if (!matched.length) return { type: 'text', text: t_('no_cat_matched') + cat + t_('no_cat_matched_suffix') };

  var start = (p - 1) * 10;
  var slice = matched.slice(start, start + 10);
  if (!slice.length) return { type: 'text', text: '「' + cat + '」' + t_('no_more_items') };

  var bubbles = slice.map(function (item) {
    return bubble_(item.r, item.i);
  });

  var msg = {
    type: 'flex',
    altText: '【' + cat + '】第 ' + p + ' 頁（共 ' + matched.length + ' 題）',
    contents: { type: 'carousel', contents: bubbles }
  };

  if (start + 10 < matched.length) {
    msg.quickReply = {
      items: [{
        type: 'action',
        action: {
          type: 'postback',
          label: t_('next_page'),
          data: 'cat=' + cat + '&p=' + (p + 1),
          displayText: cat + ' ' + t_('next_page')
        }
      }]
    };
  }
  return msg;
}

/* ---------- 📋 全部項目總覽 ---------- */
// 快速選單最左邊「📋 總覽」→ 每個分類一張卡，卡上直接列題目，點題目＝看全文。
var OV_PER_CARD = 12;   // 每張卡最多列幾題，超過就放「看全部 N 題」（整則超過 LINE 50KB 上限時自動減少）

function overviewMsg_(per) {
  per = per || OV_PER_CARD;
  var rows = rows_(), groups = {};
  rows.forEach(function (r, i) {
    var c = String(r[3] || '').trim() || '未分類';
    (groups[c] = groups[c] || []).push(i);
  });
  var cats = Object.keys(groups).sort(function (a, b) { return groups[b].length - groups[a].length; }).slice(0, 12);
  if (!cats.length) return { type: 'text', text: t_('no_data') };

  var bubbles = cats.map(function (c) {
    var list = groups[c];
    var items = list.slice(0, per).map(function (i, k) {
      return {
        type: 'box', layout: 'horizontal', spacing: 'sm', paddingTop: '6px', paddingBottom: '6px',
        action: { type: 'postback', label: t_('read_full'), data: 'full=' + i, displayText: t_('read_full') + '：' + cut_(qText_(rows[i]), 20) },
        contents: [
          { type: 'text', text: String(k + 1) + '.', size: 'sm', color: '#9CA3AF', flex: 0 },
          { type: 'text', text: cut_(qText_(rows[i]), 40), size: 'sm', color: '#1F2937', wrap: true, flex: 1 }
        ]
      };
    });
    var body = [
      { type: 'text', text: catIcon_(c) + ' ' + c, weight: 'bold', size: 'lg', color: '#111827', wrap: true },
      { type: 'text', text: t_('total_questions_prefix') + list.length + t_('total_questions_suffix'), size: 'xs', color: '#6B7280', margin: 'xs' },
      { type: 'separator', margin: 'md', color: '#E5E7EB' },
      { type: 'box', layout: 'vertical', margin: 'sm', contents: items }
    ];
    var b = { type: 'bubble', size: 'mega', body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: body } };
    if (list.length > per) {
      b.footer = {
        type: 'box', layout: 'vertical', paddingAll: '8px',
        contents: [{ type: 'button', style: 'link', height: 'sm',
          action: { type: 'postback', label: t_('view_all_prefix') + list.length + t_('view_all_suffix'), data: 'cat=' + c, displayText: c } }]
      };
    }
    return b;
  });
  var msg = { type: 'flex', altText: t_('btn_overview') + '（' + rows.length + t_('total_questions_suffix').split('・')[0] + '）', contents: { type: 'carousel', contents: bubbles } };
  if (per > 4 && encodeURIComponent(JSON.stringify(msg)).replace(/%[0-9A-F]{2}/g, 'x').length > 45000) return overviewMsg_(per - 2);
  return msg;
}

/* ---------- 搜尋 ---------- */
function norm_(s) {
  return String(s || '').normalize('NFKC').toLowerCase();
}

// rows: [[id, 題目, 答案, 分類, url, last_edited, 題目_中文, 題目_日文, 答案_中文, 答案_日文], ...]
function search_(rows, q) {
  var words = norm_(q).split(/\s+/).filter(String);
  var hits = [];
  rows.forEach(function (r, i) {
    var t = norm_(r[1]), a = norm_(r[2]), tZh = norm_(r[6]), tJa = norm_(r[7]), aZh = norm_(r[8]), aJa = norm_(r[9]);
    var ok = words.every(function (w) { return t.indexOf(w) >= 0 || a.indexOf(w) >= 0 || tZh.indexOf(w) >= 0 || tJa.indexOf(w) >= 0 || aZh.indexOf(w) >= 0 || aJa.indexOf(w) >= 0; });
    if (!ok) return;
    var score = words.filter(function (w) { return t.indexOf(w) >= 0 || tZh.indexOf(w) >= 0 || tJa.indexOf(w) >= 0; }).length;
    hits.push({ i: i, score: score });
  });
  hits.sort(function (x, y) { return y.score - x.score || x.i - y.i; });
  return hits.slice(0, MAX_HITS).map(function (h) { return h.i; });
}

function searchMsg_(q) {
  var rows = rows_();
  var idx = search_(rows, q);
  if (!idx.length) return { type: 'text', text: t_('search_not_found_prefix') + q + t_('search_not_found_suffix') };
  var bubbles = idx.map(function (i) { return bubble_(rows[i], i, q); });
  return { type: 'flex', altText: t_('search_alt_prefix') + q + t_('search_alt_suffix') + idx.length + t_('search_alt_count'), contents: { type: 'carousel', contents: bubbles } };
}

function cut_(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : (s || t_('no_answer'));
}

/* ---------- 索引（Google Sheet） ---------- */
function prop_(k, d) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  return v ? String(v).trim() : (d || '');
}

function sheet_() {
  var id = prop_('INDEX_SHEET');
  if (!id) throw new Error(t_('no_index'));
  return SpreadsheetApp.openById(id).getSheets()[0];
}

function rows_() {
  var sh = sheet_(), n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, 10).getValues();
}

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!prop_('INDEX_SHEET')) {
    var ss = SpreadsheetApp.create('RayZherBot_索引');
    ss.getSheets()[0].getRange(1, 1, 1, 10).setValues([['id', '題目', '答案', '分類', 'url', 'last_edited', '題目_中文', '題目_日文', '答案_中文', '答案_日文']]);
    props.setProperty('INDEX_SHEET', ss.getId());
  }
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncIndex') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncIndex').timeBased().everyHours(1).create();
  var n = syncIndex();
  console.log('OK：索引表 https://docs.google.com/spreadsheets/d/' + prop_('INDEX_SHEET') + ' ，' + n + ' 筆；每小時自動同步已設定。');
}

function notion_(path, body, method, ver) {
  var r = UrlFetchApp.fetch('https://api.notion.com/v1/' + path, {
    method: method || 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('NOTION_KEY'), 'Notion-Version': ver || '2022-06-28' },
    payload: method === 'get' ? undefined : JSON.stringify(body || {})
  });
  if (r.getResponseCode() !== 200) throw new Error('Notion ' + r.getResponseCode() + '：' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

function txt_(p) {
  if (!p) return '';
  if (p.type === 'title') return p.title.map(function (x) { return x.plain_text; }).join('');
  if (p.type === 'rich_text') return p.rich_text.map(function (x) { return x.plain_text; }).join('');
  if (p.type === 'select') return p.select ? p.select.name : '';
  return '';
}

function syncIndex() {
  var db = prop_('NOTION_DB', DEFAULT_DB), out = [], cur = null;
  for (var k = 0; k < 30; k++) {
    var r = notion_('databases/' + db + '/query', cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 });
    (r.results || []).forEach(function (pg) {
      var pr = pg.properties || {};
      out.push([pg.id, txt_(pr['題目']), txt_(pr['標準答案']).slice(0, 45000), txt_(pr['分類']), pg.url, pg.last_edited_time, txt_(pr['題目_中文']), txt_(pr['題目_日文']), txt_(pr['答案_中文']).slice(0, 45000), txt_(pr['答案_日文']).slice(0, 45000)]);
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  var sh = sheet_(), old = sh.getLastRow();
  if (old > 1) sh.getRange(2, 1, old - 1, 10).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, 10).setValues(out);
  try { fillTranslations(); } catch (e) { console.log('翻譯失敗：' + e); }
  return out.length;
}

/* ---------- LINE 回覆 ---------- */
// 每則回覆下方都帶一排分類按鈕（Quick Reply，跟 LINE 小秘書一樣；手機和電腦版都看得到）
// 最左邊固定「📋 總覽」，再來是已經有的按鈕（例如「下一頁」），總數最多 13 顆。
function addButtons_(messages) {
  var last = messages[messages.length - 1];
  if (!last) return messages;
  var items = [
    // 語言鈕直接寫要切去哪個語言（以前「中／日」來回切，看不出現在是哪個）
    { type: 'action', action: { type: 'message', label: LANG_ === 'zh' ? '🌐 日本語' : '🌐 切換中文', text: LANG_ === 'zh' ? '日本語' : '中文' } },
    { type: 'action', action: { type: 'message', label: t_('btn_overview'), text: '總覽' } }
  ].concat((last.quickReply && last.quickReply.items) || []);
  try {
    var m = catNames_();
    Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 13 - items.length).forEach(function (c) {
      var label = catIcon_(c) + ' ' + c;
      items.push({ type: 'action', action: { type: 'message', label: label.slice(0, 20), text: c } });
    });
  } catch (e) {}
  if (items.length) last.quickReply = { items: items.slice(0, 13) };
  return messages;
}

function reply_(token, messages, plain) {   // plain＝不加下方按鈕（還沒輸入邀請碼的人）
  var tok = prop_('LINE_TOKEN');
  if (!tok) {
    console.log('LINE_TOKEN 沒有設定');
    return;
  }
  var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok },
    payload: JSON.stringify({ replyToken: token, messages: plain ? messages : addButtons_(messages) })
  });
  if (r.getResponseCode() !== 200) console.log('LINE 回覆失敗 ' + r.getResponseCode() + '：' + r.getContentText().slice(0, 300));
}

/* ---------- 回覆排版：問題／答案／來源出處 分開 ---------- */
// 答案文字最後的「出典／出處／來源 …」會被拆出來，放到卡片最下面「📎 來源出處」。
// 重點字（搜尋的關鍵字、AFM/ECD 這類英文縮寫、數字＋單位）自動加粗變色。
var SRC_RE = /\n\s*[【\[（(]?\s*(?:出典|出處|出处|來源|来源|出所|ソース|Source)\s*[】\]）)]?\s*(?:[:：]\s*|\n\s*)/i;
var SRC_INLINE = /[（(]\s*(?:出典|出處|出处|來源|来源|出所)\s*[:：]([^）)]+)[）)]\s*$/;
var KEY_COLOR = '#0B5394';

function qText_(r) { return (LANG_ === 'ja' ? r[7] : r[6]) || r[1]; }
function aText_(r) { return (LANG_ === 'ja' ? r[9] : r[8]) || r[2]; }

// '答案…\n出典\n2026/10/21 エーサット、\n2026/10/23 ポシブル' → { body: '答案…', src: ['2026/10/21 エーサット', '2026/10/23 ポシブル'] }
function splitSrc_(s) {
  s = String(s || '').replace(/\r/g, '').trim();
  var m = SRC_RE.exec(s), src = [], tail = null;
  if (m) { tail = s.slice(m.index + m[0].length); s = s.slice(0, m.index).trim(); }
  else if ((m = SRC_INLINE.exec(s))) { tail = m[1]; s = s.slice(0, m.index).trim(); }
  if (tail !== null) {
    src = tail.split(/[、，,;；\n]+/).map(function (x) { return x.replace(/[)）】\]]\s*$/, '').trim(); }).filter(String);
  }
  return { body: s, src: src };
}

// 長段落依句號切成約 90 字一段
function paras_(s) {
  var out = [];
  String(s || '').split(/\n+/).forEach(function (line) {
    line = line.trim();
    if (!line) return;
    if (line.length <= 90) return out.push(line);
    var buf = '';
    (line.match(/[^。！？!?]+[。！？!?」』）)]*/g) || [line]).forEach(function (sen) {
      if (buf && (buf + sen).length > 90) { out.push(buf); buf = ''; }
      buf += sen;
    });
    if (buf) out.push(buf);
  });
  return out;
}

// 一段文字 → Flex text，重點字變粗體
function richText_(s, words, extra) {
  var esc = function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  var parts = ['[A-Z][A-Z0-9]*[-‐]?[A-Z0-9]{1,}', '\\d[\\d,.]*\\s?(?:%|％|℃|mm|cm|kg|年|ヶ月|か月|ヵ月|日|件|台|名|人|社|万|萬|億|円|元)'];
  (words || []).forEach(function (w) { if (w && w.length >= 2) parts.unshift(esc(w)); });
  var re = new RegExp(parts.join('|'), 'g'), spans = [], last = 0, m;
  while ((m = re.exec(s))) {
    if (!m[0]) { re.lastIndex++; continue; }
    if (m.index > last) spans.push({ type: 'span', text: s.slice(last, m.index) });
    spans.push({ type: 'span', text: m[0], weight: 'bold', color: KEY_COLOR });
    last = m.index + m[0].length;
  }
  var t = { type: 'text', text: s, wrap: true, size: 'sm', color: '#374151', lineSpacing: '4px' };
  if (spans.length) {
    if (last < s.length) spans.push({ type: 'span', text: s.slice(last) });
    t.contents = spans;
  }
  for (var k in extra || {}) t[k] = extra[k];
  return t;
}

function srcBox_(src, size) {
  if (!src.length) return null;
  return {
    type: 'box', layout: 'vertical', margin: 'lg', spacing: 'xs',
    contents: [{ type: 'separator', color: '#E5E7EB' },
      { type: 'text', text: t_('src_title'), size: 'xxs', weight: 'bold', color: '#6B7280', margin: 'md' }]
      .concat(src.slice(0, 6).map(function (x) { return { type: 'text', text: '・' + x, size: size || 'xxs', color: '#6B7280', wrap: true }; }))
  };
}

function catPill_(cat) {
  return { type: 'box', layout: 'horizontal', contents: [{
    type: 'box', layout: 'vertical', flex: 0, paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
    cornerRadius: '10px', backgroundColor: '#EEF2F7',
    contents: [{ type: 'text', text: catIcon_(cat) + ' ' + cat, size: 'xxs', color: '#4B5563' }] }] };
}

// 搜尋結果小卡：分類 → 問題（粗體）→ 答案前幾行 → 來源
function bubble_(r, i, q) {
  var cat = String(r[3] || '').trim() || t_('uncategorized'), sp = splitSrc_(aText_(r));
  var words = String(q || '').trim().split(/\s+/).filter(String);
  var body = [catPill_(cat),
    { type: 'text', text: cut_(qText_(r), 60), weight: 'bold', size: 'lg', color: '#111827', wrap: true, margin: 'md' },
    { type: 'separator', margin: 'md', color: '#E5E7EB' },
    richText_(cut_(sp.body, 80), words, { margin: 'md' })];
  if (sp.src.length) body.push({ type: 'text', text: '📎 ' + cut_(sp.src.join('、'), 40), size: 'xxs', color: '#9CA3AF', wrap: true, margin: 'md' });
  var data = 'full=' + i + (q ? '&q=' + encodeURIComponent(String(q).slice(0, 20)) : '');
  return {
    type: 'bubble', size: 'kilo',
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: body },
    footer: { type: 'box', layout: 'vertical', paddingAll: '8px', contents: [
      { type: 'button', style: 'link', height: 'sm', action: { type: 'postback', label: t_('read_full'), data: data, displayText: t_('read_full') + '：' + cut_(qText_(r), 20) } }] }
  };
}

// 看全文：上＝問題、中＝答案（分段＋重點粗體）、下＝來源出處
function fullText_(i, q) {
  var r = rows_()[i];
  if (!r) return { type: 'text', text: t_('data_updated') };
  var cat = String(r[3] || '').trim() || t_('uncategorized'), sp = splitSrc_(aText_(r));
  var words = String(q || '').trim().split(/\s+/).filter(String);
  var ps = paras_(sp.body), used = 0, ansBox = [];
  for (var k = 0; k < ps.length && k < 25; k++) {
    if (used > 2500) { ansBox.push({ type: 'text', text: t_('content_truncated'), size: 'xs', color: '#9CA3AF', margin: 'md' }); break; }
    used += ps[k].length;
    ansBox.push(richText_(ps[k], words, { margin: k ? 'md' : 'none' }));
  }
  if (!ansBox.length) ansBox.push({ type: 'text', text: t_('no_answer'), size: 'sm', color: '#9CA3AF' });
  var body = [{ type: 'text', text: t_('ans_header'), size: 'xs', weight: 'bold', color: KEY_COLOR },
    { type: 'box', layout: 'vertical', margin: 'sm', contents: ansBox }];
  var sb = srcBox_(sp.src, 'xs');
  if (sb) body.push(sb);
  return {
    type: 'flex', altText: cut_(qText_(r), 60),
    contents: {
      type: 'bubble', size: 'giga',
      header: { type: 'box', layout: 'vertical', paddingAll: '16px', backgroundColor: '#F3F4F6', contents: [
        catPill_(cat),
        { type: 'text', text: 'Q. ' + String(qText_(r) || '').slice(0, 300), weight: 'bold', size: 'lg', color: '#111827', wrap: true, margin: 'md' }] },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: body }
    }
  };
}

/* ---------- 🔑 邀請碼（只有輸入過邀請碼的人才能查） ---------- */
// 指令碼屬性（程式自動寫，不用手動設）：ADMINS（管理員 userId 清單）、INVITE_CODE、MEMBERS（已加入的同事）
// 上線後 Josh 第一個打「設為管理員」→ 成為管理員並開啟門禁；之前沒有管理員時維持開放（和現在一樣）。
// 管理員指令：邀請碼／換邀請碼／成員／移除 N
var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function jsonProp_(k, d) { try { return JSON.parse(prop_(k) || '') || d; } catch (e) { return d; } }
function setJson_(k, v) { PropertiesService.getScriptProperties().setProperty(k, JSON.stringify(v)); }
function admins_() { return jsonProp_('ADMINS', []); }
function members_() { return jsonProp_('MEMBERS', {}); }
function isAdmin_(uid) { return !!uid && admins_().indexOf(uid) >= 0; }
function allowed_(uid) { return !admins_().length || isAdmin_(uid) || !!members_()[uid]; }

function newCode_() {
  var s = '';
  for (var k = 0; k < 6; k++) s += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
  PropertiesService.getScriptProperties().setProperty('INVITE_CODE', s);
  return s;
}

function profileName_(uid) {
  try {
    var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/profile/' + uid, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') } });
    return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()).displayName : '';
  } catch (e) { return ''; }
}

function addFriendUrl_() {
  try {
    var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/info', { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') } });
    var id = r.getResponseCode() === 200 ? JSON.parse(r.getContentText()).basicId : '';
    return id ? 'https://line.me/R/ti/p/' + encodeURIComponent(id) : '';
  } catch (e) { return ''; }
}

function inviteText_() {
  var url = addFriendUrl_();
  var code = prop_('INVITE_CODE') || newCode_();
  var body = url ? (t_('invite_step_add_friend') + url + t_('invite_step_send_code') + code + t_('invite_usage_tail'))
                 : (t_('invite_after_add_friend') + code + t_('invite_usage_tail'));
  return t_('invite_current') + code + t_('invite_forward') + t_('invite_bot_title') + body;
}

function lockedMsg_() {
  return { type: 'text', text: t_('locked_msg') };
}

// 沒權限時處理；回傳 true＝已處理（不要再往下）
function gate_(ev, q) {
  var uid = ev.source && ev.source.userId;
  if (q === '設為管理員' && !admins_().length && uid) {
    setJson_('ADMINS', [uid]);
    newCode_();
    reply_(ev.replyToken, [{ type: 'text', text: t_('admin_setup_success') + inviteText_() }]);
    return true;
  }
  if (allowed_(uid)) return false;
  var code = String(q || '').normalize('NFKC').replace(/\s+/g, '').toUpperCase();
  if (code && code === prop_('INVITE_CODE').toUpperCase()) {
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try { var m = members_(); m[uid] = { n: profileName_(uid), t: Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd') }; setJson_('MEMBERS', m); }
    finally { lock.releaseLock(); }
    reply_(ev.replyToken, [{ type: 'text', text: t_('invite_welcome') }, overviewMsg_()]);
    return true;
  }
  if (ev.type === 'message' && code) {
    var c = CacheService.getScriptCache(), key = 'TRY_' + uid, n = Number(c.get(key) || 0) + 1;
    c.put(key, String(n), 1800);
    if (n > 5) return reply_(ev.replyToken, [{ type: 'text', text: t_('invite_too_many_tries') }], true), true;
    if (n > 1) return reply_(ev.replyToken, [{ type: 'text', text: t_('invite_code_invalid') }], true), true;
  }
  if (ev.replyToken) reply_(ev.replyToken, [lockedMsg_()], true);
  return true;
}

function getLang_(uid) {
  var langs = jsonProp_('LANGS', {});
  return (uid && langs[uid]) || 'ja';
}

function setLang_(uid, lang) {
  if (!uid) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var langs = jsonProp_('LANGS', {});
    langs[uid] = lang;
    setJson_('LANGS', langs);
  } finally {
    lock.releaseLock();
  }
}

// 管理員指令；回傳 true＝已處理
function adminCmd_(ev, q) {
  if (!isAdmin_(ev.source && ev.source.userId)) return false;
  var say = function (t) { reply_(ev.replyToken, [{ type: 'text', text: t }]); return true; };
  if (q === '邀請碼') return say(inviteText_());
  if (q === '換邀請碼') { newCode_(); return say(t_('invite_code_renewed') + inviteText_()); }
  var m = members_(), ids = Object.keys(m);
  if (q === '成員') {
    return say(ids.length ? t_('members_count_prefix') + ids.length + t_('members_count_suffix') + ids.map(function (id, k) { return (k + 1) + '. ' + (m[id].n || t_('unknown_user')) + '　' + m[id].t; }).join('\n') + t_('members_remove_hint') : t_('members_empty'));
  }
  var rm = /^移除\s*(\d+)$/.exec(q);
  if (rm) {
    var id = ids[Number(rm[1]) - 1];
    if (!id) return say(t_('member_not_found'));
    var name = m[id].n || t_('unknown_user');
    delete m[id];
    setJson_('MEMBERS', m);
    return say(t_('member_removed_prefix') + name + t_('member_removed_suffix'));
  }
  return false;
}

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

function supaRows_() {
  var url = prop_('SUPABASE_URL');
  var key = prop_('SUPABASE_KEY');
  if (!url || !key) {
    throw new Error('缺少 SUPABASE_URL 或 SUPABASE_KEY');
  }
  var endpoint = url.replace(/\/+$/, '') + '/rest/v1/knowledge?select=id,category,question,answer,updated_at&order=id';
  var res = UrlFetchApp.fetch(endpoint, {
    method: 'get',
    headers: {
      'apikey': key,
      'Authorization': 'Bearer ' + key
    },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code !== 200) {
    throw new Error('Supabase 回傳狀態碼 ' + code);
  }
  var data = JSON.parse(res.getContentText() || '[]');
  return data.map(function (item) {
    return [
      item.id != null ? item.id : '',
      item.question || '',
      item.answer || '',
      item.category || '',
      '',
      item.updated_at || '',
      item.question || '',
      '',
      item.answer || '',
      ''
    ];
  });
}

/* ---------- 一次性：営業QA 複製進問卷資料庫（原 DB 不動） ---------- */
// LINE 打「合併QA試跑」看清單、「合併QA執行」正式搬。題目完全相同的會跳過，所以重跑也安全。
var QA_DS = 'c2e766a0-29c3-410f-8b55-1f38e9c253ef';
var QA_CAT = { '会社情報': '公司概要', '製品情報': '設備', '単語': '設備', 'その他': '營業' };

function qaRows_() {
  var out = [], cur = null;
  for (var k = 0; k < 10; k++) {
    var r = notion_('data_sources/' + QA_DS + '/query', cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 }, null, '2025-09-03');
    (r.results || []).forEach(function (pg) {
      var pr = pg.properties || {};
      out.push({
        id: pg.id,
        url: pg.url,
        q: txt_(pr['質問']),
        cat: txt_(pr['分類']),
        st: pr['状態'] && pr['状態'].status ? pr['状態'].status.name : '',
        kw: (pr['キーワード'] && pr['キーワード'].multi_select || []).map(function (x) { return x.name; })
      });
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  return out;
}

function existingTitles_() {
  var db = prop_('NOTION_DB', DEFAULT_DB), set = {}, cur = null;
  for (var k = 0; k < 30; k++) {
    var r = notion_('databases/' + db + '/query', cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 });
    (r.results || []).forEach(function (pg) {
      set[txt_((pg.properties || {})['題目']).trim()] = 1;
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  return set;
}

function mergePlan_() {
  var rows = qaRows_(), have = existingTitles_();
  var todo = rows.filter(function (r) { return r.q && !have[r.q.trim()]; });
  var lines = todo.map(function (r) { return '・[' + (QA_CAT[r.cat] || '營業') + '] ' + r.q; });
  return {
    todo: todo,
    text: ('営業QA 共 ' + rows.length + ' 題，要搬 ' + todo.length + ' 題（已存在 ' + (rows.length - todo.length) + ' 題跳過）\n' + lines.join('\n') + '\n\n沒問題就打「合併QA執行」').slice(0, 4900)
  };
}

function bodyText_(id, depth) {
  var out = [], cur = null;
  for (var k = 0; k < 5; k++) {
    var r = notion_('blocks/' + id + '/children?page_size=100' + (cur ? '&start_cursor=' + cur : ''), null, 'get');
    (r.results || []).forEach(function (b) {
      var v = b[b.type] || {};
      var t = (v.rich_text || []).map(function (x) { return x.plain_text; }).join('');
      if (t) out.push((b.type.indexOf('list') >= 0 ? '・' : '') + t);
      if (b.has_children && depth < 2 && b.type !== 'child_page' && b.type !== 'child_database') out.push(bodyText_(b.id, depth + 1));
    });
    if (!r.has_more) break;
    cur = r.next_cursor;
  }
  return out.filter(String).join('\n');
}

function mergeRun_() {
  var plan = mergePlan_(), db = prop_('NOTION_DB', DEFAULT_DB), ok = 0, errs = [];
  plan.todo.forEach(function (r) {
    try {
      var ans = bodyText_(r.id, 0);
      var rt = function (s) {
        var a = [];
        s = String(s || '');
        for (var i = 0; i < s.length && a.length < 50; i += 1900) a.push({ type: 'text', text: { content: s.slice(i, i + 1900) } });
        return a;
      };
      notion_('pages', {
        parent: { database_id: db },
        properties: {
          '題目': { title: rt(r.q).slice(0, 1) },
          '標準答案': { rich_text: rt(ans) },
          '分類': { select: { name: QA_CAT[r.cat] || '營業' } },
          '狀態': { select: { name: r.st === '確認済み' ? '已提交' : '待確認' } },
          '來源檔案': { rich_text: rt('営業QA') },
          '備註': { rich_text: rt('[営業QA] ' + (r.kw.length ? 'キーワード：' + r.kw.join('、') + ' ' : '') + r.url) }
        }
      });
      ok++;
    } catch (e) {
      errs.push(r.q.slice(0, 20) + '：' + e.message);
    }
  });
  var n = syncIndex();
  return '営業QA 搬移完成：新增 ' + ok + ' 題' + (errs.length ? '，失敗 ' + errs.length + ' 題\n' + errs.join('\n') : '') + '\n索引已更新，共 ' + n + ' 筆，現在可以搜 AFM 了。';
}

function push_(to, text) {
  if (!to) return;
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] })
  });
}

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
