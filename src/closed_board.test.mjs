import {
  isVoucherStub,
  sameClosing,
  sameActualLoan,
  householdNamesMatch,
  normalizeAriveLoanId,
  dedupeClosedBoardLoans,
  paginateClosedBoard,
} from './closed_board.js';

let failed = 0;
function ok(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else { failed++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

ok('stub by arive id', isVoucherStub({ arive_loan_id: 'voucher:123', id: 9 }));
ok('real arive', !isVoucherStub({ arive_loan_id: 'ABC-1', id: 1 }));
ok('same date', sameClosing({ est_closing_date: '2026-10-06', base_loan_amount: 1 }, { est_closing_date: '2026-10-06', base_loan_amount: 2 }));
ok('same amount arive missing date', sameClosing({ base_loan_amount: 182271 }, { est_closing_date: '2026-08-25', base_loan_amount: 182271 }));
ok('prior closing different amount+date kept', !sameClosing(
  { borrower_name: 'A Wexford', base_loan_amount: 1053348 },
  { borrower_name: 'A Wexford', est_closing_date: '2024-05-20', base_loan_amount: 190190 }
));
ok('normalize digits and prefix', normalizeAriveLoanId('ARIVE-90000002') === '90000002' && normalizeAriveLoanId(' 90000002 ') === '90000002');
ok('normalize leaves voucher prefix', normalizeAriveLoanId('voucher:4573') === 'voucher:4573');
ok('household testerton', householdNamesMatch('Rufus Testerton', 'Rufus & Mary Jo Testerton'));
ok('household not other last', !householdNamesMatch('Rufus Testerton', 'Rufus Dummerson'));

ok('45-day window is same loan', sameActualLoan(
  { borrower_name: 'Pat Mockford', est_closing_date: '2026-09-01', base_loan_amount: 100 },
  { borrower_name: 'Pat Mockford', est_closing_date: '2026-10-10', base_loan_amount: 110 }
));
ok('46+ days is a later file', !sameActualLoan(
  { borrower_name: 'Pat Mockford', est_closing_date: '2025-01-01', base_loan_amount: 100 },
  { borrower_name: 'Pat Mockford', est_closing_date: '2024-01-01', base_loan_amount: 200 }
));
ok('different address kept even within 45 days', !sameActualLoan(
  { borrower_name: 'Pat Mockford', est_closing_date: '2026-09-15', property_address: '10 Oak St', property_city: 'Wayzata' },
  { borrower_name: 'Pat Mockford', est_closing_date: '2026-09-20', property_address: '90 Pine Ave', property_city: 'Wayzata' }
));
ok('same address collapses', sameActualLoan(
  { borrower_name: 'Chris Ipsum', property_address: '9034 Testmill Lane', est_closing_date: '2026-10-30' },
  { borrower_name: 'Christopher Ipsum', property_address: '9034 Testmill Ln', est_closing_date: '2026-10-30' }
));
ok('refi after purchase kept', !sameActualLoan(
  { borrower_name: 'Sam Wexford', est_closing_date: '2025-09-15', loan_purpose: 'Purchase', base_loan_amount: 100 },
  { borrower_name: 'Sam Wexford', est_closing_date: '2026-10-01', loan_purpose: 'Refinance', base_loan_amount: 90 }
));
ok('purpose label mismatch same close still same loan', sameActualLoan(
  { borrower_name: 'Bradley Mockford', est_closing_date: '2026-09-15', loan_purpose: 'Refinance', base_loan_amount: 1000000 },
  { borrower_name: 'Bradley Mockford', est_closing_date: '2026-09-15', loan_purpose: 'Purchase', base_loan_amount: 1000000 }
));
ok('same arive id different format', sameActualLoan(
  { borrower_name: 'Dina Samplewood', arive_loan_id: '90000002', est_closing_date: '2026-10-12' },
  { borrower_name: 'Dina Samplewood', arive_loan_id: 'ARIVE-90000002', est_closing_date: '2026-10-12' }
));

const loans = [
  { id: 32, borrower_name: 'Pat Mockford', arive_loan_id: 'A-32', est_closing_date: '2026-09-15', base_loan_amount: 1000000 },
  { id: 416, borrower_name: 'Pat Mockford', arive_loan_id: 'voucher:4625', est_closing_date: '2026-09-15', base_loan_amount: 1000000 },
  { id: 58, borrower_name: 'Sam Wexford', arive_loan_id: 'A-58', base_loan_amount: 1053348 },
  { id: 328, borrower_name: 'Sam Wexford', arive_loan_id: 'voucher:1623', est_closing_date: '2023-09-27', base_loan_amount: 174352 },
  { id: 294, borrower_name: 'Sam Wexford', arive_loan_id: 'voucher:983', est_closing_date: '2024-05-20', base_loan_amount: 190190 },
  { id: 6, borrower_name: 'Demoson Fixtureton', arive_loan_id: 'A-6', est_closing_date: '2026-10-06', base_loan_amount: 1200000 },
  { id: 147, borrower_name: 'Demoson Fixtureton', arive_loan_id: 'voucher:4337', est_closing_date: '2026-10-06', base_loan_amount: 1200000 },
  { id: 387, borrower_name: 'Demoson Fixtureton', arive_loan_id: 'voucher:4459', est_closing_date: '2026-10-06', base_loan_amount: 1200000 },
  { id: 900, borrower_name: 'Only Stub A', arive_loan_id: 'voucher:1', est_closing_date: '2025-01-01', base_loan_amount: 100 },
  { id: 901, borrower_name: 'Only Stub A', arive_loan_id: 'voucher:2', est_closing_date: '2024-01-01', base_loan_amount: 200 },
];
const d = dedupeClosedBoardLoans(loans, []);
ok('hides same-close stubs only', d.hidden_count === 3, 'hidden=' + d.hidden_count);
ok('keeps prior wexford stubs', d.stub_count === 4, 'stubs=' + d.stub_count);
ok('keeps stub-only repeats of later files', d.loans.filter((L) => L.id === 900 || L.id === 901).length === 2);
ok('arive all present', d.arive_count === 3);
ok('total 10-3=7', d.total === 7, 'total=' + d.total);
ok('alias on fixtureton', Array.isArray(d.aliasIds[6]) && d.aliasIds[6].length === 2, JSON.stringify(d.aliasIds[6]));
ok('arive first in sort', !isVoucherStub(d.loans[0]) && !isVoucherStub(d.loans[1]) && !isVoucherStub(d.loans[2]));

const page = paginateClosedBoard(d, { offset: 0, limit: 5 });
ok('first page has all arive', page.loans.filter((L) => !isVoucherStub(L)).length === 3);
ok('has more', page.has_more === true && page.total === 7);
ok('shown 5', page.shown === 5);

const stubRepeats = dedupeClosedBoardLoans([
  { id: 910, borrower_name: 'Dina Samplewood', arive_loan_id: 'voucher:4510', est_closing_date: '2026-10-12', base_loan_amount: 166433, ingested_at: '2026-10-29' },
  { id: 911, borrower_name: 'Dina Samplewood', arive_loan_id: 'voucher:4573', est_closing_date: '2026-10-12', base_loan_amount: 166433, ingested_at: '2026-11-10' },
], []);
ok('collapses stub-only same loan', stubRepeats.total === 1 && stubRepeats.hidden_count === 1, 'total=' + stubRepeats.total);

const twoArive = dedupeClosedBoardLoans([
  { id: 16, borrower_name: 'Samantha Demoson', arive_loan_id: '90000001', est_closing_date: '2026-10-12', base_loan_amount: 134757, ingested_at: '2026-09-29' },
  { id: 88, borrower_name: 'Samantha Demoson', arive_loan_id: 'ARIVE-90000001', est_closing_date: '2026-10-12', base_loan_amount: 134757, ingested_at: '2026-11-10' },
], []);
ok('collapses duplicate Arive ids', twoArive.total === 1 && twoArive.arive_count === 1 && twoArive.loans[0].id === 16, 'total=' + twoArive.total);

const amountOnlyArive = dedupeClosedBoardLoans([
  { id: 8, borrower_name: 'Dina Monette Samplewood', arive_loan_id: '90000002', est_closing_date: '2026-10-12', base_loan_amount: 158514 },
  { id: 80, borrower_name: 'Dina Samplewood', arive_loan_id: '90000014', est_closing_date: '2026-10-12', base_loan_amount: 166433 },
], []);
ok('collapses two Arive rows of same close', amountOnlyArive.total === 1 && amountOnlyArive.hidden_count === 1, 'total=' + amountOnlyArive.total);

const household = dedupeClosedBoardLoans([
  { id: 20, borrower_name: 'Rufus Testerton', arive_loan_id: 'A-20', est_closing_date: '2026-10-08', base_loan_amount: 500000 },
  { id: 21, borrower_name: 'Rufus & Mary Jo Testerton', arive_loan_id: 'voucher:9', est_closing_date: '2026-10-08', base_loan_amount: 500000 },
], []);
ok('hides household-name stub', household.total === 1 && household.aliasIds[20] && household.aliasIds[20].includes(21), JSON.stringify(household.aliasIds));

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');
