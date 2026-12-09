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
