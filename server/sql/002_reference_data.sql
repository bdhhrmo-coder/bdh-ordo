-- Reference data. Everything here can be changed later in Admin → Settings.

INSERT INTO sections (code, name) VALUES
  ('OCH','Office of the Chief of Hospital'),
  ('ADM','Administrative Office'),
  ('HRM','Human Resource Management Section'),
  ('NUR','Nursing Service'),
  ('MED','Medical Service'),
  ('LAB','Laboratory'),
  ('RAD','Radiology'),
  ('PHA','Pharmacy'),
  ('HIM','Health Information Management'),
  ('MSS','Medical Social Service'),
  ('AFU','Accounting and Finance (Business Office)'),
  ('NUT','Dietary'),
  ('GSU','General Services'),
  ('PPS','Procurement, Property and Supply'),
  ('DEN','Dental Unit'),
  ('PAU','Public Assistance Unit'),
  ('EXT','External office / agency');

-- Working-day periods. Requests follow the RA 11032 Sec. 9 defaults (3/7/20) unless a
-- Citizen's Charter period applies; Communication and General follow the HRMU internal
-- service standard (1/3/7). Complaints have no numeric clock (handled under RACCS).
INSERT INTO settings (key, value, description) VALUES
  ('ACK_DUE_WD', '1', 'Working days to acknowledge receipt (ARTA-scope items)'),
  ('DUE_SOON_WD', '3', 'Working days before deadline when an item shows as "Due soon"'),
  ('SLA_Request_Simple', '3', 'Request — Simple (RA 11032 default)'),
  ('SLA_Request_Complex', '7', 'Request — Complex (RA 11032 default)'),
  ('SLA_Request_Highly Technical', '20', 'Request — Highly Technical (RA 11032 default)'),
  ('SLA_Communication_Simple', '1', 'Communication — Simple (internal standard)'),
  ('SLA_Communication_Complex', '3', 'Communication — Complex (internal standard)'),
  ('SLA_Communication_Highly Technical', '7', 'Communication — Highly Technical (internal standard)'),
  ('SLA_General_Simple', '1', 'General — Simple inquiry (internal standard)'),
  ('SLA_General_Complex', '3', 'General — Requires verification / coordination (internal standard)'),
  ('SLA_General_Highly Technical', '7', 'General — Complex / requires management action (internal standard)'),
  ('PROJECT_STALE_DAYS', '14', 'Days without a lead update before a project is flagged "Not updated"'),
  ('DOC_TYPES', 'Letter|Memorandum|Office Order|Request|Complaint|Report|Contract|Resolution|External Issuance|Personnel Document|Other',
     'Document types (separated by |)'),
  ('PROJECT_CATEGORIES', 'CQI|Digitalization|Infrastructure|Administrative|Human Resource Development|Patient Experience|Regulatory Compliance|Hospital Operations|Other',
     'Project categories (separated by |)');

-- Fixed-date regular holidays only. ADD movable and special non-working days from the
-- official proclamation for the year (Admin → Holidays) before relying on deadlines.
INSERT INTO holidays (day, name) VALUES
  ('2027-01-01','New Year''s Day'),
  ('2027-04-09','Araw ng Kagitingan'),
  ('2027-05-01','Labor Day'),
  ('2027-06-12','Independence Day'),
  ('2027-11-30','Bonifacio Day'),
  ('2027-12-25','Christmas Day'),
  ('2027-12-30','Rizal Day');
