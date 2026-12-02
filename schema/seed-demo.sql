-- FICTIONAL demo data for local development. Every person, address, email and phone number here is made up.
-- Load AFTER schema.sql and all migrations:   npm run db:seed:local
-- The team emails match the default config in src/team.js / wrangler.jsonc (lo@ / loa@ / processor@example.com);
-- change them if you changed LO_EMAIL / LOA_EMAIL / PROCESSOR_EMAIL.

INSERT OR IGNORE INTO loans
 (arive_loan_id, borrower_name, borrower_email, borrower_phone, stage, stage_date, loan_purpose, mortgage_type,
  base_loan_amount, purchase_price, property_address, property_city, property_state, property_postal,
  lo_email, loa_email, processor_email, lo_name, loa_name, processor_name,
  referral_name, referral_email, referral_company, estimated_funding_date, team_match, event_type, created_at, updated_at)
VALUES
 ('DEMO-1001', 'Avery Placeholder', 'avery@example.com', '555-0101', 'APPLICATION_INTAKE', date('now','-2 days'), 'Purchase', 'Conventional',
  320000, 400000, '100 Example St', 'Anytown', 'ST', '00000',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Emerson Demo', 'emerson@example.com', 'Example Realty', NULL, 1, 'demo', datetime('now','-2 days'), datetime('now','-2 days')),
 ('DEMO-1002', 'Rowan and Sage Sample', 'rowan@example.com', '555-0102', 'PREAPPROVED', date('now','-9 days'), 'Purchase', 'FHA',
  275000, 285000, '200 Sample Ave', 'Anytown', 'ST', '00000',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Emerson Demo', 'emerson@example.com', 'Example Realty', NULL, 1, 'demo', datetime('now','-14 days'), datetime('now','-9 days')),
 ('DEMO-1003', 'Quinn Testcase', 'quinn.t@example.com', '555-0103', 'UNDERWRITING_SUBMITTED', date('now','-5 days'), 'Purchase', 'Conventional',
  510000, 640000, '300 Demo Blvd', 'Sampleville', 'ST', '00001',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Finley Fixture', 'finley@example.com', 'Fixture Home Group', date('now','+21 days'), 1, 'demo', datetime('now','-30 days'), datetime('now','-5 days')),
 ('DEMO-1004', 'Sutton Mockup', 'sutton@example.com', '555-0104', 'CLEAR_TO_CLOSE', date('now','-1 days'), 'Refinance', 'Conventional',
  225000, NULL, '400 Mockup Ln', 'Sampleville', 'ST', '00001',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  NULL, NULL, NULL, date('now','+4 days'), 1, 'demo', datetime('now','-40 days'), datetime('now','-1 days')),
 ('DEMO-1005', 'Remy Exampleton', 'remy@example.com', '555-0105', 'LOAN_FUNDED', date('now','-60 days'), 'Purchase', 'VA',
  360000, 360000, '500 Exampleton Rd', 'Anytown', 'ST', '00000',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Emerson Demo', 'emerson@example.com', 'Example Realty', date('now','-60 days'), 1, 'demo', datetime('now','-100 days'), datetime('now','-60 days')),
 ('DEMO-1006', 'Rory Fakename', 'rory@example.com', '555-0106', 'LOAN_FUNDED', date('now','-200 days'), 'Refinance', 'Conventional',
  415000, NULL, '600 Fakename Ct', 'Sampleville', 'ST', '00001',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  NULL, NULL, NULL, date('now','-200 days'), 1, 'demo', datetime('now','-240 days'), datetime('now','-200 days'));
