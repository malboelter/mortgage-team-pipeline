import assert from 'node:assert/strict';
import { buildOutcomes, buildScorecard, activityForWeek, trendOf, monthToDateEvents, buildPartnerView } from './weekly_scorecard.js';

const goals = { face_to_face: { goal_min: 10 }, break_bread: { goal_min: 4 }, phone_calls: { goal_min: 75 }, events: { goal_min: 2 }, videos: { goal_min: 3 }, thank_you_cards: { goal_min: 20 }, warm_leads: { goal_min: 5 } };
// activity: caps each row at 100%
const e = [];
for (let i = 0; i < 30; i++) e.push({ day: '2026-11-16', category: 'face_to_face' });
for (let i = 0; i < 4; i++) e.push({ day: '2026-11-17', category: 'break_bread' });
const a = activityForWeek({ weekMon: '2026-11-16', entries: e, goals, eventsMtd: 0 });
assert.equal(a.rows.find((r) => r.key === 'face_to_face').pct, 1);
assert.equal(a.score, Math.round((2 / 7) * 100));
assert.equal(monthToDateEvents(['2026-11-03', '2026-11-18', '2026-10-30'], '2026-11-16'), 2);
assert.equal(trendOf(10, 12), 'up'); assert.equal(trendOf(10, 5), 'down'); assert.equal(trendOf(10, 10.5), 'flat'); assert.equal(trendOf(0, 0), 'flat'); assert.equal(trendOf(null, 3), 'na');

const isPartner = (n) => !/friend|past client/i.test(n);
const events = [
  { loan_id: 1, kind: 'created', new_value: null, day: '2026-10-22', referral: 'Sam Agent' },
  { loan_id: 2, kind: 'created', new_value: null, day: '2026-11-03', referral: 'Past Client' },
  { loan_id: 2, kind: 'stage', new_value: 'PREAPPROVED', day: '2026-11-04', referral: '' },
  { loan_id: 1, kind: 'stage', new_value: 'LOAN_SETUP', day: '2026-11-04', referral: '' },
  { loan_id: 1, kind: 'stage', new_value: 'DISCLOSURE_SENT', day: '2026-11-10', referral: '' },
  { loan_id: 3, kind: 'created', new_value: null, day: '2026-11-17', referral: '' },
  { loan_id: 4, kind: 'stage', new_value: 'QUALIFICATION', day: '2026-10-29', referral: '' },
];
const vouchers = [
  { day: '2026-09-01', amount: 500000, referral: 'Sam Agent' },
  { day: '2026-11-03', amount: 300000, referral: 'Friend' },
  { day: '2026-11-18', amount: 150595, referral: 'Pat Realtor' },
];
const partnerFirst = new Map([['pat realtor', '2026-11-18'], ['sam agent', '2026-09-01']]);
const out = buildOutcomes({ today: '2026-11-18', events, vouchers, partnerFirst, isPartner });
assert.equal(out.current_week, '2026-11-16');
assert.equal(out.weeks['2026-11-02'].apps, 1);
assert.equal(out.weeks['2026-11-02'].preapps, 1);
assert.equal(out.weeks['2026-11-02'].processing, 1, 'first processing stage only (once per loan)');
assert.equal(out.weeks['2026-11-09'].processing, 0);
assert.equal(out.weeks['2026-11-16'].closings, 1);
assert.equal(out.weeks['2026-11-16'].partner_closings, 1);
assert.equal(out.weeks['2026-11-02'].partner_closings, 0);
assert.equal(out.weeks['2026-10-26'].apps, 0);
assert.equal(out.weeks['2026-10-19'].apps, null, 'week that begins before capture is not counted as zero');
assert.equal(out.weeks['2026-10-26'].preapps, null, 'stage capture starts 10-29 in this fixture');
assert.equal(out.weeks['2026-08-31'].apps, null);
assert.equal(out.weeks['2026-08-31'].closings, 1);
assert.equal(out.weeks['2026-11-16'].new_partners, 1);

const card = buildScorecard({ outcomes: out, goals, entries: e });
assert.equal(card.weeks.length, 13);
assert.equal(card.weeks.at(-1).is_current, true);
assert.equal(card.weeks.at(-1).activity.score, a.score);
assert.equal(card.weeks.at(-2).activity, null, 'pre-tracker weeks have no activity score');
const closings = card.compare.find((c) => c.key === 'closings');
assert.equal(closings.baseline_weeks, 12);
assert.equal(closings.this_week, 1);
assert.ok(closings.too_early);
assert.equal(card.baseline_window.from, '2026-08-24');
assert.equal(card.baseline_window.to, '2026-11-15');
const apps = card.compare.find((c) => c.key === 'apps');
assert.equal(apps.baseline_weeks, 3);

const pv = buildPartnerView({
  touches: new Map([['pat realtor', { name: 'Pat Realtor', count: 3, first: '2026-11-16', last: '2026-11-18', cats: { phone_call: 3 } }]]),
  partnerEvents: [{ norm: 'pat realtor', day: '2026-11-17' }],
  partnerVouchers: [{ norm: 'pat realtor', day: '2026-11-18', amount: 150595 }, { norm: 'pat realtor', day: '2026-10-01', amount: 100000 }],
  openByPartner: new Map([['pat realtor', 2]]), today: '2026-11-18',
});
assert.equal(pv[0].closings_since, 1); assert.equal(pv[0].closings_90d_before, 1); assert.equal(pv[0].applications_since, 1); assert.equal(pv[0].open_loans_now, 2);
console.log('weekly_scorecard tests ok');
