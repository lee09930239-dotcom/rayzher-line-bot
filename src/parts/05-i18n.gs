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
