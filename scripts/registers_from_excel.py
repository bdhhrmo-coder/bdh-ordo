"""Read the approved QMS Excel registers into one JSON file for the BDH Ordo importer.

  BDH-ADM-AO-03F03 Risks and Opportunities Register Rev 1 (.xlsx)  -> "roa" rows (Register sheet, row 10 on)
  BDH-ADM-AO-04F01 Master List of Compliance Obligations Rev 1 (.xlsx) -> "obligations" rows (row 5 on)

Usage:  python3 scripts/registers_from_excel.py <F03.xlsx> <F01.xlsx> registers.json
Then:   cd server && npm run import-registers -- ../registers.json --as <username>          (preview, writes nothing)
        cd server && npm run import-registers -- ../registers.json --as <username> --apply  (import)
Needs:  pip install openpyxl
Only typed (manual-entry) columns are read; calculated columns (RS, ratings, OS, flags) are recalculated by Ordo.
Rows without an RO number, or with no issue, risk or opportunity, are skipped (empty numbered rows, signature block).
"""
import datetime, json, sys
import openpyxl

roa_path, f01_path, out = sys.argv[1], sys.argv[2], sys.argv[3]

ROA_COLS = {  # F03 Rev 1 column -> field
    'A': 'ref_no', 'B': 'validation', 'C': 'source', 'D': 'unit', 'E': 'issue', 'F': 'comp_status', 'G': 'existing_controls',
    'H': 'risk_type', 'I': 'causal_factors', 'J': 'risk_desc', 'K': 'occ', 'L': 'sev', 'M': 'ctl', 'P': 'basis', 'Q': 'coh_reported_on',
    'R': 'rtap', 'S': 'r_occ', 'T': 'r_sev', 'U': 'r_ctl', 'X': 'contingency', 'Y': 'risk_owner', 'Z': 'rtap_target', 'AA': 'rtap_status',
    'AB': 'rtap_done_on', 'AC': 'rtap_effect', 'AE': 'opp_desc', 'AR': 'opp_decision', 'AS': 'opp_plan', 'AT': 'opp_owner',
    'AU': 'opp_target', 'AV': 'opp_status', 'AW': 'opp_done_on', 'AX': 'opp_result', 'AY': 'remarks',
}
OPP_COLS = ['AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AO']
PLACEHOLDER = '[To be filled by Risk Owner]'  # Excel prompt text, not data

def val(v):
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.isoformat()[:10]
    if isinstance(v, str):
        v = v.strip()
        return None if v in ('', PLACEHOLDER) else v
    return v

ws = openpyxl.load_workbook(roa_path, data_only=True)['Register']
assert 'RISKS AND OPPORTUNITIES REGISTER' in str(ws['G2'].value), 'Not an F03 register (G2)'
assert ws['A9'].value == 'Ref. No.' and ws['AE9'].value.startswith('Description of Opportunity'), 'Unexpected F03 columns (row 9)'
roa = []
for r in range(10, ws.max_row + 1):
    row = {f: val(ws[f'{c}{r}'].value) for c, f in ROA_COLS.items()}
    if not str(row['ref_no'] or '').startswith('RO-') or not (row['issue'] or row['risk_desc'] or row['opp_desc']):
        continue  # empty numbered rows and the signature block under the table
    scores = [val(ws[f'{c}{r}'].value) for c in OPP_COLS]
    row['opp_scores'] = scores if any(s is not None for s in scores) else None
    row['excel_row'] = r
    roa.append({k: v for k, v in row.items() if v is not None})

ws = openpyxl.load_workbook(f01_path, data_only=True).active
assert str(ws['A4'].value).startswith('LAWS') and str(ws['D4'].value).startswith('F,P,NC'), 'Not an F01 master list (row 4)'
obligations = []
for r in range(5, ws.max_row + 1):
    law = val(ws[f'A{r}'].value)
    if not law or str(law).startswith('Legend'):
        continue
    obligations.append({k: v for k, v in {
        'seq': len(obligations) + 1, 'law': law, 'requirement': val(ws[f'B{r}'].value), 'accountability': val(ws[f'C{r}'].value),
        'status': val(ws[f'D{r}'].value), 'details': val(ws[f'E{r}'].value), 'remarks': val(ws[f'F{r}'].value), 'excel_row': r,
    }.items() if v is not None})

json.dump({'made_from': [roa_path.split('/')[-1], f01_path.split('/')[-1]], 'made_on': datetime.date.today().isoformat(),
           'roa': roa, 'obligations': obligations}, open(out, 'w'), indent=1, ensure_ascii=False)
print(f'{len(roa)} ROA entries and {len(obligations)} compliance obligations written to {out}')
