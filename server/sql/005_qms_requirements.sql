-- Starting list of scheduled monitoring activities, taken from the BDH QMS system manuals
-- (BDH-ADM-AO-02 to AO-14 and AO-05, ISO 9001:2026 versions of December 2026).
-- The Document Controller keeps this list in line with the approved manuals (QMS > Requirements).
-- Due dates marked "assumed" in the notes are not stated in the manual; confirm or change them.
-- License and permit renewals (AO-04, 1 month before expiry) are date-based and belong to the
-- Licenses and Permits register (Phase 2), so they are not in this list.

INSERT INTO qms_requirements (code, manual, clause, title, record_form, responsible, per_section, frequency, due_rule, due_wd, due_month, due_day, notes) VALUES
-- AO-02 Control of Documented Information
('QR-001','AO-02','7.5.3','Back up documented information, with one copy kept off-site','AO-02F06','Document Controller (HRMO)',false,'Monthly','end',0,NULL,NULL,'Due on the last working day of the month.'),
('QR-002','AO-02','7.5.3','Check the sources of external documented information for updates','AO-02F07','Document Controller (HRMO)',false,'Quarterly','end',0,NULL,NULL,'Done together with the compliance obligations source check (AO-04).'),
('QR-003','AO-02','7.5.3','Inspect the archived records storage','AO-02F11','Document Controller/ DRCs',false,'Quarterly','end',0,NULL,NULL,''),
('QR-004','AO-02','7.5.3','Update the consolidated Master List of Records','AO-02F10','Document Controller (HRMO)',false,'Semestral','end',0,NULL,NULL,''),
('QR-005','AO-02','7.5.3','Identify records for archiving (previous filing year)','AO-02F10','Document Controller/ DRCs',false,'Yearly','fixed',0,3,31,'Manual: preferably within the first quarter.'),
('QR-006','AO-02','7.5.3','Identify records past their retention period; request NAP authority to dispose','Request for authority to dispose','Document Controller/ process owners',false,'Yearly','fixed',0,3,31,'Due date assumed (manual says yearly).'),
('QR-007','AO-02','7.5.2','Review internal documented information not revised in the last 3 years','AO-02F03','Document Controller/ process owners',false,'Yearly','fixed',0,3,31,'Due date assumed (manual says periodic review).'),
-- AO-03 Risks and Opportunities Assessment
('QR-008','AO-03','6.1','Orient the ROA Team before the annual ROA','Attendance (AO-07F03)','Management Committee/ Document Controller',false,'Yearly','fixed',0,5,31,'Due date assumed: one month before the annual ROA.'),
('QR-009','AO-03','6.1','Conduct the full ROA; COH approves the updated register','AO-03F03','Management Committee/ Document Controller',false,'Yearly','fixed',0,6,30,'Due date assumed: in time for the next year''s budget proposal.'),
('QR-010','AO-03','6.1.2','Update the status of risk and opportunity actions','AO-03F03','Each Risk Owner (section head)',true,'Quarterly','end',10,NULL,NULL,'Manual: within the first 10 working days after the quarter.'),
('QR-011','AO-03','6.1.2','Submit the quarterly ROA status report and dashboard to the Management Committee','AO-03F03 Dashboard','Document Controller (HRMO)',false,'Quarterly','end',15,NULL,NULL,'Due date assumed: 5 working days after the Risk Owners'' updates.'),
('QR-012','AO-03','6.1, 9.3.2','Evaluate the effectiveness of risk actions and of opportunity actions (separately)','Management Committee minutes','Management Committee',false,'Yearly','fixed',0,12,15,'Due date assumed: before the January management review inputs.'),
-- AO-04 Compliance Obligations
('QR-013','AO-04','4.2, 8.2.2','Evaluate compliance with each obligation (F, P, NC, N/A)','AO-04F01','Compliance Focal Person/ department heads',false,'Quarterly','end',10,NULL,NULL,'Due date assumed: 10 working days after the quarter.'),
('QR-014','AO-04','4.2','Check official sources for new or amended requirements','AO-04F01','Compliance Focal Person',false,'Quarterly','end',0,NULL,NULL,''),
('QR-015','AO-04','4.2','Present the master list and catch-up plans to the AO and COH','AO-04F01, AO-04F03','Compliance Focal Person',false,'Quarterly','end',15,NULL,NULL,'Due date assumed.'),
-- AO-07 Internal and External Communication
('QR-016','AO-07','7.4','Prepare or update the Communication Plan','AO-07F01','Document Controller/ AO',false,'Yearly','fixed',0,1,NULL,'Manual: every January.'),
('QR-017','AO-07','7.4','Update the bulletin board','AO-07F05','Document Controller/ page administrator',false,'Monthly','end',0,NULL,NULL,''),
-- AO-08 Internal Quality Audit
('QR-018','AO-08','9.2','Prepare the annual internal quality audit program','AO-08F01','Chair, CQIC (QMS Coordinator)',false,'Yearly','fixed',0,1,21,'Manual: not later than the third week of January.'),
('QR-019','AO-08','9.2','Complete the audits in the annual program (itinerary 1 week before; report within 3 working days)','AO-08F03, AO-08F05','Lead, Internal Audit',false,'Yearly','fixed',0,12,15,'Due date assumed; each audit date follows the audit program.'),
('QR-020','AO-08','9.2','Evaluate the internal auditors','AO-08F08, AO-08F09','Chair, CQIC (QMS Coordinator)',false,'Yearly','fixed',0,12,15,'Due date assumed.'),
-- AO-09 Nonconformity and Corrective Action
('QR-021','AO-09','10.2','Report the status of SIRs to the Management Committee','AO-09F02 (SIR and Action Tracker)','QMS Coordinator',false,'Quarterly','end',15,NULL,NULL,'Due date assumed.'),
-- AO-10 Incident Reporting and Learning System
('QR-022','AO-10','10.2','Patient Safety Committee meeting and monthly incident report','AO-10F02 Summary','Patient Safety Officer/ PSC',false,'Monthly','end',10,NULL,NULL,'Due date assumed: 10 working days after the month.'),
('QR-023','AO-10','10.2','Quarterly incident summary to the Management Committee and the Document Controller','AO-10F02 Summary','Patient Safety Officer',false,'Quarterly','end',10,NULL,NULL,'Due date assumed.'),
('QR-024','AO-10','10.2','Annual incident report to management','PSC annual report','Patient Safety Committee',false,'Yearly','end',15,NULL,NULL,'Due date assumed: 15 working days after the year.'),
-- AO-11 Management Review
('QR-025','AO-11','9.3','Management review covering the full previous year','AO-11F01','QMS Coordinator/ COH',false,'Yearly','fixed',0,1,NULL,'Manual: held in January.'),
('QR-026','AO-11','9.3','Management review covering January to June','AO-11F01','QMS Coordinator/ COH',false,'Yearly','fixed',0,7,NULL,'Manual: held in July.'),
('QR-027','AO-11','9.3.3','Track management review actions and report their status','AO-11F01 Part C (SIR and Action Tracker)','QMS Coordinator',false,'Monthly','end',0,NULL,NULL,''),
-- AO-12 Monitoring, Measurement, Analysis and Evaluation
('QR-028','AO-12','6.2, 9.1','Set the quality objectives and KPI list; COH approves','AO-12F01','QMS Coordinator/ department heads',false,'Yearly','fixed',0,1,NULL,'Manual: every January.'),
('QR-029','AO-12','9.1.1','Enter KPI results','AO-12F01','Each indicator owner (section head)',true,'Quarterly','end',10,NULL,NULL,'Manual: by the 10th working day after the period.'),
('QR-030','AO-12','9.1.3','Management Committee reviews the quarterly KPI report','Management Committee minutes','Management Committee',false,'Quarterly','end',20,NULL,NULL,'Due date assumed.'),
('QR-031','AO-12','9.1.2, 9.1.3','Semestral evaluation of QMS performance, including customer satisfaction (CSM)','Evaluation report','QMS Coordinator',false,'Semestral','end',15,NULL,NULL,'Due date assumed: before the management review.'),
-- AO-13 Control of Externally Provided Products and Services
('QR-032','AO-13','8.4.2','Check the outputs of outsourced services (turnaround, service reports, manifests)','Service reports','End-user units',false,'Monthly','end',0,NULL,NULL,'Assign the owner, or switch to one line per section, in QMS > Requirements.'),
('QR-033','AO-13','8.4.1','Evaluate all providers (critical providers also after each delivery or service period)','AO-13F01','End-user units/ Compliance Focal Person',false,'Yearly','fixed',0,12,15,'Due date assumed.'),
-- AO-14 Calibration of Monitoring and Measuring Equipment
('QR-034','AO-14','7.1.5','Prepare the annual calibration plan and request the budget','AO-14F01','Engineering focal person',false,'Yearly','fixed',0,1,NULL,'Manual: every January.'),
('QR-035','AO-14','7.1.5','Check equipment due for calibration within 30 days or overdue; inform the units','AO-14F01','Engineering focal person',false,'Monthly','end',0,NULL,NULL,''),
('QR-036','AO-14','7.1.5','Report calibration status (on-time %, overdue, out of calibration)','AO-14F01','Engineering focal person/ QMS Coordinator',false,'Quarterly','end',10,NULL,NULL,'Due date assumed.'),
-- AO-05 Competence and Awareness
('QR-037','AO-05','7.2, 7.3','Check the competence of each person, hold the annual awareness refresher, and review position requirements','AO-05F01 Competence Matrix','HRMU/ department heads',false,'Yearly','fixed',0,12,15,'Due date assumed.');
