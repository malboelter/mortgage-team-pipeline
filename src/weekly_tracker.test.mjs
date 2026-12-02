import {
  weekStartMonday, addDays, weekDates, dayKey, looksBreakBread,
  suggestionFromEvent, tallyEntries, classifyPipelineLoan, mergeGoals,
  formatMDY, ymd, dateCT, looksSuggestionClosing, calendarMailboxOk,
  parseSuggestionKey, denialKey, isSuggestionDenied,
} from './weekly_tracker.js';

let failed = 0;
function ok(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else { failed++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

ok('week mon from wednesday', weekStartMonday('2026-11-18') === '2026-11-16');
ok('week mon from monday', weekStartMonday('2026-11-16') === '2026-11-16');
ok('week mon from sunday', weekStartMonday('2026-11-22') === '2026-11-16');
ok('week dates 7', weekDates('2026-11-18').join() === '2026-11-16,2026-11-17,2026-11-18,2026-11-19,2026-11-20,2026-11-21,2026-11-22');
ok('dayKey fri', dayKey('2026-11-20', '2026-11-16') === 'fri');
ok('dayKey sat weekend', dayKey('2026-11-21', '2026-11-16') === 'weekend');
ok('dayKey sun weekend', dayKey('2026-11-22', '2026-11-16') === 'weekend');
ok('addDays', addDays('2026-11-16', 7) === '2026-11-23');
ok('fmt', formatMDY('2026-11-16') === '11-16-2026');

ok('lunch is break bread', looksBreakBread('Coffee with Alex Rivera', ''));
ok('dinner is break bread', looksBreakBread('Dinner — Priya Specimen', 'Local Bistro'));
ok('meeting not meal', !looksBreakBread('Status call with Priya Specimen', ''));

const meal = suggestionFromEvent({
  id: 10, subject: 'Lunch with Chris Lang', start_at: '2026-11-17T18:00:00Z', is_all_day: 0,
  match_type: 'partner', match_name: 'Chris Lang', mailbox: 'officer',
}, new Map());
ok('meal event is break bread', meal && meal.category === 'break_bread' && meal.partner_name === 'Chris Lang' && meal.day === '2026-11-17', JSON.stringify(meal));

const meet = suggestionFromEvent({
  id: 11, subject: 'Meet Rowan Blake', start_at: '2026-11-16T00:00:00Z', is_all_day: 1,
  match_type: 'partner', match_name: 'Rowan Blake', mailbox: 'officer',
}, new Map());
ok('matched partner is face to face', meet && meet.category === 'face_to_face' && meet.partner_name === 'Rowan Blake' && meet.day === '2026-11-16', JSON.stringify(meet));

const loanRef = new Map([['401', 'Megan Solberg']]);
const loanEv = suggestionFromEvent({
  id: 12, subject: 'File review with Alex Rivera', start_at: '2026-11-18T16:00:00Z', is_all_day: 0,
  match_type: 'loan', match_id: '401', match_name: 'Alex Rivera', mailbox: 'officer',
}, loanRef);
ok('loan match prefills referral', loanEv && loanEv.category === 'face_to_face' && loanEv.partner_name === 'Megan Solberg', JSON.stringify(loanEv));

ok('unmatched skip', !suggestionFromEvent({ id: 13, subject: 'Internal planning', start_at: '2026-11-16T15:00:00Z', match_type: null, mailbox: 'officer' }, new Map()));

ok('assistant mailbox skipped', !suggestionFromEvent({
  id: 20, subject: 'Lunch with Chris Lang', start_at: '2026-11-17T18:00:00Z', is_all_day: 0,
  match_type: 'partner', match_name: 'Chris Lang', mailbox: 'assistant',
}, new Map()));
ok('missing mailbox skipped', !suggestionFromEvent({
  id: 21, subject: 'Lunch with Chris Lang', start_at: '2026-11-17T18:00:00Z', match_type: 'partner', match_name: 'Chris Lang',
}, new Map()));
ok('closing title skipped', !suggestionFromEvent({
  id: 22, subject: 'Rivera Closing', start_at: '2026-11-18T16:00:00Z', match_type: 'loan', match_id: '401', mailbox: 'officer',
}, loanRef));
ok('signing title skipped', !suggestionFromEvent({
  id: 23, subject: 'Signing', start_at: '2026-11-18T16:00:00Z', match_type: 'loan', match_id: '401', mailbox: 'officer',
}, loanRef));
ok('ctc title skipped', !suggestionFromEvent({
  id: 24, subject: 'CTC meeting — Rivera', start_at: '2026-11-18T16:00:00Z', match_type: 'loan', match_id: '401', mailbox: 'officer',
}, loanRef));
ok('funding title skipped', !suggestionFromEvent({
  id: 25, subject: 'Funding call', start_at: '2026-11-18T16:00:00Z', match_type: 'partner', match_name: 'Chris Lang', mailbox: 'officer',
}, new Map()));
ok('closing lunch still skipped', !suggestionFromEvent({
  id: 26, subject: 'Closing lunch with Chris Lang', start_at: '2026-11-17T18:00:00Z', match_type: 'partner', match_name: 'Chris Lang', mailbox: 'officer',
}, new Map()));
ok('tied closing event skipped', !suggestionFromEvent({
  id: 27, subject: 'Meet Rowan Blake', start_at: '2026-11-16T00:00:00Z', is_all_day: 1,
  match_type: 'partner', match_name: 'Rowan Blake', mailbox: 'officer',
}, new Map(), new Set([27])));
ok('looks closing funding', looksSuggestionClosing('Lender funding') && looksSuggestionClosing('CTC') && !looksSuggestionClosing('Coffee with Alex'));
ok('mailbox ok officer only', calendarMailboxOk('Officer') && !calendarMailboxOk('assistant') && !calendarMailboxOk(''));

const mon = '2026-11-16';
const tallied = tallyEntries([
  { day: '2026-11-16', category: 'face_to_face' },
  { day: '2026-11-21', category: 'face_to_face' },
  { day: '2026-11-16', category: 'phone_call', phone_type: 'leads', asked: 1 },
  { day: '2026-11-17', category: 'phone_call', phone_type: 'vips', asked: 0 },
  { day: '2026-11-18', category: 'theme_day', theme_yes: 1 },
], mon);
ok('f2f mon+weekend', tallied.counts.face_to_face.mon === 1 && tallied.counts.face_to_face.weekend === 1 && tallied.counts.face_to_face.total === 2);
ok('phone 2 asked 1', tallied.counts.phone_call.total === 2 && tallied.counts.asked_business.total === 1 && tallied.counts.phone_types.leads.mon === 1);
ok('theme wed yes', tallied.counts.theme_day.wed === true && tallied.counts.theme_day.mon == null);

ok('app classification', classifyPipelineLoan({ id: 1, created_at: '2026-11-17T12:00:00Z', stage: 'APPLICATION_INTAKE', arive_loan_id: '123' }).kind === 'application');
ok('preapproval classification', classifyPipelineLoan({ id: 2, created_at: '2026-11-17T12:00:00Z', stage: 'PREAPPROVED', arive_loan_id: '124' }).kind === 'preapproval');
ok('stub skipped', classifyPipelineLoan({ id: 3, created_at: '2026-11-17T12:00:00Z', stage: 'LOAN_FUNDED', arive_loan_id: 'voucher:1' }) == null);

const g = mergeGoals([{ metric: 'phone_calls', goal_min: 80, goal_max: null }]);
ok('default f2f 10', g.face_to_face.goal_min === 10);
ok('override phone 80', g.phone_calls.goal_min === 80);
ok('warm range default', g.warm_leads.goal_min === 5 && g.warm_leads.goal_max === 10);

const pk = parseSuggestionKey('cal:9001');
ok('parse cal key', pk && pk.source === 'calendar' && pk.source_id === '9001' && pk.suggestion_key === 'cal:9001', JSON.stringify(pk));
ok('parse todo key', parseSuggestionKey('todo:77').source === 'todo' && parseSuggestionKey('todo:77').source_id === '77');
ok('parse bad key', !parseSuggestionKey('nope') && !parseSuggestionKey('') && !parseSuggestionKey('cal:'));
const denied = new Set([denialKey('9001', 'break_bread')]);
ok('denied cal match', isSuggestionDenied(denied, 'cal:9001', 'break_bread'));
ok('denied other category still offered', !isSuggestionDenied(denied, 'cal:9001', 'face_to_face'));
ok('denied other event still offered', !isSuggestionDenied(denied, 'cal:9002', 'break_bread'));
ok('denied todo', isSuggestionDenied(new Set([denialKey('77', 'thank_you_card')]), 'todo:77', 'thank_you_card'));

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');
