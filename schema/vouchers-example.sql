-- OPTIONAL. Minimal shape of the read-only "vouchers" D1 (binding VOUCHERS_DB) the pipeline can read for
-- funded-loan history, referral-partner stats and refi alerts. The pipeline only ever SELECTs from it.
-- Bring your own data source for this table; every row below is fictional.
CREATE TABLE IF NOT EXISTS loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  closing_date TEXT,            -- YYYY-MM-DD
  borrower TEXT,
  loan_amount REAL,
  loan_officer TEXT,            -- must equal LO_VOUCHER_NAME (default: LO_NAME) for the team loan officer
  processor TEXT,
  loa TEXT,
  investor TEXT,                -- lender / servicer name
  lead_source TEXT,
  referral_contact TEXT,        -- referral partner name
  purchase_refinance TEXT,      -- Purchase | Refinance
  loan_type TEXT,               -- Conventional | FHA | VA | ...
  product_type TEXT,
  state TEXT,
  interest_rate REAL,           -- percent as decimal fraction, e.g. 0.0675
  fico REAL,
  construction_loan INTEGER,
  doctor_loan INTEGER,
  occupancy TEXT,
  application_date TEXT,
  date_paid TEXT,
  status TEXT                   -- 'closed' | 'projected' | ...
);
INSERT INTO loans (closing_date, borrower, loan_amount, loan_officer, investor, referral_contact, purchase_refinance, loan_type, state, interest_rate, fico, occupancy, status)
VALUES
 (date('now','-60 days'),  'Remy Exampleton', 360000, 'Alex Morgan', 'Example Lender', 'Emerson Demo',  'Purchase',   'VA',           'ST', 0.0625, 740, 'Primary', 'closed'),
 (date('now','-200 days'), 'Rory Fakename',    415000, 'Alex Morgan', 'Sample Bank',    NULL,            'Refinance',  'Conventional', 'ST', 0.0700, 720, 'Primary', 'closed'),
 (date('now','+30 days'),  'Quinn Testcase',    510000, 'Alex Morgan', 'Example Lender', 'Finley Fixture','Purchase',   'Conventional', 'ST', 0.0650, 760, 'Primary', 'projected');
INSERT INTO loans (closing_date, borrower, loan_amount, loan_officer, investor, referral_contact, purchase_refinance, loan_type, state, interest_rate, fico, occupancy, status, application_date)
VALUES
 (date('now','localtime','-3 days'),   'Casey Fictional',    290000, 'Alex Morgan', 'Example Lender', 'Emerson Demo',   'Purchase',  'Conventional', 'ST', 0.0640, 735, 'Primary', 'closed', date('now','-20 days')),
 (date('now','localtime','-14 days'),  'Harper Standin',     275000, 'Alex Morgan', 'Example Lender', 'Emerson Demo',   'Purchase',  'Conventional', 'ST', 0.0660, 710, 'Primary', 'closed', date('now','-45 days')),
 (date('now','localtime','-28 days'),  'Parker Invented',    198000, 'Alex Morgan', 'Sample Bank',    'Finley Fixture', 'Refinance', 'FHA',          'ST', 0.0685, 690, 'Primary', 'closed', date('now','-60 days')),
 (date('now','localtime','-42 days'),  'Drew Hypothetical',  455000, 'Alex Morgan', 'Example Lender', 'Emerson Demo',   'Purchase',  'Conventional', 'ST', 0.0610, 755, 'Primary', 'closed', date('now','-80 days')),
 (date('now','localtime','-70 days'),  'Remy Exampleton',    360000, 'Alex Morgan', 'Sample Bank',    'Emerson Demo',   'Purchase',  'VA',           'ST', 0.0625, 740, 'Primary', 'closed', date('now','-100 days')),
 (date('now','localtime','-98 days'),  'Jamie Fictitious',   330000, 'Alex Morgan', 'Example Lender', 'Finley Fixture', 'Purchase',  'Conventional', 'ST', 0.0690, 725, 'Primary', 'closed', date('now','-130 days')),
 (date('now','localtime','+4 days'),   'Sutton Mockup',      225000, 'Alex Morgan', 'Example Lender', NULL,             'Refinance', 'Conventional', 'ST', 0.0635, 745, 'Primary', 'projected', date('now','-40 days'));
