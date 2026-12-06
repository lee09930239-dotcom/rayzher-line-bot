var I18N = {
  zh: {
    welcome: '歡迎使用公司 Q&A 小幫手！直接打字就能搜尋，或點下方「📋 總覽」。',
    noCategory: '目前索引尚無任何分類資料。',
    selectCategoryTitle: '請選部門／分類：',
    selectCategorySub: '點選下方分類查看該部門題目',
    altMenu: '請選部門／分類：',
    catNotFound: '找不到分類「{cat}」的題目，請重新輸入「選單」。',
    noMoreQuestions: '「{cat}」沒有更多題目了。',
    altCategoryList: '【{cat}】第 {p} 頁（共 {n} 題）',
    nextPage: '下一頁'
  },
  ja: {
    welcome: '社内 Q&A アシスタントへようこそ！キーワードを入力して検索するか、下の「📋 一覧」をタップしてください。',
    noCategory: '現在、インデックスにカテゴリデータがありません。',
    selectCategoryTitle: '部門・カテゴリを選択：',
    selectCategorySub: '下のカテゴリをタップして該当部門の質問を表示',
    altMenu: '部門・カテゴリを選択：',
    catNotFound: 'カテゴリ「{cat}」の質問が見つかりませんでした。「メニュー」をもう一度入力してください。',
    noMoreQuestions: '「{cat}」の質問はこれ以上ありません。',
    altCategoryList: '【{cat}】{p} ページ目（全 {n} 件）',
    nextPage: '次のページ'
  }
};

function t_(key, vars) {
  var dict = I18N[LANG_] || I18N.zh;
  var s = dict[key] || I18N.zh[key] || key;
  if (vars) {
    Object.keys(vars).forEach(function (k) {
      s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
    });
  }
  return s;
}