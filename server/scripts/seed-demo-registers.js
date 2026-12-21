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
