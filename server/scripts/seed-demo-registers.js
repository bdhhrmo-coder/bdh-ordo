// Demo data for the QMS registers (Phase 2): made-up ROA entries, compliance obligations and licenses.
// TRAINING / TEST databases only. Called by seed-demo.js; `session(username)` returns an API caller.
export async function seedRegisters(session, day) {
  const adm = await session('demo.admin');
  const hr = await session('demo.hr');
  await adm('PUT', '/settings/settings/QMS_COMPLIANCE_FOCAL', { value: 'demo.comp' });
  const comp = await session('demo.comp');
  const lab = await session('demo.lab');

  // ---- Risks and Opportunities (all text made up) ----
  const S = (o, s, c) => ({ occ: o, sev: s, ctl: c });
  const roa = [
    { source: 'Organizational Context - Internal', unit: 'Laboratory', issue: 'Single analyzer for chemistry tests (demo)', risk_type: 'Operational risk',
      risk_desc: 'Breakdown of the only analyzer may delay results, leading to late treatment decisions.', existing_controls: 'Service contract; manual backup methods for some tests',
      ...S(3, 4, 3), basis: 'Internal records', rtap: 'Arrange a referral laboratory agreement for down-time', ...{ r_occ: 3, r_sev: 3, r_ctl: 2 }, risk_owner: 'Chief Medical Technologist',
      owner_section: 'LAB', rtap_target: day(-10), rtap_status: 'Ongoing', opp_desc: 'Request a second analyzer in next year\'s budget (demo)' },
    { source: 'Compliance Obligation', unit: 'Hospital-wide', issue: 'Fire Safety Inspection Certificate renewal (demo)', comp_status: 'P', risk_type: 'Compliance risk',
      risk_desc: 'Late renewal may lead to a notice of violation and a finding at DOH licensing.', ...S(2, 4, 3), basis: 'Data-based', rtap: 'File the renewal 2 months before expiry',
      r_occ: 1, r_sev: 4, r_ctl: 2, risk_owner: 'Engineering focal person', owner_section: 'ENG', rtap_target: day(45), rtap_status: 'Not started' },
    { source: 'Operational / Process', unit: 'Nursing Service', issue: 'Patient identification before medication (demo)', risk_type: 'Clinical/ Patient safety risk',
      risk_desc: 'Wrong-patient medication may cause harm.', existing_controls: 'Two identifiers policy', ...S(2, 5, 2), basis: 'Internal records',
      coh_reported_on: day(-20), rtap: 'Wristband audit each month', r_occ: 1, r_sev: 5, r_ctl: 2, contingency: 'Adverse event response per AO-10', risk_owner: 'Chief Nurse',
      owner_section: 'NUR', rtap_target: day(30), rtap_status: 'Ongoing' },
    { source: 'Organizational Context - External', unit: 'Hospital-wide', issue: 'Typhoon season road closures (demo)', risk_type: 'Operational risk',
      risk_desc: 'Delayed delivery of oxygen and supplies may interrupt care.', ...S(4, 4, 4), basis: 'Internal judgment', risk_owner: 'Supply Officer' },
    { source: 'Interested Party', unit: 'OPD', issue: 'Long waiting time at OPD (demo)', risk_type: 'Service quality risk', risk_desc: 'Long waits lower client satisfaction.',
      ...S(4, 2, 3), basis: 'Data-based', rtap: 'Queue numbers by service', risk_owner: 'OPD Head', rtap_target: day(-40), rtap_status: 'Completed', rtap_done_on: day(-45),
      rtap_effect: 'Effective', opp_desc: 'Online appointment for follow-up patients (demo)', opp_scores: [3, 2, 4, 3, 3, 2, 3, 3, 3, 3], opp_decision: 'Pursue',
      opp_plan: 'Pilot in 2 clinics; expected: 20% shorter wait', opp_owner: 'OPD Head', opp_target: day(60), opp_status: 'Not started' },
    { source: 'Operational / Process', unit: 'Pharmacy', issue: 'Expired medicines in ward stock (demo)', risk_type: 'Clinical/ Patient safety risk',
      risk_desc: 'Giving expired medicine may reduce effect or harm the patient.', ...S(3, 3, 3), basis: 'Internal records', risk_owner: 'Chief Pharmacist' },
    { source: 'Environmental Aspect', unit: 'Housekeeping / Linen', issue: 'Segregation of health care waste (demo)', risk_type: 'Environmental risk',
      risk_desc: 'Mixed waste may injure handlers and breach DENR rules.', ...S(3, 3, 2), basis: 'Internal judgment' },
    { source: 'Organizational Context - Internal', unit: 'ICT', issue: 'Use of a shared computer for records (demo)', opp_desc: 'Move registers to BDH Ordo (demo)',
      opp_scores: [4, 3, 3, 4, 4, 4, 3, 3, 3, 3], opp_decision: 'Pursue', opp_plan: 'Phase-by-phase move; expected: no Excel copies', opp_owner: 'ICT focal person', opp_target: day(90), opp_status: 'Ongoing' },
    { source: 'Interested Party', unit: 'Bataraza LGU and community', issue: 'Request for outreach immunization (demo)', opp_desc: 'Monthly outreach with the RHU (demo)',
      opp_scores: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2] },
    { source: 'Operational / Process', unit: 'Radiology', issue: 'Old X-ray film processor (demo)', risk_type: 'Operational risk', risk_desc: 'Processor failure may stop X-ray service.' },
  ];
  const ids = [];
  for (const r of roa) ids.push((await hr('POST', '/qms/registers/roa', r)).id);
  for (const id of ids.slice(0, 8)) await adm('PATCH', `/qms/registers/roa/${id}`, { validation: 'Validated' });
  await adm('PATCH', `/qms/registers/roa/${ids[6]}`, { validation: 'Revised' });
  await lab('PATCH', `/qms/registers/roa/${ids[0]}`, { rtap_status: 'Ongoing' });
  await adm('POST', '/qms/registers/roa/versions', { as_of: day(-25), approved_on: day(-22), note: 'Annual ROA (demo)' });

  // ---- Compliance obligations and licenses (made up) ----
  const ob = [
    { law: 'DOH licensing of hospitals (demo)', requirement: 'Valid License to Operate; renewal filed before expiry', accountability: 'COH/ AO' },
    { law: 'Fire Code (demo)', requirement: 'Valid Fire Safety Inspection Certificate; drills', accountability: 'Engineering', section_code: 'ENG', roa_id: ids[1] },
    { law: 'Clinical laboratory license (demo)', requirement: 'Valid license of the laboratory', accountability: 'Laboratory head', section_code: 'LAB' },
    { law: 'Data Privacy Act (demo)', requirement: 'DPO registered; privacy notices posted', accountability: 'DPO' },
    { law: 'Health care waste rules (demo)', requirement: 'Hazardous waste generator registration; manifests', accountability: 'Waste focal person', section_code: 'ENG' },
    { law: 'Citizen\'s Charter (demo)', requirement: 'Updated charter posted; client satisfaction report', accountability: 'ARTA focal person' },
  ];
  const oids = [];
  for (const o of ob) oids.push((await comp('POST', '/qms/registers/obligations', o)).id);
  const ev = [['F', 'LTO valid until next year (demo)'], ['P', 'Renewal requirements being completed (demo)'], ['F', 'License valid (demo)'], ['NC', 'DPO not yet registered (demo)'], ['F', 'Registration current (demo)']];
  for (let i = 0; i < ev.length; i++) await comp('POST', `/qms/registers/obligations/${oids[i]}/evaluations`, { status: ev[i][0], details: ev[i][1], evaluated_on: day(-2) });
  await comp('PATCH', `/qms/registers/obligations/${oids[1]}`, { catchup_resources: 'Inspection fee', catchup_department: 'Engineering', catchup_function: 'Engineering focal person',
    catchup_commit: day(30), catchup_status: 'Ongoing' });
  const lic = [
    { title: 'License to Operate (demo)', license_no: 'LTO-DEMO-1', agency: 'DOH', date_issued: day(-300), expiry_date: day(65), lead_months: 2, obligation_id: oids[0] },
    { title: 'Fire Safety Inspection Certificate (demo)', license_no: 'FSIC-DEMO-1', agency: 'BFP', section_code: 'ENG', date_issued: day(-340), expiry_date: day(25), obligation_id: oids[1] },
    { title: 'Clinical Laboratory License (demo)', license_no: 'LAB-DEMO-1', agency: 'DOH', section_code: 'LAB', date_issued: day(-200), expiry_date: day(165), obligation_id: oids[2],
      copy_holder: 'Laboratory office', copy_issued_on: day(-190) },
    { title: 'Hazardous Waste Generator ID (demo)', license_no: 'HW-DEMO-1', agency: 'DENR', section_code: 'ENG', date_issued: day(-800), obligation_id: oids[4] },
    { title: 'Pharmacy License to Operate (demo)', license_no: 'FDA-DEMO-1', agency: 'FDA', date_issued: day(-400), expiry_date: day(-5) },
  ];
  const lids = [];
  for (const l of lic) lids.push((await comp('POST', '/qms/registers/licenses', l)).id);
  await comp('POST', `/qms/registers/licenses/${lids[2]}/renew`, { license_no: 'LAB-DEMO-2', date_issued: day(-1), expiry_date: day(364) });
}

// Demo data for Phase 3 (all made up): one KPI list for this year, results entered by the section heads, and a few
// de-identified incidents logged by the demo PSO. demo.pso is the PSO and demo.coh the reader (PSC/ COH).
export async function seedPhase3(session, day) {
  const adm = await session('demo.admin');
  const qms = await session('demo.qms');
  await adm('PUT', '/settings/settings/QMS_INCIDENT_PSO', { value: 'demo.pso' });
  await adm('PUT', '/settings/settings/QMS_INCIDENT_READERS', { value: 'demo.coh' });
  const year = Number(day(0).slice(0, 4));

  // ---- KPIs (AO-12F01) ----
  const D = { care: 'Excellence in Healthcare Service Delivery', qps: 'Quality Management, Patient Safety and Clinical Governance',
    hr: 'Human Capital Development and Organizational Excellence', gov: 'Good Governance, Operational Efficiency and Financial Sustainability' };
  const kpis = [
    { direction: D.care, kpi: 'Laboratory results released within turnaround time (demo)', definition: 'Results released on time ÷ all results × 100', data_source: 'Laboratory logbook',
      unit: '%', section_code: 'LAB', owner_position: 'Chief Medical Technologist', better: 'Higher', target: 95, frequency: 'Monthly' },
    { direction: D.qps, kpi: 'Patient falls per 1,000 patient-days (demo)', definition: 'Falls ÷ patient-days × 1,000', data_source: 'Incident Log; census',
      unit: 'per 1,000', section_code: 'NUR', owner_position: 'Chief Nurse', better: 'Lower', target: 1, frequency: 'Quarterly' },
    { direction: D.qps, kpi: 'Compliance with hand hygiene (demo)', definition: 'Correct moments ÷ observed moments × 100', data_source: 'IPC audit',
      unit: '%', section_code: 'NUR', owner_position: 'IPC Nurse', better: 'Higher', target: 85, frequency: 'Quarterly' },
    { direction: D.care, kpi: 'Client satisfaction rating (demo)', definition: 'Satisfied and very satisfied ÷ respondents × 100', data_source: 'Client satisfaction survey',
      unit: '%', section_code: 'CQI', owner_position: 'QMS Coordinator', better: 'Higher', target: 90, frequency: 'Quarterly' },
    { direction: D.gov, kpi: 'Preventive maintenance done as scheduled (demo)', definition: 'PM done on time ÷ PM scheduled × 100', data_source: 'PM schedule',
      unit: '%', section_code: 'ENG', owner_position: 'Engineering focal person', better: 'Higher', target: 90, frequency: 'Quarterly' },
    { direction: D.hr, kpi: 'Staff who completed required training (demo)', definition: 'Staff trained ÷ staff required × 100', data_source: 'Training records',
      unit: '%', section_code: 'HRM', owner_position: 'HRMO', better: 'Higher', target: 80, frequency: 'Semestral' },
    { direction: D.care, kpi: 'OPD waiting time (demo)', definition: 'Median minutes from registration to consultation', data_source: 'OPD queue log',
      unit: 'minutes', owner_position: 'OPD Head', better: 'Lower', target: 60, frequency: 'Quarterly' },
  ];
  const kid = [];
  for (const k of kpis) kid.push((await qms('POST', '/qms/registers/kpis', { ...k, year })).id);
  await qms('POST', `/qms/registers/kpis/years/${year}/approve`, { approved_on: `${year}-01-20` });

  const lab = await session('demo.lab'), nur = await session('demo.nur'), eng = await session('demo.eng');
  await lab('PATCH', `/qms/registers/kpis/${kid[0]}`, { q1: 96.5, q2: 97, q3: 95.2 });
  await nur('PATCH', `/qms/registers/kpis/${kid[1]}`, { q1: 0.8, q2: 1.4, q3: 1.6,
    explanation: 'Two falls at night in the Medical Ward; bed rails not raised. Fall-risk tagging re-taught (demo).', system_cause: true });
  await nur('PATCH', `/qms/registers/kpis/${kid[2]}`, { q1: 88, q2: 86 });   // Q3 not yet entered
  await qms('PATCH', `/qms/registers/kpis/${kid[3]}`, { q1: 92, q2: 91, q3: 93 });
  await eng('PATCH', `/qms/registers/kpis/${kid[4]}`, { q1: 95, q2: 88, q3: 82,
    explanation: 'Spare parts arrived late; two PM visits moved to next month (demo).' });
  await qms('PATCH', `/qms/registers/kpis/${kid[6]}`, { q1: 55, q2: 58, q3: 52 });

  // ---- Incidents (AO-10F02): no names, short neutral descriptions ----
  const pso = await session('demo.pso');
  const inc = [
    { received_on: `${year}-01-14`, occurred_on: `${year}-01-13`, unit: 'Medical Ward', person: 'Patient', category: 'Patient fall', harm: 'Mild', severity: 2,
      description: 'Patient slipped on the way to the toilet at night (demo).', status: 'Closed', closed_on: `${year}-02-03`, disclosed: 'Yes', external: 'None' },
    { received_on: `${year}-03-02`, occurred_on: `${year}-03-01`, unit: 'Pharmacy', person: 'Patient', category: 'Medication/ IV fluid', harm: 'Near miss', severity: 1,
      description: 'Wrong strength dispensed; caught at the ward before giving (demo).', status: 'Closed', closed_on: `${year}-03-10`, disclosed: 'N/A', external: 'None' },
    { received_on: `${year}-05-19`, occurred_on: `${year}-05-18`, unit: 'Emergency Room', person: 'Personnel', category: 'Needlestick/ sharps injury', harm: 'Not applicable (non-patient)', severity: 2,
      description: 'Needlestick while recapping (demo).', status: 'Closed', closed_on: `${year}-06-02`, external: 'Surveillance' },
    { received_on: `${year}-07-08`, occurred_on: `${year}-07-07`, unit: 'Medical Ward', person: 'Patient', category: 'Patient fall', harm: 'Moderate', severity: 3,
      description: 'Fall from bed; bed rails down (demo).', status: 'Closed', closed_on: `${year}-07-20`, disclosed: 'Yes', external: 'None' },
    { received_on: `${year}-08-25`, occurred_on: `${year}-08-24`, unit: 'Delivery Room', person: 'Patient', category: 'Maternal/ newborn care', harm: 'Severe', severity: 4,
      description: 'Delayed referral of a high-risk delivery (demo).', status: 'Actions ongoing', disclosed: 'Yes', external: 'None' },
    { received_on: `${year}-09-30`, occurred_on: `${year}-09-30`, unit: 'Laboratory', person: 'Patient', category: 'Patient identification', harm: 'No harm', severity: 1,
      description: 'Specimen label did not match the request; recollected (demo).', status: 'Closed', closed_on: `${year}-10-06`, disclosed: 'Yes', external: 'None' },
    { received_on: day(-40), occurred_on: day(-41), unit: 'Pediatric Ward', person: 'Patient', category: 'Medication/ IV fluid', harm: 'Severe', severity: 4, sentinel: true,
      description: 'Ten-fold dose error of an IV medicine (demo).', status: 'Under review', disclosed: 'Yes', external: 'FDA' },
    { received_on: day(-4), occurred_on: day(-5), unit: 'Medical Ward', person: 'Patient', category: 'Patient fall', harm: 'Moderate', severity: 3,
      description: 'Fall while standing up without help (demo).', status: 'Open', disclosed: 'Yes', external: 'None' },
    { received_on: day(-3), occurred_on: day(-3), unit: 'Engineering', person: 'None', category: 'Utility (power/ water/ oxygen)', harm: 'Not applicable (non-patient)',
      description: 'Generator did not start during a power outage for 10 minutes (demo).', status: 'Open' },
  ];
  const iid = [];
  for (const i of inc) iid.push((await pso('POST', '/qms/registers/incidents', i)).id);
  const sir = await qms('POST', '/qms/actions', { kind: 'SIR', sir_no: `${year}-005`, source: 'Incident', source_ref: 'Incident Log (demo)', classification: 'Major',
    title: `Follow-up of IR-${year}-005`, section_code: 'NUR', detected_on: `${year}-08-26`, issued_on: `${year}-08-27` });
  const a = await qms('GET', `/qms/actions/${sir.id}`);
  await pso('POST', `/qms/registers/incidents/${iid[4]}/link-sir`, { ref_no: a.ref_no });
}

// Demo data for Phase 4 (all made up): calibration master list with history, and the provider register with evaluations.
// demo.eng is the Engineering focal person; demo.comp (already) the Compliance Focal Person.
export async function seedPhase4(session, day) {
  const adm = await session('demo.admin');
  await adm('PUT', '/settings/settings/QMS_CALIBRATION_FOCAL', { value: 'demo.eng' });
  const eng = await session('demo.eng'), lab = await session('demo.lab'), nur = await session('demo.nur'), comp = await session('demo.comp');
  const qms = await session('demo.qms');
  const m = n => { const d = new Date(day(0)); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };

  // ---- Calibration (AO-14F01) ----
  const E = (equipment_no, equipment, location, section_code, interval_months, extra = {}) =>
    ({ equipment_no, equipment, location, section_code, interval_months, clinical_use: 'Y', check_type: 'Calibration', ...extra });
  const items = [
    E('ER-BP-01', 'Sphygmomanometer, aneroid (demo)', 'Emergency Room', 'NUR', 12, { brand_model: 'Demo BP-200', serial_no: 'D-1001' }),
    E('ER-THM-01', 'Digital thermometer (demo)', 'Emergency Room', 'NUR', 12, { check_type: 'Verification' }),
    E('WARD-SC-01', 'Adult weighing scale (demo)', 'Medical Ward', 'NUR', 12, { check_type: 'Verification' }),
    E('LAB-CHEM-01', 'Chemistry analyzer (demo)', 'Laboratory', 'LAB', 6, { brand_model: 'Demo CA-5', serial_no: 'D-2001' }),
    E('LAB-PIP-01', 'Micropipette 100-1000 uL (demo)', 'Laboratory', 'LAB', 12),
    E('LAB-REF-01', 'Reagent refrigerator thermometer (demo)', 'Laboratory', 'LAB', 12, { check_type: 'Verification' }),
    E('PHA-REF-01', 'Vaccine refrigerator data logger (demo)', 'Pharmacy', 'ENG', 12),
    E('OR-DEF-01', 'Defibrillator (demo)', 'Operating Room', 'ENG', 12, { brand_model: 'Demo DF-3' }),
  ];
  const id = {};
  for (const it of items) id[it.equipment_no] = (await eng('POST', '/qms/registers/equipment', it)).id;
  const rec = (who, no, b) => who('POST', `/qms/registers/equipment/${id[no]}/calibrations`, b);
  await rec(nur, 'ER-BP-01', { done_on: day(-345), result: 'Within limits', provider: 'Demo calibration lab', certificate_no: 'DCL-0412' });   // due within 30 days
  await rec(nur, 'ER-THM-01', { done_on: m(-3), result: 'Within limits', provider: 'Reference thermometer check' });
  await rec(nur, 'WARD-SC-01', { done_on: m(-14), result: 'Within limits', provider: 'Standard weights check' });                  // overdue
  await rec(lab, 'LAB-CHEM-01', { done_on: m(-8), result: 'Within limits', provider: 'Demo service agent', certificate_no: 'DSA-77' });
  await rec(lab, 'LAB-CHEM-01', { done_on: m(-2), result: 'Adjusted, within limits', provider: 'Demo service agent', certificate_no: 'DSA-91' });
  await rec(lab, 'LAB-PIP-01', { done_on: day(-6), result: 'Out of calibration', provider: 'Demo calibration lab', certificate_no: 'DCL-0533',
    action: 'Tagged Do Not Use and removed. Volumes of the last 2 weeks checked against the backup pipette; 3 results repeated (demo).', patients_may_be_affected: true });
  await rec(eng, 'PHA-REF-01', { done_on: m(-5), result: 'Within limits', provider: 'Demo calibration lab', certificate_no: 'DCL-0300' });
  await rec(eng, 'OR-DEF-01', { done_on: day(-2), result: 'Out of calibration', provider: 'Demo biomedical service' });   // action not yet written
  // LAB-REF-01 has no record yet

  // ---- Providers (AO-13F01) ----
  const P = (name, product_service, section_code, end_user_unit, critical, extra = {}) =>
    ({ name, product_service, section_code, end_user_unit, critical, reg_docs_valid: 'Y', ...extra });
  const provs = [
    P('Demo Medical Supply Co.', 'Medical supplies (syringes, IV sets)', 'NUR', 'Nursing Service', true, { contract_no: 'PO 2026-118', contract_end: day(20) }),
    P('Demo Pharma Distributor', 'Medicines (essential list)', 'NUR', 'Pharmacy', true, { contract_no: 'PO 2026-102' }),
    P('Demo Reference Laboratory', 'Send-out laboratory tests', 'LAB', 'Laboratory', true, { contract_no: 'MOA 2026-04', contract_end: m(8) }),
    P('Demo Calibration Laboratory', 'Calibration of measuring equipment (ISO/IEC 17025)', 'ENG', 'Engineering', true, { contract_no: 'PO 2026-077' }),
    P('Demo Waste Hauler', 'Health care waste transport and treatment', 'ENG', 'Engineering', true, { reg_docs_valid: 'N', remarks: 'DENR permit renewal pending (demo)' }),
    P('Demo Office Supplies', 'Office supplies', null, 'Administrative Office', false, { registered_on: m(-13) }),
  ];
  const pid = [];
  for (const p of provs) pid.push((await comp('POST', '/qms/registers/providers', p)).id);
  const ev = (who, i, period, evaluated_on, s, problems = '') => who('POST', `/qms/registers/providers/${pid[i]}/evaluations`,
    { period, evaluated_on, quality: s[0], timeliness: s[1], documents: s[2], responsiveness: s[3], safety: s[4], problems });
  await ev(nur, 0, 'Delivery of PO 2026-118 (part 1)', m(-2), [3, 3, 3, 3, 3]);
  await ev(nur, 0, 'Delivery of PO 2026-118 (part 2)', day(-10), [1, 2, 3, 2, 3], '2 boxes of IV sets rejected: damaged packaging (demo)');
  await ev(nur, 1, '3rd Quarter 2026', day(-80), [3, 2, 3, 3, 3]);
  await ev(lab, 2, '3rd Quarter 2026', day(-75), [3, 3, 2, 3, 3]);
  await ev(eng, 3, 'Annual 2026', day(-30), [3, 3, 3, 3, 3]);
  await ev(eng, 4, '3rd Quarter 2026', day(-60), [2, 1, 1, 2, 2], 'Manifests late; permit copy expired (demo)');
  const sir = await qms('POST', '/qms/actions', { kind: 'SIR', source: 'Provider performance', source_ref: 'AO-13F01 Demo Waste Hauler', classification: 'Minor',
    title: 'Provider rated Not acceptable: Demo Waste Hauler', section_code: 'ENG', detected_on: day(-60) });
  const p4 = await comp('GET', `/qms/registers/providers/${pid[4]}`);
  await qms('POST', `/qms/registers/evaluations/${p4.evaluations[0].id}/link-sir`, { action_id: sir.id });
}

/** Phase 5 demo: audit findings (AO-08F06) and the competence matrix (AO-15F01). Made-up people only. */
export async function seedPhase5(session, day) {
  const adm = await session('demo.admin');
  await adm('PUT', '/settings/settings/QMS_AUDITORS', { value: 'demo.audit|demo.eng' });
  const aud = await session('demo.audit'), eng = await session('demo.eng'), lab = await session('demo.lab'), nur = await session('demo.nur');
  const qms = await session('demo.qms'), hr = await session('demo.hr');
  const year = day(0).slice(0, 4);

  // ---- Audit findings (one audit cycle about 6 weeks ago) ----
  const A = { audit_title: `IQA ${year} 2nd cycle (demo)`, audit_date: day(-42) };
  const F = (who, b) => who('POST', '/qms/registers/findings', { ...A, ...b });
  const f = [];
  f.push(await F(aud, { auditors: 'Demo auditors A and B', type: 'MiNC', clause: '7.1', area: 'Laboratory', section_code: 'LAB',
    statement: 'Two of five calibration records for pipettes were not signed by the reviewer (AO-14 Step 6) (demo).',
    action_taken: 'Records signed; reviewer signature added to the checklist', target_date: day(-20) }));
  f.push(await F(aud, { auditors: 'Demo auditors A and B', type: 'OB', clause: '7.5', area: 'Laboratory', section_code: 'LAB',
    statement: 'Old revision of the specimen rejection form still kept at the reception desk (demo).' }));
  f.push(await F(aud, { auditors: 'Demo auditors A and B', type: 'PO', clause: '9.1', area: 'Laboratory', section_code: 'LAB',
    statement: 'Daily internal quality control charts are complete and reviewed every week (demo).' }));
  f.push(await F(eng, { auditors: 'Demo auditors C and D', type: 'MaNC', clause: '8.5', area: 'Nursing Service', section_code: 'NUR',
    statement: 'Patient identification (2 identifiers) not done before medication in 4 of 10 observed administrations (demo).',
    action_taken: 'Re-orientation on patient identification; weekly spot checks by the head nurse', target_date: day(-7) }));
  f.push(await F(eng, { auditors: 'Demo auditors C and D', type: 'MiNC', clause: '7.2', area: 'Emergency Room', section_code: 'NUR',
    statement: 'BLS certificates of 2 ER nurses had expired with no refresher scheduled (demo).',
    action_taken: 'BLS refresher booked with the provincial training team', target_date: day(21) }));
  f.push(await F(aud, { auditors: 'Demo auditors A and B', type: 'OFI', clause: '6.1', area: 'Pharmacy', section_code: 'PHA',
    statement: 'Stock-out risk of emergency drugs could be added to the ROA Register (demo).' }));
  f.push(await F(eng, { auditors: 'Demo auditors C and D', type: 'OB', clause: '7.5', area: 'HRMU', section_code: 'HRM',
    statement: 'Training attendance sheets not filed in the 201 files within the month (demo).', action_taken: 'Monthly filing schedule set', target_date: day(-15) }));
  f.push(await F(aud, { auditors: 'Demo auditors A and B', type: 'MiNC', clause: '10.2', area: 'Housekeeping and Waste Management', section_code: 'GSU',
    statement: 'Waste segregation SIR from the last audit closed without an effectiveness check (demo).', action_taken: 'Effectiveness check done', target_date: day(-25) }));
  // Completed and verified; one escalated; the major NC gets its SIR
  await eng('POST', `/qms/registers/findings/${f[0].id}/verify`, { status: 'C', remarks: 'Records checked (demo)' });
  await eng('POST', `/qms/registers/findings/${f[7].id}/verify`, { status: 'C' });
  await aud('POST', `/qms/registers/findings/${f[6].id}/verify`, { status: 'E', remarks: 'Raised to the AO (demo)' });
  const sir = await qms('POST', '/qms/actions', { kind: 'SIR', source: 'Internal audit', source_ref: `${f[3].finding_no} (AO-08F06)`, classification: 'Major',
    title: 'Patient identification not done before medication (demo)', section_code: 'NUR', detected_on: A.audit_date });
  await aud('POST', `/qms/registers/findings/${f[3].id}/link-sir`, { action_id: sir.id });
  // Last year's cycle, for the area scores
  await F(aud, { audit_title: `IQA ${Number(year) - 1} (demo)`, audit_date: `${Number(year) - 1}-09-15`, auditors: 'Demo auditors A and B', type: 'MiNC', clause: '7.5',
    area: 'Laboratory', section_code: 'LAB', statement: 'Uncontrolled copy of a work instruction at the bench (demo).', action_taken: 'Removed', target_date: `${Number(year) - 1}-10-15` })
    .then(x => aud('POST', `/qms/registers/findings/${x.id}/verify`, { status: 'C' }).catch(() => eng('POST', `/qms/registers/findings/${x.id}/verify`, { status: 'C' })));

  // ---- Competence matrix: position requirements, then the staff list pasted by HRMU, then assessments ----
  const R = (who, b) => who('POST', '/qms/registers/competence/requirements', b);
  await R(lab, { position: 'Medical Technologist I', section_code: 'LAB', education: 'BS Medical Technology', license: 'PRC Medical Technologist', training: 'Lab biosafety; QC orientation',
    critical: 'Specimen identification; critical value reporting', refresh_months: 24, experience: 'None required', last_reviewed: day(-90) });
  await R(nur, { position: 'Nurse I', section_code: 'NUR', education: 'BS Nursing', license: 'PRC Nurse', training: 'Ward orientation; IV therapy', critical: 'BLS; IPC practices; safe medication practices',
    refresh_months: 24, experience: 'None required', last_reviewed: day(-400) });
  await R(hr, { position: 'Nurse II', section_code: 'NUR', education: 'BS Nursing', license: 'PRC Nurse', training: 'Triage training', critical: 'BLS; ACLS', refresh_months: 24,
    experience: '1 year relevant experience', last_reviewed: day(-60) });
  const rows = [
    ['D-1001', 'Demo Medtech Uno', 'Medical Technologist I', 'LAB', day(400)], ['D-1002', 'Demo Medtech Dos', 'Medical Technologist I', 'LAB', day(45)],
    ['D-1003', 'Demo Medtech Tres', 'Medical Technologist I', 'LAB', day(700)], ['D-1004', 'Demo Lab Aide', 'Laboratory Aide', 'LAB', ''],
    ['D-2001', 'Demo Nurse Alpha', 'Nurse I', 'NUR', day(-12)], ['D-2002', 'Demo Nurse Bravo', 'Nurse I', 'NUR', day(500)],
    ['D-2003', 'Demo Nurse Charlie', 'Nurse II', 'NUR', day(80)], ['D-2004', 'Demo Nurse Delta', 'Nurse I', 'NUR', day(300)],
    ['D-2005', 'Demo Nursing Attendant', 'Nursing Attendant I', 'NUR', ''], ['D-3001', 'Demo Radtech One', 'Radiologic Technologist I', 'RAD', day(250)],
    ['D-4001', 'Demo Pharmacist One', 'Pharmacist I', 'PHA', day(20)], ['D-5001', 'Demo Clerk One', 'Administrative Aide IV', 'HRM', ''],
  ];
  const us = d => (d ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}` : '');
  const text = ['Employee No.\tName\tPosition\tSection\tLicense expiry', ...rows.map(r => [...r.slice(0, 4), us(r[4])].join('\t'))].join('\n');
  await hr('POST', '/qms/registers/competence/staff-list/apply', { text });
  const list = await hr('GET', '/qms/registers/competence');
  const pid = Object.fromEntries(list.rows.map(p => [p.employee_no, p.id]));
  const P = (who, no, b) => who('PATCH', `/qms/registers/competence/personnel/${pid[no]}`, b);
  // HRMU: orientation and awareness dates
  const dates = { 'D-1001': [day(-700), day(-200)], 'D-1002': [day(-300), ''], 'D-1003': [day(-500), day(-380)], 'D-2001': [day(-900), day(-100)], 'D-2002': [day(-200), ''],
    'D-2003': [day(-1000), day(-30)], 'D-2004': [day(-60), ''], 'D-3001': [day(-400), ''], 'D-4001': [day(-120), ''] };
  for (const [no, [o, r]] of Object.entries(dates)) await P(hr, no, { oriented_on: o, ...(r ? { refresher_on: r } : {}) });
  // Section heads assess their own staff
  const ok = { meets_education: 'Y', meets_training: 'Y', meets_experience: 'Y', critical_current: 'Y' };
  for (const no of ['D-1001', 'D-1003', 'D-1004']) await P(lab, no, ok);
  await P(lab, 'D-1002', { ...ok, meets_training: 'N', gap_description: 'No QC orientation yet (demo)', action: 'QC orientation with the chief medtech', target_date: day(14) });
  for (const no of ['D-2002', 'D-2003']) await P(nur, no, ok);
  await P(nur, 'D-2001', { ...ok, gap_description: 'PRC license expired (demo)', action: 'Renewal filed; off clinical duty until renewed', target_date: day(10) });
  await P(nur, 'D-2004', { ...ok, critical_current: 'N', gap_description: 'BLS certificate expired (demo)', action: 'BLS refresher', target_date: day(-110) });
  await P(nur, 'D-2005', { ...ok, meets_training: 'N', gap_description: 'No IPC orientation (demo)', action: 'IPC orientation', target_date: day(-40),
    effectiveness: 'Competent', checked_on: day(-5) });
}
