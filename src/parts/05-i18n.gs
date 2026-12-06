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
  }
};

function t_(key) {
  var e = I18N[key];
  return e ? (e[LANG_] || e.zh) : key;
}
