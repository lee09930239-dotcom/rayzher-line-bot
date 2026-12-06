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
  }
};

function t_(key) {
  var e = I18N[key];
  return e ? (e[LANG_] || e.zh) : key;
}
