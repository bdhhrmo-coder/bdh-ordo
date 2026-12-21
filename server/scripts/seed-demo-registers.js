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
