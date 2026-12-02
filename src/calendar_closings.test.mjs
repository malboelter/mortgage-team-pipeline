import {
  looksClosing, eventClosingDate, matchClosingText, resolveClosing,
  mismatchHint, showMismatchHint, closeStatus, formatMDY, ariveClosingDate,
  voucherCountsAsClose, dateCT,
} from './calendar_closings.js';

let failed = 0;
function ok(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else { failed++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

ok('looks closing word', looksClosing('Closing - Examplar'));
ok('looks signing', looksClosing('Signing at title', 'Main St'));
ok('looks close', looksClosing('Examplar close'));
ok('not disclosure', !looksClosing('Send disclosure package'));
ok('not closet', !looksClosing('Walk-in closet notes'));
ok('empty', !looksClosing('', null));

ok('all-day no tz shift', eventClosingDate({ is_all_day: 1, start_at: '2026-11-16T00:00:00Z' }) === '2026-11-16');
ok('6pm CT is still 11-16', eventClosingDate({ is_all_day: 0, start_at: '2026-11-17T00:00:00Z' }) === '2026-11-16', eventClosingDate({ is_all_day: 0, start_at: '2026-11-17T00:00:00Z' }));
ok('noon CT same day', eventClosingDate({ start_at: '2026-11-16T18:00:00Z' }) === '2026-11-16');

const loans = [
  { id: 7, borrower_name: 'Alex Examplar', property_address: '100 Oak Street', est_closing_date: '2026-11-23', estimated_funding_date: '2026-11-23', est_closing_source: 'manual', stage: 'LOAN_FUNDED', board_tab: null },
  { id: 8, borrower_name: 'Rowan Dummerson', property_address: '200 Pine Ave', est_closing_date: '2026-12-01', estimated_funding_date: '2026-12-01', stage: 'IN_PROCESS', board_tab: 'in_process' },
  { id: 9, borrower_name: 'Taylor Dummerson', property_address: '300 Cedar Rd', est_closing_date: '2027-01-15', stage: 'IN_PROCESS', board_tab: 'in_process' },
  { id: 10, borrower_name: 'Quinn Stubbins', co_borrower_first_name: 'Sam', co_borrower_last_name: 'Demoson', property_address: '400 Maple Drive', stage: 'IN_PROCESS', board_tab: 'in_process' },
];

const b = matchClosingText('Closing - Examplar', loans, '2026-11-16');
ok('last name unique', b && b.id === '7' && b.via === 'last_name', JSON.stringify(b));

const sm = matchClosingText('Closing Dummerson', loans, '2026-12-01');
ok('ambiguous last name no match', !sm, JSON.stringify(sm));

const js = matchClosingText('Rowan Dummerson Closing', loans, '2026-12-01');
ok('first+last disambiguates', js && js.id === '8', JSON.stringify(js));

const addr = matchClosingText('Closing at 100 Oak', loans, '2026-11-16');
ok('address match', addr && addr.id === '7' && addr.via === 'address', JSON.stringify(addr));

const cob = matchClosingText('Signing Demoson', loans, '2026-11-20');
ok('co-borrower last name', cob && cob.id === '10', JSON.stringify(cob));

const dup = loans.concat([
  { id: 107, borrower_name: 'Alex Examplar', property_address: '500 Birch Ln', stage: 'APPLICATION_INTAKE', board_tab: null },
]);
const titled = matchClosingText('Alex Examplar | Closing Date | Team', dup, '2026-11-16');
ok('same-name first+last prefers near close', titled && titled.id === '7', JSON.stringify(titled));
const lastOnly = matchClosingText('Closing - Examplar', dup, '2026-11-16');
ok('same-name last-only prefers dated close', lastOnly && lastOnly.id === '7', JSON.stringify(lastOnly));

ok('fmt', formatMDY('2026-11-16') === '11-16-2026');
ok('hint text', mismatchHint('2026-11-16', '2026-11-23') === 'Calendar shows closing 11-16-2026 (Arive: 11-23-2026)');
ok('hint hidden when same', mismatchHint('2026-11-16', '2026-11-16') === '');
ok('hint within 30 of today', showMismatchHint('2026-11-16', '2026-11-23', '2026-11-16'));
ok('hint not when 6 months out', !showMismatchHint('2027-06-01', '2027-06-15', '2026-11-16'));

ok('arive uses funding', ariveClosingDate(loans[0]) === '2026-11-23');
ok('voucher projected no', !voucherCountsAsClose({ status: 'projected', closing_date: '2026-11-23' }));
ok('voucher closed yes', voucherCountsAsClose({ status: 'Closed' }));

const stale = resolveClosing({
  manualDate: '2026-11-23',
  manualSetAt: '',
  voucherDate: '',
  calendarDate: '2026-11-16',
  calendarAt: '2026-11-16T00:00:00Z',
  ariveDate: '2026-11-23',
});
ok('stale manual keeps official date + flag', stale.date === '2026-11-23' && stale.source === 'manual' && stale.manual_stale, JSON.stringify(stale));

const fresh = resolveClosing({
  manualDate: '2026-11-23',
  manualSetAt: '2026-11-17T12:00:00',
  calendarDate: '2026-11-16',
  calendarAt: '2026-11-16T00:00:00Z',
  ariveDate: '2026-11-23',
});
ok('newer manual wins', fresh.date === '2026-11-23' && fresh.source === 'manual' && !fresh.manual_stale, JSON.stringify(fresh));

const voucherWins = resolveClosing({
  manualDate: '',
  voucherDate: '2026-11-20',
  calendarDate: '2026-11-16',
  ariveDate: '2026-11-23',
});
ok('closed voucher over calendar', voucherWins.date === '2026-11-20' && voucherWins.source === 'voucher');

ok('today status', closeStatus('2026-11-16', '2026-11-16') === 'today');
ok('past status', closeStatus('2026-11-10', '2026-11-16') === 'past');
ok('upcoming', closeStatus('2026-11-23', '2026-11-16') === 'upcoming');

if (failed) {
  console.log(failed + ' failed');
  process.exit(1);
}
console.log('all passed');
