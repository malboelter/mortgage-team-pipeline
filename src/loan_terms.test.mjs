import { looksLikeConstructionText, isConstructionLoan, effectiveTerms } from './loan_terms.js';

let failed = 0;
function ok(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else { failed++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

ok('construction word', looksLikeConstructionText('5/1 ARM Construction Loan'));
ok('construction-to-perm', looksLikeConstructionText('Construction-to-Perm'));
ok('one-time close', looksLikeConstructionText('One-Time Close'));
ok('lot loan', looksLikeConstructionText(null, 'Lot Loan'));
ok('lot/build', looksLikeConstructionText('lot/build'));
ok('purchase not construction', !looksLikeConstructionText('Purchase', 'Conventional'));
ok('jumbo 5/1 ARM alone no', !looksLikeConstructionText('Jumbo', '5/1 ARM'));

ok('manual yes wins', isConstructionLoan({ construction_manual: 1, loan_purpose: 'Purchase' }, null));
ok('manual no wins over voucher flag', !isConstructionLoan({ construction_manual: 0, loan_purpose: 'Purchase' }, { construction_loan: 1, product_type: '5/1 ARM Construction Loan' }));
ok('voucher flag', isConstructionLoan({ loan_purpose: 'Purchase' }, { construction_loan: 1, product_type: '5/1 ARM' }));
ok('board tab', isConstructionLoan({ board_tab: 'construction', loan_purpose: 'Purchase' }, null));
ok('product type text', isConstructionLoan({ loan_purpose: 'Purchase' }, { product_type: '5/1 ARM Construction Loan', construction_loan: 0 }));
ok('lot loan voucher', isConstructionLoan({ loan_purpose: 'Purchase' }, { product_type: 'Lot Loan', construction_loan: 0, loan_type: 'Jumbo' }));
ok('plain purchase stays regular', !isConstructionLoan({ loan_purpose: 'Purchase', mortgage_type: null }, { loan_type: 'Conventional', product_type: '30 Year Fixed', construction_loan: 0 }));

const et = effectiveTerms({ board_tab: 'construction' }, null);
ok('effectiveTerms board fallback', et.construction_loan === 1 && et.construction_source === 'board');

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');
