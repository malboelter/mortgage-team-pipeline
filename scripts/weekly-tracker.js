/* ===== Weekly Tracker (shared team tab). Shell: viewWeeklyTracker / weeklyEnsure / weeklyHandleAct ===== */
var viewWeeklyTracker, weeklyEnsure, weeklyHandleAct;
(function () {
var WEEKLY = { week: '', view: 'week', data: null, history: null, scorecard: null, loading: false, err: '', settings: false, pop: null, justDenied: {} };

var WT_PHONE = [
  ['leads', 'Leads'],
  ['referral_partners', 'Referral Partners'],
  ['past_clients', 'Past Clients'],
  ['current_clients', 'Current Clients'],
  ['vips', 'VIPs'],
  ['whales', 'Whales']
];
var WT_EMAIL = WT_PHONE.slice(0, 4);
var WT_THEME = {
  mon: 'Called 10 Of Top 40 VIPs',
  tue: 'Called Status Updates',
  wed: 'Called Hot & Old Leads',
  thu: 'Called Past Clients',
  fri: 'Called 10 New Whales'
};
var WT_CAT_LABEL = {
  face_to_face: 'Face To Face',
  break_bread: 'Break Bread',
  phone_call: 'Great Phone Calls',
  email: 'Great Emails',
  asked_business: 'Must Ask For Business Or 1 Referral',
  event: 'Events',
  video: 'Videos',
  theme_day: 'Theme Day Calls',
  thank_you_card: 'Thank You Cards',
  warm_lead: 'Warm Non-Internet Leads',
  application: 'Applications',
  preapproval: 'Pre-Approvals'
};
var WT_DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend'];

function wtToday() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch (e) { return new Date().toISOString().slice(0, 10); }
}
function wtMdy(v) {
  var s = String(v || '').slice(0, 10);
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? m[2] + '-' + m[3] + '-' + m[1] : (v ? (typeof liveFormatDate === 'function' ? liveFormatDate(v) : s) : '—');
}
function wtAddDays(day, n) {
  var p = String(day).slice(0, 10).split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function wtWeekStart(day) {
  var s = String(day || wtToday()).slice(0, 10);
  var p = s.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
  var dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return d.toISOString().slice(0, 10);
}
function wtGoal(data, key) {
  var g = data && data.goals && data.goals[key];
  return g || { goal_min: 0, goal_max: null };
}
function wtProgressHtml(total, goal) {
  var min = Number(goal && goal.goal_min) || 0;
  var max = goal && goal.goal_max != null ? Number(goal.goal_max) : null;
  var label = max != null && max !== min ? min + '–' + max : String(min || '—');
  if (!min && !max) {
    return '<div class="wt-goal"><div class="wt-goal-n">' + esc(String(total)) + '</div></div>';
  }
  var pct = min > 0 ? Math.min(100, Math.round((Number(total) || 0) / min * 100)) : 0;
  var cls = (Number(total) || 0) >= min ? ((max != null && Number(total) > max) ? 'over' : 'met') : '';
  return '<div class="wt-goal"><div class="wt-goal-n">' + esc(String(total)) + ' / ' + esc(label) + '</div>' +
    '<div class="wt-bar-track" title="' + esc(String(total) + ' Of ' + label) + '"><div class="wt-bar-fill ' + cls + '" style="width:' + pct + '%"></div></div></div>';
}
function wtCount(data, cat, day) {
  var c = data && data.counts && data.counts[cat];
  return c ? (Number(c[day]) || 0) : 0;
}
function wtAuto(data, which, day) {
  var c = data && data.auto && data.auto[which];
  return c ? (Number(c[day]) || 0) : 0;
}

function wtColHeaders(dates) {
  var labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Weekend'];
  var h = '<th class="wt-act">Activity</th>';
  for (var i = 0; i < 5; i++) h += '<th>' + labels[i] + '<div class="sub" style="color:#C0E1FC;font-weight:500">' + esc(wtMdy(dates[i])) + '</div></th>';
  h += '<th>Weekend<div class="sub" style="color:#C0E1FC;font-weight:500">' + esc(wtMdy(dates[5]) + ' – ' + wtMdy(dates[6])) + '</div></th>';
  h += '<th>Total</th><th class="wt-goal">Total Vs Goal</th>';
  return h;
}

function wtCell(cat, dayKey, n, opts) {
  opts = opts || {};
  if (opts.auto) {
    var btn = n ? '<button type="button" class="wt-num has" data-act="weekly-auto" data-cat="' + esc(cat) + '" data-day="' + esc(dayKey) + '" title="Counted From The Pipeline">' + n + '</button>' : '<span class="sub">—</span>';
    return '<td>' + btn + '</td>';
  }
  return '<td><div class="wt-cell">' +
    '<button type="button" class="wt-pm" data-act="weekly-minus" data-cat="' + esc(cat) + '" data-day="' + esc(dayKey) + '"' + (opts.phoneType ? ' data-phone="' + esc(opts.phoneType) + '"' : '') + (opts.asked ? ' data-asked="1"' : '') + ' aria-label="Decrease">−</button>' +
    '<button type="button" class="wt-num' + (n ? ' has' : '') + '" data-act="weekly-list" data-cat="' + esc(cat) + '" data-day="' + esc(dayKey) + '"' + (opts.phoneType ? ' data-phone="' + esc(opts.phoneType) + '"' : '') + (opts.asked ? ' data-asked="1"' : '') + '>' + n + '</button>' +
    '<button type="button" class="wt-pm" data-act="weekly-plus" data-cat="' + esc(cat) + '" data-day="' + esc(dayKey) + '"' + (opts.phoneType ? ' data-phone="' + esc(opts.phoneType) + '"' : '') + (opts.asked ? ' data-asked="1"' : '') + ' aria-label="Increase">+</button>' +
    '</div></td>';
}

function wtThemeCell(dayKey, val) {
  if (dayKey === 'weekend') return '<td><span class="sub">—</span></td>';
  var yes = val === true, no = val === false;
  return '<td><div class="wt-yn">' +
    '<button type="button" class="' + (yes ? 'on-yes' : '') + '" data-act="weekly-theme" data-day="' + esc(dayKey) + '" data-yes="1">Yes</button>' +
    '<button type="button" class="' + (no ? 'on-no' : '') + '" data-act="weekly-theme" data-day="' + esc(dayKey) + '" data-yes="0">No</button>' +
    '</div></td>';
}

function wtManualRow(data, cat, title, sub, goalKey) {
  var c = (data.counts && data.counts[cat]) || {};
  var h = '<tr><th>' + esc(title) + (sub ? '<span class="wt-sub">' + sub + '</span>' : '') + '</th>';
  WT_DAY_ORDER.forEach(function (k) { h += wtCell(cat, k, Number(c[k]) || 0); });
  h += '<td class="wt-total">' + (Number(c.total) || 0) + '</td><td>' + wtProgressHtml(Number(c.total) || 0, wtGoal(data, goalKey || (cat === 'phone_call' ? 'phone_calls' : cat === 'video' ? 'videos' : cat === 'thank_you_card' ? 'thank_you_cards' : cat === 'warm_lead' ? 'warm_leads' : cat))) + '</td></tr>';
  return h;
}

function wtTable(data) {
  var dates = data.dates || [];
  var h = '<div class="wt-table-wrap"><table class="wt-table"><thead><tr>' + wtColHeaders(dates) + '</tr></thead><tbody>';
  h += wtManualRow(data, 'face_to_face', 'Face To Face', 'Up To 2 People', 'face_to_face');
  h += wtManualRow(data, 'break_bread', 'Break Bread', '', 'break_bread');
  h += wtManualRow(data, 'phone_call', 'Great Phone Calls', 'Tagged By Type · 75 / Week', 'phone_calls');
  var types = (data.counts && data.counts.phone_types) || {};
  WT_PHONE.forEach(function (pair) {
    var c = types[pair[0]] || {};
    h += '<tr class="wt-subrow"><th>' + esc(pair[1]) + '</th>';
    WT_DAY_ORDER.forEach(function (k) { h += wtCell('phone_call', k, Number(c[k]) || 0, { phoneType: pair[0] }); });
    h += '<td class="wt-total">' + (Number(c.total) || 0) + '</td><td></td></tr>';
  });
  var asked = (data.counts && data.counts.asked_business) || {};
  h += '<tr class="wt-subrow"><th>Must Ask For Business Or 1 Referral<span class="wt-sub">Count Of Calls Where You Asked</span></th>';
  WT_DAY_ORDER.forEach(function (k) { h += wtCell('phone_call', k, Number(asked[k]) || 0, { asked: true }); });
  h += '<td class="wt-total">' + (Number(asked.total) || 0) + '</td><td></td></tr>';

  h += wtManualRow(data, 'email', 'Great Emails', 'Tagged By Type', 'emails');
  var etypes = (data.counts && data.counts.email_types) || {};
  WT_EMAIL.forEach(function (pair) {
    var c = etypes[pair[0]] || {};
    h += '<tr class="wt-subrow"><th>' + esc(pair[1]) + '</th>';
    WT_DAY_ORDER.forEach(function (k) { h += wtCell('email', k, Number(c[k]) || 0, { phoneType: pair[0] }); });
    h += '<td class="wt-total">' + (Number(c.total) || 0) + '</td><td></td></tr>';
  });

  var ev = (data.counts && data.counts.event) || {};
  var evGoal = wtGoal(data, 'events');
  h += '<tr><th>Events<span class="wt-sub">Attend Or Host, 3+ People</span></th>';
  WT_DAY_ORDER.forEach(function (k) { h += wtCell('event', k, Number(ev[k]) || 0); });
  h += '<td class="wt-total">' + (Number(ev.total) || 0) + '</td><td>' + wtProgressHtml(Number(data.events_mtd) || 0, evGoal) +
    '<div class="wt-mtd">Month To Date · ' + esc((data.events_month || '').slice(5, 7) + '-' + (data.events_month || '').slice(0, 4) || '') + '</div></td></tr>';

  h += wtManualRow(data, 'video', 'Videos', '500 People', 'videos');

  var theme = (data.counts && data.counts.theme_day) || {};
  h += '<tr><th>Theme Day Calls</th>';
  WT_DAY_ORDER.forEach(function (k) {
    if (k === 'weekend') h += '<td><span class="sub">—</span></td>';
    else h += wtThemeCell(k, theme[k]);
  });
  var yesN = 0;
  ['mon', 'tue', 'wed', 'thu', 'fri'].forEach(function (k) { if (theme[k] === true) yesN++; });
  h += '<td class="wt-total">' + yesN + ' Yes</td><td><div class="wt-mtd">';
  ['mon', 'tue', 'wed', 'thu', 'fri'].forEach(function (k) {
    h += '<div>' + esc(k.charAt(0).toUpperCase() + k.slice(1) + ': ' + WT_THEME[k]) + '</div>';
  });
  h += '</div></td></tr>';

  h += wtManualRow(data, 'thank_you_card', 'Thank You Cards', '10 Can Be Birthday Cards', 'thank_you_cards');
  h += wtManualRow(data, 'warm_lead', 'Warm Non-Internet Leads', '5–10 / Week', 'warm_leads');

  ['applications', 'preapprovals'].forEach(function (which) {
    var c = (data.auto && data.auto[which]) || {};
    var title = which === 'applications' ? 'Applications' : 'Pre-Approvals';
    h += '<tr class="wt-auto"><th>' + title + '<span class="wt-sub">Counted From The Pipeline</span></th>';
    WT_DAY_ORDER.forEach(function (k) { h += wtCell(which === 'applications' ? 'application' : 'preapproval', k, Number(c[k]) || 0, { auto: true }); });
    h += '<td class="wt-total">' + (Number(c.total) || 0) + '</td><td>' + wtProgressHtml(Number(c.total) || 0, wtGoal(data, which)) + '</td></tr>';
  });

  h += '</tbody></table></div>';
  return h;
}

function wtSuggestions(data) {
  var list = (data && data.suggestions) || [];
  if (!list.length) return '';
  var h = '<section class="wt-sug"><h3>Suggestions To Accept</h3><p class="sub" style="margin:0 0 8px">These are not added until you accept them. Suggestions come from {{LO_FIRST}}\'s calendar only (not {{LOA_FIRST}}\'s), and closing, signing, CTC, or funding events are left out. Meetings with a matched partner or client count as Face To Face; lunch, coffee, dinner, or breakfast become Break Bread. Done birthday and thank-you-card to-dos become Thank You Cards.</p><div class="wt-sug-list">';
  list.forEach(function (s) {
    h += '<div class="wt-sug-row"><div class="wt-sug-main"><b>' + esc(WT_CAT_LABEL[s.category] || s.category) + '</b> · ' + esc(wtMdy(s.day)) +
      '<div>' + esc(s.label || '') + (s.partner_name ? ' · Partner: ' + esc(s.partner_name) : (s.client_name ? ' · ' + esc(s.client_name) : '')) +
      (s.mailbox ? ' <span class="sub">(' + esc(s.mailbox.charAt(0).toUpperCase() + s.mailbox.slice(1)) + ' Calendar)</span>' : '') + '</div></div>' +
      (WEEKLY.justDenied && WEEKLY.justDenied[s.key]
        ? '<span class="wt-denied-lab">Denied</span><button type="button" class="btn quiet" data-act="weekly-undeny" data-key="' + esc(s.key) + '" data-cat="' + esc(s.category) + '">Undo</button>'
        : '<button type="button" class="btn solid" data-act="weekly-accept" data-key="' + esc(s.key) + '">Accept</button>' +
          '<button type="button" class="btn quiet" data-act="weekly-deny" data-key="' + esc(s.key) + '" data-cat="' + esc(s.category) + '">Deny</button>') +
      '</div>';
  });
  return h + '</div></section>';
}

function wtSettings(data) {
  if (!WEEKLY.settings) return '';
  var goals = (data && data.goals) || {};
  var rows = [
    ['face_to_face', 'Face To Face'],
    ['break_bread', 'Break Bread'],
    ['phone_calls', 'Great Phone Calls'],
    ['emails', 'Great Emails (Optional Goal)'],
    ['events', 'Events (Per Month)'],
    ['videos', 'Videos'],
    ['thank_you_cards', 'Thank You Cards'],
    ['warm_leads', 'Warm Non-Internet Leads (Min – Max)'],
    ['applications', 'Applications (Optional Goal)'],
    ['preapprovals', 'Pre-Approvals (Optional Goal)']
  ];
  var h = '<section class="wt-set"><h3>Weekly Goals</h3><div class="wt-set-grid">';
  rows.forEach(function (r) {
    var g = goals[r[0]] || {};
    h += '<label>' + esc(r[1]) + '<span style="display:flex;gap:6px">';
    h += '<input type="number" min="0" step="1" data-wt-goal="' + r[0] + '" data-wt-which="min" value="' + esc(String(g.goal_min != null ? g.goal_min : '')) + '" aria-label="' + esc(r[1] + ' Goal') + '">';
    if (r[0] === 'warm_leads') h += '<input type="number" min="0" step="1" data-wt-goal="' + r[0] + '" data-wt-which="max" value="' + esc(String(g.goal_max != null ? g.goal_max : '')) + '" aria-label="Warm Leads Max">';
    h += '</span></label>';
  });
  h += '</div><div class="acts" style="margin-top:10px"><button type="button" class="btn solid" data-act="weekly-goals-save">Save Goals</button></div></section>';
  return h;
}

function wtHistoryView() {
  var hist = WEEKLY.history;
  if (!hist) return '<div class="empty">Loading History…</div>';
  var weeks = hist.weeks || [];
  var goals = hist.goals || {};
  var cols = [
    ['face_to_face', 'Face To Face', 'face_to_face'],
    ['break_bread', 'Break Bread', 'break_bread'],
    ['phone_calls', 'Phone Calls', 'phone_calls'],
    ['emails', 'Great Emails', 'emails'],
    ['thank_you_cards', 'Thank You Cards', 'thank_you_cards'],
    ['videos', 'Videos', 'videos'],
    ['warm_leads', 'Warm Leads', 'warm_leads'],
    ['events_mtd', 'Events MTD', 'events'],
    ['applications', 'Applications', 'applications'],
    ['preapprovals', 'Pre-Approvals', 'preapprovals']
  ];
  var current = WEEKLY.week || wtWeekStart(wtToday());
  var h = '<div class="wt-table-wrap" style="overflow-x:auto"><table class="wt-hist"><thead><tr><th>Week</th>';
  cols.forEach(function (c) { h += '<th>' + esc(c[1]) + '</th>'; });
  h += '</tr></thead><tbody>';
  weeks.slice().reverse().forEach(function (w) {
    h += '<tr class="' + (w.week_start === current ? 'current' : '') + '"><td><button type="button" class="linkish" data-act="weekly-open-week" data-week="' + esc(w.week_start) + '">' +
      esc(wtMdy(w.week_start) + ' – ' + wtMdy(w.week_end)) + '</button></td>';
    cols.forEach(function (c) {
      var n = Number(w[c[0]]) || 0;
      var g = goals[c[2]] || {};
      var min = Number(g.goal_min) || 0;
      var cls = min && n >= min ? 'wt-hit' : 'wt-miss';
      var lab = min ? n + ' / ' + (g.goal_max != null && g.goal_max !== g.goal_min ? g.goal_min + '–' + g.goal_max : g.goal_min) : String(n);
      h += '<td class="' + cls + '">' + esc(lab) + '</td>';
    });
    h += '</tr>';
  });
  return h + '</tbody></table></div>';
}


/* ---------------- Scorecard (sub-view of Weekly Tracker) ---------------- */

function wscNum(n, d) {
  if (n == null || isNaN(n)) return '<span class="sub">—</span>';
  var v = Number(n);
  return (d ? v.toFixed(d).replace(/\.0+$/, '') : String(Math.round(v)));
}
function wscMoney(n) {
  if (n == null || isNaN(n)) return '<span class="sub">—</span>';
  var v = Number(n);
  if (v >= 1000000) return '$' + (v / 1000000).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + 'M';
  if (v >= 1000) return '$' + Math.round(v / 1000) + 'K';
  return '$' + Math.round(v);
}
function wscCap(n, kind) {
  if (n == null) return '<span class="sub" title="Not Captured Yet">n/a</span>';
  return kind === 'money' ? wscMoney(n) : wscNum(n);
}
function wscMD(day) { return wtMdy(day).slice(0, 5); }
function wscTrend(t, early) {
  var map = { up: ['▲', 'Up'], down: ['▼', 'Down'], flat: ['●', 'Flat'], na: ['—', 'No Data'] };
  var m = map[t] || map.na;
  return '<span class="wsc-trend ' + t + (early ? ' early' : '') + '">' + m[0] + ' ' + m[1] + '</span>';
}

function wscChart1(sc) {
  var W = 940, H = 280, L = 44, R = 44, T = 18, B = 40;
  var weeks = sc.weeks;
  var n = weeks.length;
  var iw = W - L - R, ih = H - T - B;
  var slot = iw / n;
  var maxC = 1;
  weeks.forEach(function (w) {
    var o = w.outcomes || {};
    if (o.apps != null && o.apps > maxC) maxC = o.apps;
    if (o.preapps != null && o.preapps > maxC) maxC = o.preapps;
  });
  maxC = Math.max(4, Math.ceil(maxC / 2) * 2);
  var yS = function (v) { return T + ih - (v / 100) * ih; };
  var yC = function (v) { return T + ih - (v / maxC) * ih; };
  var s = '<svg class="wsc-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Greatness Score Compared With Applications And Pre-Approvals By Week">';
  [0, 25, 50, 75, 100].forEach(function (g) {
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yS(g) + '" y2="' + yS(g) + '" stroke="#E3EAF0"/>' +
      '<text x="' + (L - 6) + '" y="' + (yS(g) + 4) + '" text-anchor="end" class="wsc-ax">' + g + '%</text>';
  });
  [0, 0.5, 1].forEach(function (f) {
    var v = Math.round(maxC * f);
    s += '<text x="' + (W - R + 6) + '" y="' + (yC(v) + 4) + '" class="wsc-ax">' + v + '</text>';
  });
  weeks.forEach(function (w, i) {
    var x = L + i * slot;
    var cx = x + slot / 2;
    if (w.is_tracker_week && w.activity && w.activity.score != null) {
      var hh = (w.activity.score / 100) * ih;
      s += '<rect x="' + (x + slot * 0.2) + '" y="' + (T + ih - hh) + '" width="' + (slot * 0.6) + '" height="' + Math.max(hh, 1) + '" fill="#C0E1FC" stroke="#7EB6D9"/>' +
        '<text x="' + cx + '" y="' + (T + ih - hh - 4) + '" text-anchor="middle" class="wsc-ax">' + w.activity.score + '%</text>';
    }
    s += '<text x="' + cx + '" y="' + (H - 22) + '" text-anchor="middle" class="wsc-ax">' + esc(wscMD(w.week_start)) + '</text>';
  });
  var first = -1;
  weeks.forEach(function (w, i) { if (first < 0 && w.is_tracker_week) first = i; });
  if (first >= 0) {
    var tx = L + first * slot;
    s += '<line x1="' + tx + '" x2="' + tx + '" y1="' + T + '" y2="' + (T + ih) + '" stroke="#08384F" stroke-dasharray="4 3"/>' +
      '<text x="' + (tx + 4) + '" y="' + (T + 10) + '" class="wsc-ax" fill="#08384F">Tracker Starts</text>';
  }
  function line(key, color) {
    var segs = [], cur = [], pts = '';
    weeks.forEach(function (w, i) {
      var v = w.outcomes ? w.outcomes[key] : null;
      if (v == null) { if (cur.length) segs.push(cur); cur = []; return; }
      var x = L + i * slot + slot / 2, y = yC(v);
      cur.push(x + ',' + y);
      pts += '<circle cx="' + x + '" cy="' + y + '" r="3.5" fill="' + color + '"/>';
    });
    if (cur.length) segs.push(cur);
    var path = '';
    segs.forEach(function (sg) { if (sg.length > 1) path += '<polyline fill="none" stroke="' + color + '" stroke-width="2.2" points="' + sg.join(' ') + '"/>'; });
    return path + pts;
  }
  s += line('apps', '#7EB6D9') + line('preapps', '#08384F');
  s += '</svg>';
  return s;
}

function wscChart2(sc) {
  var W = 940, H = 220, L = 44, R = 20, T = 14, B = 36;
  var weeks = sc.weeks, n = weeks.length, iw = W - L - R, ih = H - T - B, slot = iw / n;
  var maxC = 1;
  weeks.forEach(function (w) { if (w.outcomes && w.outcomes.closings > maxC) maxC = w.outcomes.closings; if (w.outcomes && w.outcomes.new_partners > maxC) maxC = w.outcomes.new_partners; });
  maxC = Math.max(3, maxC);
  var y = function (v) { return T + ih - (v / maxC) * ih; };
  var s = '<svg class="wsc-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Closings And New Referral Partners By Week">';
  for (var g = 0; g <= maxC; g += Math.ceil(maxC / 4)) {
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="#E3EAF0"/><text x="' + (L - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end" class="wsc-ax">' + g + '</text>';
  }
  var first = -1;
  weeks.forEach(function (w, i) {
    var o = w.outcomes || {};
    var x = L + i * slot;
    var bw = slot * 0.32;
    if (o.closings != null) s += '<rect x="' + (x + slot * 0.14) + '" y="' + y(o.closings) + '" width="' + bw + '" height="' + Math.max(ih - (y(o.closings) - T), 0.5) + '" fill="#08384F"/>';
    if (o.new_partners != null) s += '<rect x="' + (x + slot * 0.14 + bw + 2) + '" y="' + y(o.new_partners) + '" width="' + bw + '" height="' + Math.max(ih - (y(o.new_partners) - T), 0.5) + '" fill="#7EB6D9"/>';
    s += '<text x="' + (x + slot / 2) + '" y="' + (H - 16) + '" text-anchor="middle" class="wsc-ax">' + esc(wscMD(w.week_start)) + '</text>';
    if (first < 0 && w.is_tracker_week) first = i;
  });
  if (first >= 0) {
    var tx = L + first * slot;
    s += '<line x1="' + tx + '" x2="' + tx + '" y1="' + T + '" y2="' + (T + ih) + '" stroke="#08384F" stroke-dasharray="4 3"/>';
  }
  return s + '</svg>';
}

function wscCompareTable(sc) {
  var bw = sc.baseline_window || {};
  var h = '<div class="wt-table-wrap"><table class="wt-hist wsc-tbl"><thead><tr><th>Outcome</th>' +
    '<th>Before Tracker<br><span class="wsc-th">Weekly Avg</span></th>' +
    '<th>Since Tracker<br><span class="wsc-th">Weekly Avg (Completed Weeks)</span></th>' +
    '<th>This Week So Far</th><th>Trend</th></tr></thead><tbody>';
  (sc.compare || []).forEach(function (c) {
    var money = c.key === 'volume';
    var f = function (v) { return v == null ? '<span class="sub">—</span>' : (money ? wscMoney(v) : wscNum(v, 1)); };
    var sinceCell = c.since_weeks ? f(c.since_avg) + ' <span class="sub">(' + c.since_weeks + ' Wk)</span>' : '<span class="sub">None Yet</span>';
    h += '<tr><td>' + esc(c.label) + '</td><td>' + f(c.baseline_avg) + ' <span class="sub">(' + c.baseline_weeks + ' Wk)</span></td><td>' + sinceCell + '</td><td>' + f(c.this_week) + '</td><td>' + wscTrend(c.trend, c.too_early) + '</td></tr>';
  });
  h += '</tbody></table></div>' +
    '<p class="wt-note" style="margin-top:8px">Before Tracker = ' + esc(wtMdy(bw.from)) + ' – ' + esc(wtMdy(bw.to)) + ' (up to ' + bw.weeks + ' weeks). Applications, Pre-Approvals, Moved To Processing and Applications From Partners only have pipeline history back to ' +
    esc(sc.capture && sc.capture.applications_from ? wtMdy(sc.capture.applications_from) : 'n/a') + ' (stage changes from ' + esc(sc.capture && sc.capture.stages_from ? wtMdy(sc.capture.stages_from) : 'n/a') + '), so their baseline uses only the weeks we actually captured, shown in parentheses. ' +
    (sc.tracker_weeks_completed < 2 ? 'Trend arrows are muted until at least two full tracker weeks exist.' : '') + '</p>';
  return h;
}

function wscActivityTable(sc) {
  var rowsKeys = [];
  (sc.weeks.filter(function (w) { return w.activity; })[0] || { activity: { rows: [] } }).activity.rows.forEach(function (r) { rowsKeys.push([r.key, r.label]); });
  if (!rowsKeys.length) {
    ['face_to_face', 'break_bread', 'phone_calls', 'events', 'videos', 'thank_you_cards', 'warm_leads'].forEach(function (k) { rowsKeys.push([k, (WT_CAT_LABEL[k] || k.replace(/_/g, ' ')).replace(/\b\w/g, function (c) { return c.toUpperCase(); })]); });
  }
  var emailInGoals = rowsKeys.some(function (k) { return k[0] === 'emails'; });
  var h = '<div class="wt-table-wrap"><table class="wt-hist wsc-tbl"><thead><tr><th>Week</th><th>Greatness Score</th>';
  rowsKeys.forEach(function (k) { h += '<th>' + esc(k[1]) + '</th>'; });
  if (!emailInGoals) h += '<th>Great Emails<br><span class="wsc-th">Count, No Goal</span></th>';
  h += '</tr></thead><tbody>';
  sc.weeks.slice().reverse().forEach(function (w) {
    h += '<tr class="' + (w.is_current ? 'current' : '') + '"><td>' + esc(wtMdy(w.week_start) + ' – ' + wtMdy(w.week_end)) + (w.is_current ? ' <span class="sub">(So Far)</span>' : '') + '</td>';
    if (!w.activity) {
      h += '<td colspan="' + (rowsKeys.length + 1 + (emailInGoals ? 0 : 1)) + '" class="wsc-pre">Before The Tracker Started</td>';
    } else {
      h += '<td><b>' + (w.activity.score == null ? '—' : w.activity.score + '%') + '</b></td>';
      rowsKeys.forEach(function (k) {
        var r = (w.activity.rows || []).filter(function (x) { return x.key === k[0]; })[0];
        h += r ? '<td class="' + (r.pct >= 1 ? 'wt-hit' : 'wt-miss') + '">' + Math.round(r.pct * 100) + '% <span class="sub">(' + r.actual + '/' + r.goal + ')</span></td>' : '<td class="sub">—</td>';
      });
      if (!emailInGoals) h += '<td>' + (Number(w.activity.emails) || 0) + '</td>';
    }
    h += '</tr>';
  });
  [['four', '4-Week Average'], ['twelve', '12-Week Average']].forEach(function (p) {
    var r = sc.rolling[p[0]];
    h += '<tr class="wsc-roll"><td>' + p[1] + ' <span class="sub">(Completed Weeks)</span></td><td colspan="' + (rowsKeys.length + 1) + '" class="wsc-pre">' +
      (r.score == null ? '<span class="sub">No Completed Tracker Weeks Yet</span>' : 'Greatness Score ' + r.score + '% <span class="sub">(' + r.tracker_weeks + ' Tracker Week' + (r.tracker_weeks === 1 ? '' : 's') + ')</span>') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}

function wscOutcomeTable(sc) {
  var cols = [['apps', 'New Applications'], ['preapps', 'Pre-Approvals'], ['processing', 'Moved To Processing'], ['closings', 'Closings'], ['volume', 'Closed Volume', 'money'], ['new_partners', 'New Referral Partners'], ['partner_apps', 'Applications From Partners'], ['partner_closings', 'Closings From Partners']];
  var h = '<div class="wt-table-wrap"><table class="wt-hist wsc-tbl"><thead><tr><th>Week</th>';
  cols.forEach(function (c) { h += '<th>' + esc(c[1]) + '</th>'; });
  h += '</tr></thead><tbody>';
  sc.weeks.slice().reverse().forEach(function (w) {
    var o = w.outcomes || {};
    h += '<tr class="' + (w.is_current ? 'current' : '') + '"><td>' + esc(wtMdy(w.week_start) + ' – ' + wtMdy(w.week_end)) + (w.is_current ? ' <span class="sub">(So Far)</span>' : '') + '</td>';
    cols.forEach(function (c) { h += '<td>' + wscCap(o[c[0]], c[2]) + '</td>'; });
    h += '</tr>';
  });
  [['four', '4-Week Average'], ['twelve', '12-Week Average']].forEach(function (p) {
    var r = sc.rolling[p[0]];
    h += '<tr class="wsc-roll"><td>' + p[1] + '</td>';
    cols.forEach(function (c) { h += '<td>' + (c[2] === 'money' ? wscMoney(r.outcomes[c[0]]) : wscNum(r.outcomes[c[0]], 1)) + '</td>'; });
    h += '</tr>';
  });
  return h + '</tbody></table></div>';
}

function wscPartnerView(sc) {
  var p = sc.partners || [];
  var h = '<h3 class="wsc-h">Partner Follow-Through</h3>';
  if (!p.length) {
    return h + '<div class="wt-empty">No Partner Activity Has Been Logged On The Tracker Yet. When You Tag A Partner On A Call, Visit Or Card, They Show Up Here With The Loans That Come From Them Afterward.</div>';
  }
  h += '<div class="wt-table-wrap"><table class="wt-hist wsc-tbl"><thead><tr><th>Partner</th><th>Touches</th><th>First Touch</th><th>Last Touch</th><th>Closings 90 Days Before</th><th>Applications Since</th><th>Closings Since</th><th>Closed Volume Since</th><th>Open Loans Now</th></tr></thead><tbody>';
  p.forEach(function (r) {
    h += '<tr><td>' + esc(r.partner) + '</td><td>' + r.touches + '</td><td>' + esc(wtMdy(r.first_touch)) + '</td><td>' + esc(wtMdy(r.last_touch)) + '</td><td>' + r.closings_90d_before + '</td><td>' + r.applications_since + '</td><td>' + r.closings_since + '</td><td>' + wscMoney(r.volume_since) + '</td><td>' + r.open_loans_now + '</td></tr>';
  });
  return h + '</tbody></table></div><p class="wt-note" style="margin-top:8px">Loans can take weeks or months to show up after a touch, and a partner who was already sending business would look the same here. Read this as a list to watch, not as credit.</p>';
}

function wtScorecardView() {
  var sc = WEEKLY.scorecard;
  if (!sc) return '<div class="empty">Loading Scorecard…</div>';
  var cur = sc.weeks[sc.weeks.length - 1];
  var done = sc.tracker_weeks_completed;
  var h = '<div class="wsc-note"><b>Correlation, Not Proof.</b> This puts the weeks with more tracker activity next to the weeks with more results. Results usually lag activity by weeks or months, and only ' +
    (sc.tracker_weeks_total) + ' tracker week' + (sc.tracker_weeks_total === 1 ? '' : 's') + ' exist so far (' + done + ' complete), so the early numbers can swing a lot. Treat the arrows as a conversation starter until a few more weeks are logged.</div>';
  h += '<div class="wsc-cards">' +
    '<div class="wsc-card"><div class="wsc-k">Greatness Score This Week</div><div class="wsc-v">' + (sc.this_week_score == null ? '—' : sc.this_week_score + '%') + '</div><div class="sub">Average % To Goal, Each Goal Capped At 100%</div></div>' +
    '<div class="wsc-card"><div class="wsc-k">4-Week Average Score</div><div class="wsc-v">' + (sc.rolling.four.score == null ? '—' : sc.rolling.four.score + '%') + '</div><div class="sub">' + (sc.rolling.four.tracker_weeks || 0) + ' Completed Tracker Week(s)</div></div>' +
    '<div class="wsc-card"><div class="wsc-k">Closings This Week So Far</div><div class="wsc-v">' + wscNum(cur.outcomes && cur.outcomes.closings) + '</div><div class="sub">From Funding Vouchers</div></div>' +
    '<div class="wsc-card"><div class="wsc-k">Applications This Week So Far</div><div class="wsc-v">' + wscNum(cur.outcomes && cur.outcomes.apps) + '</div><div class="sub">Pipeline, Team Loans Only</div></div>' +
    '</div>';
  h += '<h3 class="wsc-h">Activity Score Vs. Applications And Pre-Approvals</h3>' +
    '<div class="wsc-chart">' + wscChart1(sc) +
    '<div class="wsc-legend"><span><i style="background:#C0E1FC;border:1px solid #7EB6D9"></i>Greatness Score (Left Axis)</span><span><i style="background:#7EB6D9"></i>New Applications</span><span><i style="background:#08384F"></i>Pre-Approvals</span></div></div>';
  h += '<h3 class="wsc-h">Before Vs. Since The Tracker</h3>' + wscCompareTable(sc);
  h += '<h3 class="wsc-h">Weekly Activity (% To Goal)</h3>' + wscActivityTable(sc);
  h += '<h3 class="wsc-h">Weekly Outcomes</h3>' + wscOutcomeTable(sc);
  h += '<h3 class="wsc-h">Closings And New Referral Partners By Week</h3><div class="wsc-chart">' + wscChart2(sc) +
    '<div class="wsc-legend"><span><i style="background:#08384F"></i>Closings</span><span><i style="background:#7EB6D9"></i>New Referral Partners</span></div></div>';
  h += wscPartnerView(sc);
  h += '<div class="wsc-note" style="margin-top:14px"><b>What These Numbers Count.</b> Team loans only ({{LO_FIRST}} as loan officer, {{LOA_FIRST}} as assistant, {{PROC_FIRST}} as processor). Closings, closed volume, partner closings and new partners come from the funding vouchers, so a closing appears once its voucher is entered. A voucher still marked Projected counts as a closing once its closing date has passed. ' +
    'Applications, pre-approvals and moves to processing are counted from pipeline changes since they were first recorded, and weeks before that show n/a instead of zero. A new partner is the week a partner first shows up on a closing, an application or was added by hand.</div>';
  return h;
}

function weeklyLoadScorecard(refresh) {
  WEEKLY.view = 'scorecard';
  weeklyPaint();
  return api('/api/weekly-tracker/scorecard' + (refresh ? '?refresh=1' : '')).then(function (d) {
    WEEKLY.scorecard = d;
    weeklyPaint();
  }).catch(function (e) {
    toast(e.message || 'Scorecard Failed');
  });
}

function wtToolbar() {
  var d = WEEKLY.data;
  var start = (d && d.week_start) || WEEKLY.week || wtWeekStart(wtToday());
  var end = (d && d.week_end) || wtAddDays(start, 6);
  var sc = WEEKLY.view === 'scorecard';
  return '<div class="wt-bar">' +
    '<h2>' + (sc ? 'Weekly Scorecard' : 'Weekly Tracker') + '</h2>' +
    (sc ? '' :
    '<button type="button" class="btn quiet" data-act="weekly-prev" aria-label="Previous Week">‹ Prev</button>' +
    '<div class="wt-week-label">' + esc(wtMdy(start) + ' – ' + wtMdy(end)) + '</div>' +
    '<button type="button" class="btn quiet" data-act="weekly-next" aria-label="Next Week">Next ›</button>' +
    '<button type="button" class="btn quiet" data-act="weekly-this">This Week</button>') +
    '<button type="button" class="btn' + (WEEKLY.view === 'history' ? ' solid' : ' quiet') + '" data-act="weekly-history">' + (WEEKLY.view === 'history' ? 'Week View' : 'History') + '</button>' +
    '<button type="button" class="btn' + (sc ? ' solid' : ' quiet') + '" data-act="weekly-scorecard">' + (sc ? 'Week View' : 'Scorecard') + '</button>' +
    (WEEKLY.view === 'week' ? '<button type="button" class="btn quiet" data-act="weekly-settings">' + (WEEKLY.settings ? 'Hide Goals' : 'Goals') + '</button>' : '') +
    '</div>';
}

viewWeeklyTracker = function () {
  var body;
  if (WEEKLY.loading && !WEEKLY.data) body = '<div class="empty">Loading Weekly Tracker…</div>';
  else if (WEEKLY.err && !WEEKLY.data) body = '<div class="empty">' + esc(WEEKLY.err) + '</div>';
  else if (WEEKLY.view === 'history') body = wtHistoryView();
  else if (WEEKLY.view === 'scorecard') body = wtScorecardView();
  else {
    var d = WEEKLY.data || { dates: [], counts: {}, auto: {}, suggestions: [], goals: {} };
    body = wtSettings(d) +
      '<p class="wt-note">This is one shared team tracker. Phone calls are entered by hand — we do not have call data to suggest them. Past client check-in emails (6 month and anniversary) are added to Great Emails → Past Clients when you mark the to-do done; open the list and tap Remove if you did not send one. Applications and Pre-Approvals are counted from the pipeline for this week. Tap + to log an activity; you can add a referral partner and a note. Prior weeks stay saved.</p>' +
      wtTable(d) +
      wtSuggestions(d);
  }
  return '<div class="wt-wrap" id="weeklyView">' + wtToolbar() + body + '</div>';
};

function weeklyPaint() {
  if (S.tab !== 'weekly') return;
  var el = document.getElementById('view');
  if (el) el.innerHTML = viewWeeklyTracker();
}

function weeklyLoad(week) {
  var nextWeek = wtWeekStart(week || WEEKLY.week || wtToday());
  if (WEEKLY.week && WEEKLY.week !== nextWeek) WEEKLY.justDenied = {};
  WEEKLY.week = nextWeek;
  WEEKLY.loading = true;
  WEEKLY.err = '';
  weeklyPaint();
  return api('/api/weekly-tracker?week=' + encodeURIComponent(WEEKLY.week)).then(function (d) {
    WEEKLY.data = d;
    WEEKLY.week = d.week_start || WEEKLY.week;
    WEEKLY.loading = false;
    weeklyPaint();
    return d;
  }).catch(function (e) {
    WEEKLY.loading = false;
    WEEKLY.err = e.message || 'Failed To Load Weekly Tracker';
    weeklyPaint();
  });
}

function weeklyLoadHistory() {
  WEEKLY.view = 'history';
  weeklyPaint();
  return api('/api/weekly-tracker/history?weeks=12').then(function (d) {
    WEEKLY.history = d;
    weeklyPaint();
  }).catch(function (e) {
    toast(e.message || 'History Failed');
  });
}

weeklyEnsure = function () {
  if (!WEEKLY.week) WEEKLY.week = wtWeekStart(wtToday());
  if (WEEKLY.view === 'scorecard') {
    if (!WEEKLY.scorecard) weeklyLoadScorecard(); else weeklyPaint();
    return;
  }
  if (WEEKLY.view === 'history') {
    if (!WEEKLY.history) weeklyLoadHistory();
    else weeklyPaint();
    return;
  }
  if (!WEEKLY.data || WEEKLY.data.week_start !== WEEKLY.week) weeklyLoad(WEEKLY.week);
  else weeklyPaint();
};

function wtDateForDayKey(dayKey) {
  var dates = (WEEKLY.data && WEEKLY.data.dates) || [];
  var idx = WT_DAY_ORDER.indexOf(dayKey);
  if (dayKey === 'weekend') {
    var today = wtToday();
    if (dates[5] && today === dates[6]) return dates[6];
    if (dates[5] && today === dates[5]) return dates[5];
    return dates[5] || WEEKLY.week;
  }
  return dates[idx] || WEEKLY.week;
}

function wtEntriesFor(cat, dayKey, phoneType, askedOnly) {
  var dates = (WEEKLY.data && WEEKLY.data.dates) || [];
  var days;
  if (dayKey === 'weekend') days = [dates[5], dates[6]];
  else days = [wtDateForDayKey(dayKey)];
  return ((WEEKLY.data && WEEKLY.data.entries) || []).filter(function (e) {
    if (days.indexOf(e.day) < 0) return false;
    if (askedOnly) return e.category === 'phone_call' && Number(e.asked) === 1;
    if (e.category !== cat) return false;
    if (phoneType) return e.phone_type === phoneType;
    return true;
  });
}

function wtClosePop() {
  WEEKLY.pop = null;
  var el = document.getElementById('wtPop');
  if (el && el.parentNode) el.parentNode.removeChild(el);
}

function wtShowPop(html, anchor) {
  var r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: 24, bottom: 80, right: 24, top: 24 };
  wtClosePop();
  var pop = document.createElement('div');
  pop.id = 'wtPop';
  pop.className = 'wt-pop';
  pop.innerHTML = html;
  document.body.appendChild(pop);
  var top = r.bottom + 8;
  var left = Math.min(Math.max(8, r.left), window.innerWidth - pop.offsetWidth - 8);
  if (top + pop.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - pop.offsetHeight - 8);
  pop.style.top = top + 'px';
  pop.style.left = left + 'px';
  WEEKLY.pop = pop;
  return pop;
}

function wtPartnerBox(id, value) {
  return '<label class="fld"><span>Referral Partner <span class="sub">Optional</span></span>' +
    '<div class="wt-typeahead"><input type="text" id="' + id + '" maxlength="160" autocomplete="off" placeholder="Search Partners" value="' + esc(value || '') + '">' +
    '<ul id="' + id + 'List" hidden></ul></div>' +
    '<button type="button" class="linkish" data-act="weekly-new-partner" style="margin-top:4px">Add New Partner</button></label>';
}

function wtWirePartnerTypeahead(inputId) {
  var inp = document.getElementById(inputId);
  var list = document.getElementById(inputId + 'List');
  if (!inp || !list) return;
  var names = ((WEEKLY.data && WEEKLY.data.partners) || []);
  function render(q) {
    var s = String(q || '').trim().toLowerCase();
    var hits = names.filter(function (n) { return !s || String(n).toLowerCase().indexOf(s) >= 0; }).slice(0, 12);
    if (!hits.length) { list.hidden = true; list.innerHTML = ''; return; }
    list.hidden = false;
    list.innerHTML = hits.map(function (n) { return '<li data-name="' + esc(n) + '">' + esc(n) + '</li>'; }).join('');
    list.querySelectorAll('li').forEach(function (li) {
      li.onmousedown = function (ev) { ev.preventDefault(); inp.value = li.getAttribute('data-name') || ''; list.hidden = true; };
    });
  }
  inp.oninput = function () { render(inp.value); };
  inp.onfocus = function () { render(inp.value); };
  inp.onblur = function () { setTimeout(function () { list.hidden = true; }, 180); };
}

function wtOpenEditor(entryId, preset, anchor) {
  var e = preset || {};
  var isEmail = e.category === 'email';
  var isPhone = !isEmail && (e.category === 'phone_call' || !!e.phone_type || e.asked);
  var h = '<h3>' + esc(WT_CAT_LABEL[e.category] || 'Activity') + (e.day ? ' · ' + wtMdy(e.day) : '') + '</h3>';
  if (isPhone) {
    h += '<label class="fld"><span>Call Type</span><select id="wtPhoneType"><option value="">—</option>';
    WT_PHONE.forEach(function (p) { h += '<option value="' + p[0] + '"' + (e.phone_type === p[0] ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; });
    h += '</select></label>';
    h += '<label class="fld" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="wtAsked"' + (e.asked ? ' checked' : '') + '> Asked For Business Or 1 Referral</label>';
  }
  if (isEmail) {
    h += '<label class="fld"><span>Email Type</span><select id="wtPhoneType"><option value="">—</option>';
    WT_EMAIL.forEach(function (p) { h += '<option value="' + p[0] + '"' + (e.phone_type === p[0] ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; });
    h += '</select></label>';
  }
  h += wtPartnerBox('wtPartner', e.partner_name || '');
  h += '<label class="fld"><span>Note <span class="sub">Optional</span></span><textarea id="wtNote" maxlength="1000" placeholder="Who You Met, What You Covered…">' + esc(e.note || '') + '</textarea></label>';
  h += '<div class="acts"><button type="button" class="btn solid" id="wtPopSave">Save</button>' +
    (entryId ? '<button type="button" class="btn quiet" id="wtPopDel">Delete</button>' : '') +
    '<button type="button" class="btn quiet" id="wtPopClose">Close</button></div>';
  var pop = wtShowPop(h, anchor);
  wtWirePartnerTypeahead('wtPartner');
  var save = document.getElementById('wtPopSave');
  if (save) save.onclick = function () {
    var payload = {
      partner_name: (document.getElementById('wtPartner') && document.getElementById('wtPartner').value || '').trim(),
      note: (document.getElementById('wtNote') && document.getElementById('wtNote').value || '').trim()
    };
    if (isPhone || isEmail) {
      payload.phone_type = (document.getElementById('wtPhoneType') && document.getElementById('wtPhoneType').value) || '';
      if (isPhone) payload.asked = !!(document.getElementById('wtAsked') && document.getElementById('wtAsked').checked);
    }
    save.disabled = true;
    var req = entryId
      ? api('/api/weekly-tracker/entries/' + entryId, { method: 'PATCH', body: JSON.stringify(payload) })
      : api('/api/weekly-tracker/entries', { method: 'POST', body: JSON.stringify(Object.assign({ day: e.day, category: e.category, suggestion_key: e.suggestion_key || undefined }, payload)) });
    req.then(function () { wtClosePop(); toast('Saved'); return weeklyLoad(WEEKLY.week); })
      .catch(function (err) { save.disabled = false; toast(err.message || 'Save Failed'); });
  };
  var del = document.getElementById('wtPopDel');
  if (del) del.onclick = function () {
    if (!confirm('Delete This Activity?')) return;
    api('/api/weekly-tracker/entries/' + entryId, { method: 'DELETE' }).then(function () {
      wtClosePop(); toast('Deleted'); return weeklyLoad(WEEKLY.week);
    }).catch(function (err) { toast(err.message || 'Delete Failed'); });
  };
  var close = document.getElementById('wtPopClose');
  if (close) close.onclick = function () { wtClosePop(); };
}

function wtOpenList(cat, dayKey, phoneType, askedOnly, anchor) {
  var items = wtEntriesFor(cat, dayKey, phoneType, askedOnly);
  if (cat === 'application' || cat === 'preapproval') {
    var bucket = WEEKLY.data && WEEKLY.data.auto && WEEKLY.data.auto[cat === 'application' ? 'applications' : 'preapprovals'];
    var day = wtDateForDayKey(dayKey);
    var days = dayKey === 'weekend' ? ((WEEKLY.data && WEEKLY.data.dates || []).slice(5, 7)) : [day];
    var loans = ((bucket && bucket.items) || []).filter(function (L) { return days.indexOf(L.day) >= 0; });
    var html = '<h3>' + esc(WT_CAT_LABEL[cat]) + '</h3><p class="sub">Counted From The Pipeline. Not Edited Here.</p>';
    html += loans.length ? '<ul class="wt-entries">' + loans.map(function (L) {
      return '<li><div><b>' + esc(L.borrower_name || 'Loan ' + L.id) + '</b><span class="sub">' + esc(wtMdy(L.day) + (L.referral_name ? ' · ' + L.referral_name : '')) + '</span></div></li>';
    }).join('') + '</ul>' : '<p class="wt-empty">None This Day.</p>';
    html += '<div class="acts"><button type="button" class="btn quiet" id="wtPopClose">Close</button></div>';
    var pop = wtShowPop(html, anchor);
    var c = document.getElementById('wtPopClose'); if (c) c.onclick = function () { wtClosePop(); };
    return;
  }
  var html = '<h3>' + esc(WT_CAT_LABEL[cat] || 'Activities') + '</h3>';
  html += items.length ? '<ul class="wt-entries">' + items.map(function (e) {
    return '<li><div style="flex:1"><b>' + esc(wtMdy(e.day)) + '</b>' + (e.partner_name ? ' · ' + esc(e.partner_name) : '') +
      (e.phone_type ? '<span class="sub">' + esc((WT_PHONE.filter(function (p) { return p[0] === e.phone_type; })[0] || [0, e.phone_type])[1]) + (Number(e.asked) ? ' · Asked' : '') + '</span>' : '') +
      (e.source === 'postclose_todo' ? '<span class="wt-auto-tag">Auto-Added From Check-In</span>' : '') +
      (e.note ? '<span class="sub">' + esc(e.note) + '</span>' : '') + '</div>' +
      (e.source === 'postclose_todo' ? '<button type="button" class="btn quiet" data-wt-remove-auto="' + e.id + '">Remove</button>' : '<button type="button" class="btn quiet" data-wt-edit="' + e.id + '">Edit</button>') + '</li>';
  }).join('') + '</ul>' : '<p class="wt-empty">No Activities This Day.</p>';
  html += '<div class="acts"><button type="button" class="btn quiet" id="wtPopClose">Close</button></div>';
  var pop = wtShowPop(html, anchor);
  pop.querySelectorAll('[data-wt-remove-auto]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('Remove This Entry? The To-Do Stays Done And This Will Not Be Added Again.')) return;
      b.disabled = true;
      api('/api/weekly-tracker/entries/' + b.getAttribute('data-wt-remove-auto'), { method: 'DELETE' }).then(function () {
        wtClosePop(); toast('Removed'); return weeklyLoad(WEEKLY.week);
      }).catch(function (err) { b.disabled = false; toast(err.message || 'Could Not Remove'); });
    };
  });
  pop.querySelectorAll('[data-wt-edit]').forEach(function (b) {
    b.onclick = function () {
      var id = Number(b.getAttribute('data-wt-edit'));
      var row = items.filter(function (e) { return e.id === id; })[0];
      wtOpenEditor(id, row, b);
    };
  });
  var c = document.getElementById('wtPopClose'); if (c) c.onclick = function () { wtClosePop(); };
}

function wtPlus(cat, dayKey, phoneType, asked, anchor) {
  var day = wtDateForDayKey(dayKey);
  var payload = { day: day, category: asked ? 'phone_call' : cat };
  if (phoneType) payload.phone_type = phoneType;
  if (asked) payload.asked = 1;
  return api('/api/weekly-tracker/entries', { method: 'POST', body: JSON.stringify(payload) }).then(function (r) {
    toast('Logged');
    return weeklyLoad(WEEKLY.week).then(function () {
      var entry = r && r.entry;
      if (entry) wtOpenEditor(entry.id, entry, anchor);
    });
  }).catch(function (e) { toast(e.message || 'Could Not Add'); });
}

function wtMinus(cat, dayKey, phoneType, asked) {
  var items = wtEntriesFor(asked ? 'phone_call' : cat, dayKey, phoneType, !!asked).filter(function (e) { return e.source !== 'postclose_todo'; });
  if (!items.length) { toast(wtEntriesFor(asked ? 'phone_call' : cat, dayKey, phoneType, !!asked).length ? 'Check-In Emails Are Added Automatically. Open The List And Tap Remove To Take One Off.' : 'Nothing To Remove'); return; }
  var last = items[items.length - 1];
  return api('/api/weekly-tracker/entries/' + last.id, { method: 'DELETE' }).then(function () {
    toast('Removed');
    return weeklyLoad(WEEKLY.week);
  }).catch(function (e) { toast(e.message || 'Could Not Remove'); });
}

function wtSetTheme(dayKey, yes) {
  var day = wtDateForDayKey(dayKey);
  return api('/api/weekly-tracker/entries', { method: 'POST', body: JSON.stringify({ day: day, category: 'theme_day', theme_yes: yes }) }).then(function () {
    return weeklyLoad(WEEKLY.week);
  }).catch(function (e) { toast(e.message || 'Could Not Save'); });
}

function wtAccept(key, anchor) {
  var s = ((WEEKLY.data && WEEKLY.data.suggestions) || []).filter(function (x) { return x.key === key; })[0];
  if (!s) return;
  var payload = { day: s.day, category: s.category, suggestion_key: s.key, partner_name: s.partner_name || '', note: s.label || '' };
  return api('/api/weekly-tracker/entries', { method: 'POST', body: JSON.stringify(payload) }).then(function (r) {
    toast('Accepted');
    return weeklyLoad(WEEKLY.week).then(function () {
      if (r && r.entry) wtOpenEditor(r.entry.id, r.entry, anchor);
    });
  }).catch(function (e) { toast(e.message || 'Could Not Accept'); });
}


function wtDeny(key, category) {
  var s = ((WEEKLY.data && WEEKLY.data.suggestions) || []).filter(function (x) { return x.key === key; })[0];
  if (!s) return;
  WEEKLY.justDenied = WEEKLY.justDenied || {};
  return api('/api/weekly-tracker/suggestions/deny', { method: 'POST', body: JSON.stringify({ key: key, category: category || s.category }) }).then(function () {
    WEEKLY.justDenied[key] = s;
    toast('Denied');
    weeklyPaint();
  }).catch(function (e) { toast(e.message || 'Could Not Deny'); });
}

function wtUndeny(key, category) {
  var s = (WEEKLY.justDenied && WEEKLY.justDenied[key]) || ((WEEKLY.data && WEEKLY.data.suggestions) || []).filter(function (x) { return x.key === key; })[0];
  var cat = category || (s && s.category);
  if (!key || !cat) return;
  return api('/api/weekly-tracker/suggestions/deny', { method: 'DELETE', body: JSON.stringify({ key: key, category: cat }) }).then(function () {
    if (WEEKLY.justDenied) delete WEEKLY.justDenied[key];
    toast('Suggestion Restored');
    weeklyPaint();
  }).catch(function (e) { toast(e.message || 'Could Not Undo'); });
}

function wtSaveGoals() {
  var goals = [];
  document.querySelectorAll('[data-wt-goal]').forEach(function (inp) {
    var metric = inp.getAttribute('data-wt-goal');
    var which = inp.getAttribute('data-wt-which');
    var g = goals.filter(function (x) { return x.metric === metric; })[0];
    if (!g) { g = { metric: metric }; goals.push(g); }
    var n = inp.value === '' ? null : Number(inp.value);
    if (which === 'max') g.goal_max = n;
    else g.goal_min = n;
  });
  return api('/api/weekly-tracker/goals', { method: 'PUT', body: JSON.stringify({ goals: goals }) }).then(function () {
    toast('Goals Saved');
    WEEKLY.settings = false;
    return weeklyLoad(WEEKLY.week);
  }).catch(function (e) { toast(e.message || 'Save Failed'); });
}

function wtNewPartnerFromPop() {
  var existing = document.getElementById('wtNewPartnerBox');
  if (existing) { existing.hidden = false; var n = document.getElementById('wtNewName'); if (n) n.focus(); return; }
  var box = document.createElement('div');
  box.id = 'wtNewPartnerBox';
  box.innerHTML = '<label class="fld"><span>New Partner Name</span><input id="wtNewName" type="text" maxlength="160" placeholder="First Last"></label>' +
    '<label class="fld"><span>Email <span class="sub">Optional</span></span><input id="wtNewEmail" type="email" maxlength="200"></label>' +
    '<div class="acts"><button type="button" class="btn solid" id="wtNewSave">Save Partner</button></div>' +
    '<p class="sub" id="wtNewStatus"></p>';
  var host = document.getElementById('wtPop');
  if (!host) return;
  host.appendChild(box);
  var btn = document.getElementById('wtNewSave');
  btn.onclick = function () {
    var name = (document.getElementById('wtNewName').value || '').trim();
    var st = document.getElementById('wtNewStatus');
    if (!name) { if (st) st.textContent = 'Name Is Required'; return; }
    btn.disabled = true;
    if (st) st.textContent = 'Saving…';
    api('/api/partners', { method: 'POST', body: JSON.stringify({ name: name, email: (document.getElementById('wtNewEmail').value || '').trim() }) }).then(function (r) {
      var saved = (r && r.contact && r.contact.name) || name;
      toast('Partner Added');
      if (WEEKLY.data) {
        WEEKLY.data.partners = (WEEKLY.data.partners || []).concat([saved]);
      }
      var inp = document.getElementById('wtPartner');
      if (inp) inp.value = saved;
      box.hidden = true;
    }).catch(function (e) {
      btn.disabled = false;
      if (st) st.textContent = e.message || 'Save Failed';
    });
  };
}

weeklyHandleAct = function (act, el, ev) {
  if (!act || String(act).indexOf('weekly-') !== 0) return false;
  var day = el && el.getAttribute('data-day');
  var cat = el && el.getAttribute('data-cat');
  var phone = el && el.getAttribute('data-phone');
  if (act === 'weekly-prev') { WEEKLY.week = wtAddDays(WEEKLY.week || wtWeekStart(wtToday()), -7); weeklyLoad(WEEKLY.week); return true; }
  if (act === 'weekly-next') { WEEKLY.week = wtAddDays(WEEKLY.week || wtWeekStart(wtToday()), 7); weeklyLoad(WEEKLY.week); return true; }
  if (act === 'weekly-this') { WEEKLY.view = 'week'; WEEKLY.week = wtWeekStart(wtToday()); weeklyLoad(WEEKLY.week); return true; }
  if (act === 'weekly-history') {
    if (WEEKLY.view === 'history' || WEEKLY.view === 'scorecard') { WEEKLY.view = 'week'; weeklyEnsure(); }
    else weeklyLoadHistory();
    return true;
  }
  if (act === 'weekly-scorecard') {
    if (WEEKLY.view === 'scorecard') { WEEKLY.view = 'week'; weeklyEnsure(); }
    else { WEEKLY.scorecard = null; weeklyLoadScorecard(); }
    return true;
  }
  if (act === 'weekly-open-week') {
    WEEKLY.view = 'week';
    WEEKLY.week = el.getAttribute('data-week') || WEEKLY.week;
    weeklyLoad(WEEKLY.week);
    return true;
  }
  if (act === 'weekly-settings') { WEEKLY.settings = !WEEKLY.settings; weeklyPaint(); return true; }
  if (act === 'weekly-goals-save') { wtSaveGoals(); return true; }
  if (act === 'weekly-plus') { wtPlus(cat, day, phone, el.getAttribute('data-asked') === '1', el); return true; }
  if (act === 'weekly-minus') { wtMinus(cat, day, phone, el.getAttribute('data-asked') === '1'); return true; }
  if (act === 'weekly-list' || act === 'weekly-auto') { wtOpenList(cat, day, phone, el.getAttribute('data-asked') === '1', el); return true; }
  if (act === 'weekly-theme') { wtSetTheme(day, el.getAttribute('data-yes') === '1'); return true; }
  if (act === 'weekly-accept') { wtAccept(el.getAttribute('data-key'), el); return true; }
  if (act === 'weekly-deny') { wtDeny(el.getAttribute('data-key'), el.getAttribute('data-cat')); return true; }
  if (act === 'weekly-undeny') { wtUndeny(el.getAttribute('data-key'), el.getAttribute('data-cat')); return true; }
  if (act === 'weekly-new-partner') { wtNewPartnerFromPop(); return true; }
  return false;
};

document.addEventListener('click', function (ev) {
  if (WEEKLY.pop && ev.target && !WEEKLY.pop.contains(ev.target) && !ev.target.closest('[data-act^="weekly-"]')) {
    /* keep pop open only when clicking inside */
  }
});
})();
