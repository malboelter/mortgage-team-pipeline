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

-- Additional fictional loans so the board, Today, and Closed action items have a bit more to show.
INSERT OR IGNORE INTO loans
 (arive_loan_id, borrower_name, borrower_email, borrower_phone, stage, stage_date, loan_purpose, mortgage_type,
  base_loan_amount, purchase_price, property_address, property_city, property_state, property_postal,
  lo_email, loa_email, processor_email, lo_name, loa_name, processor_name,
  referral_name, referral_email, referral_company, estimated_funding_date, team_match, event_type, created_at, updated_at)
VALUES
 ('DEMO-1007', 'Casey Fictional', 'casey@example.com', '555-0107', 'LOAN_FUNDED', date('now','localtime','-3 days'), 'Purchase', 'Conventional',
  290000, 310000, '700 Fiction Ave', 'Anytown', 'ST', '00000',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Emerson Demo', 'emerson@example.com', 'Example Realty', date('now','localtime','-3 days'), 1, 'demo', datetime('now','-20 days'), datetime('now','-3 days')),
 ('DEMO-1008', 'Jordan Makebelieve', 'jordan@example.com', '555-0108', 'APPLICATION_INTAKE', date('now','localtime','-1 days'), 'Purchase', 'FHA',
  245000, 255000, '800 Makebelieve Dr', 'Sampleville', 'ST', '00001',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Finley Fixture', 'finley@example.com', 'Fixture Home Group', NULL, 1, 'demo', datetime('now','-1 days'), datetime('now','-1 days')),
 ('DEMO-1009', 'Riley Prototype', 'riley@example.com', '555-0109', 'LOAN_SETUP', date('now','localtime','-8 days'), 'Purchase', 'Conventional',
  430000, 475000, '900 Prototype Way', 'Anytown', 'ST', '00000',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Emerson Demo', 'emerson@example.com', 'Example Realty', date('now','localtime','+35 days'), 1, 'demo', datetime('now','-18 days'), datetime('now','-8 days')),
 ('DEMO-1010', 'Taylor Illustrative', 'taylor@example.com', '555-0110', 'DISCLOSURE_SENT', date('now','localtime','-6 days'), 'Purchase', 'Conventional',
  380000, 420000, '1000 Illustrative Pl', 'Sampleville', 'ST', '00001',
  'lo@example.com', 'loa@example.com', 'processor@example.com', 'Alex Morgan', 'Sam Rivera', 'Pat Kim',
  'Finley Fixture', 'finley@example.com', 'Fixture Home Group', date('now','localtime','+28 days'), 1, 'demo', datetime('now','-16 days'), datetime('now','-6 days'));

UPDATE loans SET occupancy_type = 'Primary', occupancy_source = 'demo', lender = 'Example Lender' WHERE arive_loan_id LIKE 'DEMO-%' AND mortgage_type != 'VA';
UPDATE loans SET occupancy_type = 'Primary', occupancy_source = 'demo', lender = 'Sample Bank' WHERE arive_loan_id = 'DEMO-1005';
UPDATE loans SET lender = 'Sample Bank' WHERE arive_loan_id IN ('DEMO-1006');

-- Referral partner contacts (fictional)
INSERT OR IGNORE INTO partner_contacts (partner_name, partner_name_norm, company, email, phone, is_manual, created_by, updated_by)
VALUES
 ('Emerson Demo', 'emerson demo', 'Example Realty', 'emerson@example.com', '555-0120', 1, 'demo', 'demo'),
 ('Finley Fixture', 'finley fixture', 'Fixture Home Group', 'finley@example.com', '555-0121', 1, 'demo', 'demo');

-- CRM clients from the fictional borrowers
INSERT INTO clients (first_name, last_name, full_name, name_norm, email, phone, address, city, state, postal, source, created_by, tags)
VALUES
 ('Avery', 'Placeholder', 'Avery Placeholder', 'avery placeholder', 'avery@example.com', '555-0101', '100 Example St', 'Anytown', 'ST', '00000', 'demo', 'demo', NULL),
 ('Rowan', 'Sample', 'Rowan Sample', 'rowan sample', 'rowan@example.com', '555-0102', '200 Sample Ave', 'Anytown', 'ST', '00000', 'demo', 'demo', NULL),
 ('Sage', 'Sample', 'Sage Sample', 'sage sample', 'sage@example.com', NULL, '200 Sample Ave', 'Anytown', 'ST', '00000', 'demo', 'demo', NULL),
 ('Quinn', 'Testcase', 'Quinn Testcase', 'quinn testcase', 'quinn.t@example.com', '555-0103', '300 Demo Blvd', 'Sampleville', 'ST', '00001', 'demo', 'demo', NULL),
 ('Sutton', 'Mockup', 'Sutton Mockup', 'sutton mockup', 'sutton@example.com', '555-0104', '400 Mockup Ln', 'Sampleville', 'ST', '00001', 'demo', 'demo', NULL),
 ('Remy', 'Exampleton', 'Remy Exampleton', 'remy exampleton', 'remy@example.com', '555-0105', '500 Exampleton Rd', 'Anytown', 'ST', '00000', 'demo', 'demo', 'Repeat Client'),
 ('Rory', 'Fakename', 'Rory Fakename', 'rory fakename', 'rory@example.com', '555-0106', '600 Fakename Ct', 'Sampleville', 'ST', '00001', 'demo', 'demo', 'Repeat Client'),
 ('Casey', 'Fictional', 'Casey Fictional', 'casey fictional', 'casey@example.com', '555-0107', '700 Fiction Ave', 'Anytown', 'ST', '00000', 'demo', 'demo', NULL),
 ('Jordan', 'Makebelieve', 'Jordan Makebelieve', 'jordan makebelieve', 'jordan@example.com', '555-0108', '800 Makebelieve Dr', 'Sampleville', 'ST', '00001', 'demo', 'demo', NULL),
 ('Riley', 'Prototype', 'Riley Prototype', 'riley prototype', 'riley@example.com', '555-0109', '900 Prototype Way', 'Anytown', 'ST', '00000', 'demo', 'demo', NULL),
 ('Taylor', 'Illustrative', 'Taylor Illustrative', 'taylor illustrative', 'taylor@example.com', '555-0110', '1000 Illustrative Pl', 'Sampleville', 'ST', '00001', 'demo', 'demo', NULL);

INSERT INTO client_loans (client_id, loan_id, role, link_source)
SELECT c.id, l.id, 'borrower', 'demo' FROM clients c JOIN loans l
  ON (c.full_name = l.borrower_name) OR (c.full_name = 'Rowan Sample' AND l.arive_loan_id = 'DEMO-1002')
     OR (c.full_name = 'Sage Sample' AND l.arive_loan_id = 'DEMO-1002');

INSERT INTO client_keys (client_id, kind, value)
SELECT id, 'email', lower(email) FROM clients WHERE email IS NOT NULL;
INSERT INTO client_keys (client_id, kind, value)
SELECT id, 'phone', replace(phone, '-', '') FROM clients WHERE phone IS NOT NULL;
INSERT INTO client_keys (client_id, kind, value)
SELECT id, 'name', name_norm FROM clients WHERE name_norm IS NOT NULL;

-- Today to-dos (fictional, due today unless noted)
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, kind)
SELECT 'Follow up on application documents: Avery Placeholder', 'assistant', date('now','localtime'), id, 0, 'demo', 'manual' FROM loans WHERE arive_loan_id = 'DEMO-1001';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, kind)
SELECT 'Call Jordan Makebelieve about missing pay stubs', 'assistant', date('now','localtime'), id, 0, 'demo', 'manual' FROM loans WHERE arive_loan_id = 'DEMO-1008';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, kind)
SELECT 'Send pre-approval letter: Rowan and Sage Sample', 'officer', date('now','localtime'), id, 0, 'demo', 'manual' FROM loans WHERE arive_loan_id = 'DEMO-1002';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, kind)
SELECT 'Confirm rate lock: Sutton Mockup', 'processor', date('now','localtime'), id, 0, 'demo', 'manual' FROM loans WHERE arive_loan_id = 'DEMO-1004';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, kind)
SELECT 'Order appraisal: Taylor Illustrative', 'processor', date('now','localtime'), id, 0, 'demo', 'manual' FROM loans WHERE arive_loan_id = 'DEMO-1010';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, kind)
SELECT 'Check in with Emerson Demo on Riley Prototype', 'officer', date('now','localtime'), id, 0, 'demo', 'manual' FROM loans WHERE arive_loan_id = 'DEMO-1009';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, auto_key, kind)
SELECT 'Day After Closing Email / Review Request: Casey Fictional', 'assistant', date('now','localtime','-2 days'), id, 0, 'auto:day-after', 'day_after:' || id, 'day_after' FROM loans WHERE arive_loan_id = 'DEMO-1007';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, auto_key, kind)
SELECT 'First Payment Email: Casey Fictional', 'assistant', date('now','localtime','+50 days'), id, 0, 'auto:first-payment', 'first_payment:' || id, 'first_payment' FROM loans WHERE arive_loan_id = 'DEMO-1007';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, auto_key, kind)
SELECT '6 Month Check-In: Remy Exampleton', 'assistant', date('now','localtime','+120 days'), id, 0, 'auto:six-month', 'six_month:' || id, 'six_month' FROM loans WHERE arive_loan_id = 'DEMO-1005';
INSERT INTO todos (text, owner, due_date, loan_id, done, created_by, auto_key, kind)
SELECT '1 Year Anniversary: Rory Fakename', 'assistant', date('now','localtime','+165 days'), id, 0, 'auto:anniversary', 'anniversary:' || id || ':y1', 'anniversary' FROM loans WHERE arive_loan_id = 'DEMO-1006';

INSERT INTO loan_notes (loan_id, arive_loan_id, body, author_email, kind)
SELECT id, arive_loan_id, 'Waiting on last two pay stubs and a photo ID.', 'loa@example.com', 'note' FROM loans WHERE arive_loan_id = 'DEMO-1001';
INSERT INTO loan_notes (loan_id, arive_loan_id, body, author_email, kind)
SELECT id, arive_loan_id, 'Lock commitment expires at the end of this week. Processor confirming with the lender.', 'processor@example.com', 'note' FROM loans WHERE arive_loan_id = 'DEMO-1004';
INSERT INTO loan_notes (loan_id, arive_loan_id, body, author_email, kind)
SELECT id, arive_loan_id, 'Appraisal scheduled. Title work already in.', 'loa@example.com', 'note' FROM loans WHERE arive_loan_id = 'DEMO-1003';

-- Calendar events for the Today calendar (times in CT = UTC-6 in December). Upcoming only.
-- This week's Monday, used for both the calendar and the Weekly Tracker.
-- Timed events later today plus the next few days so the grid is populated.
INSERT INTO calendar_events (outlook_id, mailbox, subject, start_at, end_at, location, match_type, match_id, match_name, is_all_day, is_online_meeting)
VALUES
 ('demo-cal-01', 'assistant', 'Call with Avery Placeholder',
  strftime('%Y-%m-%dT20:00:00.000Z', 'now', 'localtime', 'start of day'),
  strftime('%Y-%m-%dT20:45:00.000Z', 'now', 'localtime', 'start of day'),
  NULL, 'loan', NULL, 'Avery Placeholder', 0, 0),
 ('demo-cal-02', 'officer', 'Meeting with Emerson Demo',
  strftime('%Y-%m-%dT21:30:00.000Z', 'now', 'localtime', 'start of day'),
  strftime('%Y-%m-%dT22:30:00.000Z', 'now', 'localtime', 'start of day'),
  'Example Realty', 'partner', NULL, 'Emerson Demo', 0, 0),
 ('demo-cal-03', 'assistant', 'Lock review — Sutton Mockup',
  strftime('%Y-%m-%dT23:00:00.000Z', 'now', 'localtime', 'start of day'),
  strftime('%Y-%m-%dT23:30:00.000Z', 'now', 'localtime', 'start of day'),
  NULL, 'loan', NULL, 'Sutton Mockup', 0, 0),
 ('demo-cal-03b', 'officer', 'Lock review — Sutton Mockup',
  strftime('%Y-%m-%dT23:00:00.000Z', 'now', 'localtime', 'start of day'),
  strftime('%Y-%m-%dT23:30:00.000Z', 'now', 'localtime', 'start of day'),
  NULL, 'loan', NULL, 'Sutton Mockup', 0, 0),
 ('demo-cal-04', 'assistant', 'Pre-approval follow-up — Rowan and Sage Sample',
  strftime('%Y-%m-%dT16:00:00.000Z', 'now', 'localtime', 'start of day', '+1 day'),
  strftime('%Y-%m-%dT17:00:00.000Z', 'now', 'localtime', 'start of day', '+1 day'),
  NULL, 'loan', NULL, 'Rowan and Sage Sample', 0, 0),
 ('demo-cal-05', 'officer', 'Coffee with Finley Fixture',
  strftime('%Y-%m-%dT17:30:00.000Z', 'now', 'localtime', 'start of day', '+1 day'),
  strftime('%Y-%m-%dT18:30:00.000Z', 'now', 'localtime', 'start of day', '+1 day'),
  'Anytown Coffee', 'partner', NULL, 'Finley Fixture', 0, 0),
 ('demo-cal-06', 'officer', 'Closing — Sutton Mockup',
  strftime('%Y-%m-%dT15:00:00.000Z', 'now', 'localtime', 'start of day', '+4 days'),
  strftime('%Y-%m-%dT16:30:00.000Z', 'now', 'localtime', 'start of day', '+4 days'),
  '400 Mockup Ln, Sampleville, ST', 'loan', NULL, 'Sutton Mockup', 0, 0),
 ('demo-cal-06b', 'assistant', 'Closing — Sutton Mockup',
  strftime('%Y-%m-%dT15:00:00.000Z', 'now', 'localtime', 'start of day', '+4 days'),
  strftime('%Y-%m-%dT16:30:00.000Z', 'now', 'localtime', 'start of day', '+4 days'),
  '400 Mockup Ln, Sampleville, ST', 'loan', NULL, 'Sutton Mockup', 0, 0);

-- Weekly Tracker goals (defaults) and a few fictional entries for the current week.
INSERT OR IGNORE INTO weekly_tracker_goals (metric, goal_min, goal_max, updated_by) VALUES
 ('face_to_face', 10, NULL, 'demo'),
 ('break_bread', 4, NULL, 'demo'),
 ('phone_calls', 75, NULL, 'demo'),
 ('events', 2, NULL, 'demo'),
 ('videos', 3, NULL, 'demo'),
 ('thank_you_cards', 20, NULL, 'demo'),
 ('warm_leads', 5, 10, 'demo'),
 ('applications', 8, NULL, 'demo'),
 ('preapprovals', 6, NULL, 'demo');

INSERT INTO weekly_tracker_entries (day, category, phone_type, asked, note, partner_name, partner_name_norm, source, created_by)
VALUES
 (date('now','localtime','weekday 1', '-7 days'), 'face_to_face', NULL, 0, 'Office drop-in', 'Emerson Demo', 'emerson demo', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-7 days'), 'phone_call', 'referral_partners', 1, 'Asked about upcoming listings', 'Emerson Demo', 'emerson demo', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-6 days'), 'break_bread', NULL, 0, 'Lunch', 'Finley Fixture', 'finley fixture', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-6 days'), 'phone_call', 'current_clients', 0, 'Status update', NULL, NULL, 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-6 days'), 'thank_you_card', NULL, 0, 'Thank-you card after pre-approval', 'Emerson Demo', 'emerson demo', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-5 days'), 'phone_call', 'referral_partners', 1, 'Follow-up on Quinn Testcase', 'Finley Fixture', 'finley fixture', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-5 days'), 'email', 'referral_partners', 0, 'Sent weekly market note', 'Emerson Demo', 'emerson demo', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-5 days'), 'face_to_face', NULL, 0, 'Open house walkthrough', 'Finley Fixture', 'finley fixture', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-4 days'), 'thank_you_card', NULL, 0, 'Card after closing', NULL, NULL, 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-4 days'), 'phone_call', 'past_clients', 0, 'Check-in', 'Remy Exampleton', 'remy exampleton', 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-3 days'), 'video', NULL, 0, 'Recorded a short rates video', NULL, NULL, 'manual', 'demo'),
 (date('now','localtime','weekday 1', '-3 days'), 'warm_lead', NULL, 0, 'Friend of a past client', NULL, NULL, 'manual', 'demo');
