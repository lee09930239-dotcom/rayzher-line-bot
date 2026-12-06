// 多國語系對照表與翻譯輔助函式
var I18N = {
  welcome: {
    zh: '歡迎使用公司 Q&A 小幫手！直接打字就能搜尋，或點下方「📋 總覽」。',
    ja: '社内Q&Aアシスタントへようこそ！キーワードを入力して検索するか、下の「📋 一覧」をタップしてください。'
  },
  lang_switched_zh: {
    zh: '已切換成繁體中文。',
    ja: '繁体中国語に切り替えました。'
  },
  lang_switched_ja: {
    zh: '已切換成日文。',
    ja: '表示言語を日本語に切り替えました。'
  },
  admin_only: {
    zh: '這個指令只有管理員能用。',
    ja: 'このコマンドは管理者のみ使用できます。'
  },
  merge_qa_start: {
    zh: '開始搬移営業QA，約 1 分鐘，完成後會再通知你。',
    ja: '営業QAの移行を開始します。約1分かかります。完了後に再度お知らせします。'
  },
  index_count: {
    zh: '索引筆數：',
    ja: 'インデックス件数：'
  },
  btn_overview: {
    zh: '📋 總覽',
    ja: '📋 一覧'
  },
  err_no_index: {
    zh: '還沒建立索引，請先在 GAS 執行 setup',
    ja: 'インデックスが未作成です。先にGASでsetupを実行してください。'
  }
};

function t_(key) {
  var e = I18N[key];
  return e ? (e[LANG_] || e.zh) : key;
}
