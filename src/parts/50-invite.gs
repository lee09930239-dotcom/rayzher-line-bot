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
