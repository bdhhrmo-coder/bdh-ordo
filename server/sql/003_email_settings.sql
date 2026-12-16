-- Contact details used to fill the recommended email responses (BDH-ADM-ARTA-01).
-- "[CONTACT DETAILS]" means "not set yet": the placeholder stays in the email for staff to fill.
INSERT INTO settings (key, value, description) VALUES
  ('EMAIL_OFFICE_EMAIL', '[CONTACT DETAILS]', 'Email responses — official office email (signature block)'),
  ('EMAIL_OFFICE_TEL', '[CONTACT DETAILS]', 'Email responses — office trunk line (signature block)'),
  ('EMAIL_PACD_CONTACT', '[CONTACT DETAILS]', 'Email responses — PACD contact (email footer)')
ON CONFLICT (key) DO NOTHING;
