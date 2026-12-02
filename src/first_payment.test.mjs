import {
  defaultFirstPaymentDate, addDays, postCloseNamesMatch, pickCanonicalPostCloseRows,
  planPostCloseTodoDedup, postCloseGroupKind, planStubTeamMatch,
} from './first_payment.js';
import { isTeamLoanOfficer } from './access.js';

let failed = 0;
function ok(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else { failed++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

ok('oct close -> dec 1 fp', defaultFirstPaymentDate('2026-10-06') === '2026-12-01');
ok('nov close -> jan 1 fp', defaultFirstPaymentDate('2026-11-23') === '2027-01-01');
ok('fp email due is 7 days before', addDays('2026-12-01', -7) === '2026-11-24');
ok('examplar day after', addDays('2026-11-23', 1) === '2026-11-24');

ok('rufus household', postCloseNamesMatch('Rufus Testerton', 'Rufus & Mary Jo Testerton'));
ok('quuxley household', postCloseNamesMatch('Christopher Quuxley', 'Christopher & Bianca Quuxley'));
ok('ipsum is not quuxley', !postCloseNamesMatch('Christopher Ipsum', 'Christopher Quuxley'));
ok('stubworth prior loan not mixed', postCloseNamesMatch('Aaron Stubworth', 'Aaron Stubworth'));

const arive = { id: 6, borrower_name: 'Joe Fixtureton', arive_loan_id: '90000011', est_closing_date: '2026-10-06', board_tab: 'closed', base_loan_amount: 300000 };
const stub1 = { id: 147, borrower_name: 'Joe Fixtureton', arive_loan_id: 'voucher:4337', est_closing_date: '2026-10-06', board_tab: 'closed', base_loan_amount: 300000 };
const stub2 = { id: 387, borrower_name: 'Joe Fixtureton', arive_loan_id: 'voucher:4459', est_closing_date: '2026-10-06', board_tab: 'closed', base_loan_amount: 300000 };
const other = { id: 9, borrower_name: 'Robert Mockack', arive_loan_id: '90000012', est_closing_date: '2026-10-30', board_tab: 'closed' };
const onlyStubA = { id: 399, borrower_name: 'Dina Samplewood', arive_loan_id: 'voucher:4510', est_closing_date: '2026-10-12', board_tab: 'closed' };
const onlyStubB = { id: 423, borrower_name: 'Dina Samplewood', arive_loan_id: 'voucher:4573', est_closing_date: '2026-10-12', board_tab: 'closed' };
const prior = { id: 280, borrower_name: 'Aaron Stubworth', arive_loan_id: 'voucher:1034', est_closing_date: '2024-07-19', board_tab: 'closed' };
const later = { id: 190, borrower_name: 'Aaron Stubworth', arive_loan_id: 'voucher:1969', est_closing_date: '2025-11-05', board_tab: 'closed' };

const canon = pickCanonicalPostCloseRows([arive, stub1, stub2, other, onlyStubA, onlyStubB, prior, later]);
const cids = canon.map((r) => r.id).sort((a, b) => a - b);
ok('drops alias stubs, keeps arive', cids.includes(6) && !cids.includes(147) && !cids.includes(387));
ok('keeps other genuine loan', cids.includes(9));
ok('one stub when no arive', (cids.includes(399) ? 1 : 0) + (cids.includes(423) ? 1 : 0) === 1);
ok('keeps prior and later stubworth closings', cids.includes(280) && cids.includes(190));

const loans = [arive, stub1, stub2];
const todos = [
  { id: 524, kind: 'first_payment', auto_key: 'first_payment:6', loan_id: 6, done: 0, created_by: 'auto:first-payment' },
  { id: 106, kind: 'first_payment', auto_key: 'first_payment:147', loan_id: 147, done: 0, created_by: 'auto:first-payment' },
  { id: 406, kind: 'first_payment', auto_key: 'first_payment:387', loan_id: 387, done: 0, created_by: 'auto:first-payment' },
];
const plan = planPostCloseTodoDedup(todos, loans);
ok('keep arive first payment', plan.keep.includes(524) && plan.keep.length === 1);
ok('dismiss two stub first payments', plan.dismiss.length === 2 && plan.dismiss.every((d) => d.kept_id === 524));

const sampleLoans = [
  { id: 378, borrower_name: 'Dina Samplewood', arive_loan_id: 'voucher:4338', est_closing_date: '2026-10-12', board_tab: 'dead' },
  { id: 399, borrower_name: 'Dina Samplewood', arive_loan_id: 'voucher:4510', est_closing_date: '2026-10-12', board_tab: 'closed' },
  { id: 423, borrower_name: 'Dina Samplewood', arive_loan_id: 'voucher:4573', est_closing_date: '2026-10-12', board_tab: 'closed' },
];
const sampleTodos = [
  { id: 103, kind: 'first_payment', auto_key: 'first_payment:378', loan_id: 378, done: 1, created_by: 'auto:first-payment' },
  { id: 425, kind: 'first_payment', auto_key: 'first_payment:399', loan_id: 399, done: 0, created_by: 'auto:first-payment' },
  { id: 483, kind: 'first_payment', auto_key: 'first_payment:423', loan_id: 423, done: 0, created_by: 'auto:first-payment' },
];
const samplewood = planPostCloseTodoDedup(sampleTodos, sampleLoans);
ok('keep done samplewood todo', samplewood.keep.includes(103) && !samplewood.dismiss.some((d) => d.id === 103));
ok('dismiss open samplewood copies', samplewood.dismiss.map((d) => d.id).sort().join() === '425,483');

const manual = planPostCloseTodoDedup([
  { id: 1, kind: 'first_payment', auto_key: 'first_payment:6', loan_id: 6, done: 0, created_by: 'auto:first-payment' },
  { id: 2, kind: 'first_payment', auto_key: 'first_payment:147', loan_id: 147, done: 0, created_by: 'loa@example.com' },
], loans);
ok('never dismiss manual todo', !manual.dismiss.some((d) => d.id === 2));

ok('anniv year grouping', postCloseGroupKind('anniversary', 'anniversary:6:y1') === 'anniversary:y1');

ok('lo officer name', isTeamLoanOfficer('Alex Morgan') && isTeamLoanOfficer('lo@example.com'));
ok('assistant is not the lo', !isTeamLoanOfficer('Sam Rivera') && !isTeamLoanOfficer('loa@example.com'));

const vmap = new Map([
  [4573, { id: 4573, loan_officer: 'Sam Rivera', borrower: 'Dina Samplewood', closing_date: '2026-10-12' }],
  [4664, { id: 4664, loan_officer: 'Alex Morgan', borrower: 'Joe Fixtureton', closing_date: '2026-10-06' }],
]);
const assistantClosed = [
  { borrower_name: 'Dina Samplewood', closing_date: '2026-10-12', base_loan_amount: 166433, loan_purpose: 'Purchase' },
  { borrower_name: 'Samantha Demoson', closing_date: '2026-10-13', base_loan_amount: 134757, loan_purpose: 'Purchase' },
];
const teamPlan = planStubTeamMatch([
  { id: 423, arive_loan_id: 'voucher:4573', borrower_name: 'Dina Samplewood', est_closing_date: '2026-10-12', base_loan_amount: 166433, team_match: 1 },
  { id: 399, arive_loan_id: 'voucher:4510', borrower_name: 'Dina Samplewood', est_closing_date: '2026-10-12', base_loan_amount: 166433, team_match: 1 },
  { id: 147, arive_loan_id: 'voucher:4664', borrower_name: 'Joe Fixtureton', est_closing_date: '2026-10-06', base_loan_amount: 1200000, team_match: 1 },
  { id: 398, arive_loan_id: 'voucher:4495', borrower_name: 'Samantha Demoson', est_closing_date: '2026-10-13', base_loan_amount: 134757, team_match: 1 },
  { id: 13, arive_loan_id: 'voucher:9999', borrower_name: 'Laurie Examplon', est_closing_date: '2026-10-08', base_loan_amount: 400000, team_match: 1 },
], vmap, assistantClosed);
const hid = teamPlan.hidden.map((s) => s.id).sort().join();
ok('hide live assistant-LO and orphan samplewood/demoson stubs', hid === '398,399,423', 'hid=' + hid);
ok('keep team-LO live and unmatched orphan examplon', teamPlan.kept.map((s) => s.id).sort().join() === '13,147');
ok('skip team_match=0 from canonical', pickCanonicalPostCloseRows([
  { id: 8, borrower_name: 'Dina Monette Samplewood', arive_loan_id: '90000013', est_closing_date: '2026-10-12', team_match: 0 },
  { id: 6, borrower_name: 'Joe Fixtureton', arive_loan_id: '90000011', est_closing_date: '2026-10-06', team_match: 1 },
]).map((r) => r.id).join() === '6');

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');
