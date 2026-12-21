"""Build test/fixtures/kpi_excel_cases.json and incident_excel_cases.json: test inputs typed into copies of the
approved BDH-ADM-AO-12F01 Rev 0 and BDH-ADM-AO-10F02 Rev 0 workbooks, recalculated by LibreOffice, with the
Excel's own results. The JS tests (test/p3calc.test.js) check that src/kpi.js and src/incidents.js agree.

Usage (needs openpyxl and LibreOffice):
  python3 test/fixtures/make_p3_cases.py "<AO-12F01 Rev 0.xlsx>" "<AO-10F02 Rev 0.xlsx>" test/fixtures
All test data are made up.
"""
import datetime, json, os, shutil, subprocess, sys, tempfile
import openpyxl

kpi_src, inc_src, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
today = datetime.date.today()
d = lambda n: today + datetime.timedelta(days=n)
tmp = tempfile.mkdtemp()

def recalc(path):
    subprocess.run(['soffice', '--headless', '--calc', '--convert-to', 'xlsx', '--outdir', os.path.join(tmp, 'out'), path], check=True, capture_output=True)
    return openpyxl.load_workbook(os.path.join(tmp, 'out', os.path.basename(path)), data_only=True)
iso = lambda v: v.isoformat()[:10] if isinstance(v, (datetime.date, datetime.datetime)) else v
blank = lambda v: None if v in (None, '') else v

# ---------------- KPI (F01): columns C kpi, H better, I target, K-N Q1-Q4 -> O, P, Q, R ----------------
K = 'Sample KPI'
kpi_cases = [
    dict(C=None), dict(C=K, H='Higher', I=90), dict(C=K, H='Higher', K=88),
    dict(C=K, H='Higher', I=90, K=88), dict(C=K, H='Higher', I=90, K=90), dict(C=K, H='Higher', I=90, K=88, L=93),
    dict(C=K, H='Higher', I=90, K=95, L=85), dict(C=K, H='Higher', I=90, K=85, L=86), dict(C=K, H='Higher', I=90, K=85, L=95, M=80),
    dict(C=K, H='Lower', I=5, K=4), dict(C=K, H='Lower', I=5, K=6), dict(C=K, H='Lower', I=5, K=6, L=7, N=8),
    dict(C=K, H='Lower', I=5, K=5), dict(C=K, H='Higher', I=90, M=70), dict(C=K, H='Higher', I=90, K=89, L=88, M=87, N=86),
    dict(C=K, H='Higher', I=0, K=0), dict(C=K, H='Lower', I=0, K=1, N=0),
]
work = os.path.join(tmp, 'kpi.xlsx'); shutil.copy(kpi_src, work)
wb = openpyxl.load_workbook(work); ws = wb['KPI Monitoring']
for r in range(8, 108):
    for col in 'BCDEFGHIJKLMNS': ws[f'{col}{r}'] = None
for i, c in enumerate(kpi_cases):
    for col, v in c.items():
        if v is not None: ws[f'{col}{8 + i}'] = v
wb.save(work)
res = recalc(work)['KPI Monitoring']
out = []
for i, c in enumerate(kpi_cases):
    r = 8 + i
    out.append({'input': c, 'excel': {'latest': blank(res[f'O{r}'].value), 'status': blank(res[f'P{r}'].value),
                'quartersBelow': blank(res[f'Q{r}'].value), 'trend': blank(res[f'R{r}'].value)}})
json.dump({'source': os.path.basename(kpi_src), 'cases': out}, open(os.path.join(outdir, 'kpi_excel_cases.json'), 'w'), indent=1)
print(len(out), 'KPI cases')

# ---------------- Incidents (F02): B received, C occurred, E person, F category, H harm, I severity, J sentinel,
# M SIR no., P status, Q closed -> K, L, R, S; Summary for this year ----------------
y = today.year
D = lambda m, dd: datetime.date(y, m, dd)
inc_cases = [
    dict(B=d(-3), C=d(-3), E='Patient', F='Patient fall', H='Mild', I=2, J='No', P='Open'),
    dict(B=d(-40), C=d(-41), E='Patient', F='Medication/ IV fluid', H='Severe', I=4, J='No', P='Under review'),
    dict(B=d(-40), C=d(-41), E='Patient', F='Medication/ IV fluid', H='Severe', I=4, J='No', M='S-1', P='Actions ongoing'),
    dict(B=d(-20), C=d(-20), E='Patient', F='Treatment/ procedure', H='Moderate', I=3, J='No', P='Open'),
    dict(B=d(-20), C=d(-20), E='Patient', F='Treatment/ procedure', H='Moderate', I=3, J='No', P='Closed', Q=d(-5)),
    dict(B=d(-2), C=d(-2), E='Personnel', F='Needlestick/ sharps injury', H='Not applicable (non-patient)', I=1, J='No', P='Open'),
    dict(B=d(-10), C=d(-10), E='Patient', F='Patient identification', H='Near miss', J='Yes', P='Open'),
    dict(B=d(-10), C=d(-10), E='None', F='Utility (power/ water/ oxygen)', H='Not applicable (non-patient)', P='Open'),
    dict(B=d(-1), C=d(-1), E='Patient', F='Patient fall', H='Death', I=5, J='Yes', M='S-2', P='Closed'),
    dict(B=D(1, 5), C=D(1, 4), E='Patient', F='Patient fall', H='Mild', I=2, J='No', P='Closed', Q=D(1, 20)),
    dict(B=D(3, 2), C=D(2, 27), E='Visitor/ watcher', F='Violence/ aggression', H='Moderate', I=3, J='No', P='Closed', Q=D(3, 9)),
    dict(B=D(7, 1), C=D(6, 30), E='Patient', F='Medication/ IV fluid', H='No harm', I=1, J='No', P='Closed', Q=D(7, 2)),
]
work = os.path.join(tmp, 'inc.xlsx'); shutil.copy(inc_src, work)
wb = openpyxl.load_workbook(work); ws = wb['Incident Log']
for i, c in enumerate(inc_cases):
    for col, v in c.items():
        if v is not None: ws[f'{col}{8 + i}'] = v
wb['Summary']['C2'] = y
wb.save(work)
wb2 = recalc(work); res = wb2['Incident Log']; sm = wb2['Summary']
out = []
for i, c in enumerate(inc_cases):
    r = 8 + i
    flags = (res[f'S{r}'].value or '').replace('• ', '|').strip('| ').split('|')
    out.append({'input': {k: iso(v) for k, v in c.items()}, 'excel': {'reviewLevel': blank(res[f'K{r}'].value), 'reviewDue': iso(blank(res[f'L{r}'].value)),
                'daysOpen': blank(res[f'R{r}'].value), 'flags': [f.strip().capitalize() if f.strip().isupper() else f.strip() for f in flags if f.strip()]}})
def row_months(r): return [int(sm.cell(r, c).value or 0) for c in range(3, 15)]
summary = {'byCategory': {sm[f'B{r}'].value: row_months(r) for r in range(5, 25)}, 'byHarm': {sm[f'B{r}'].value: row_months(r) for r in range(28, 35)},
           'byPerson': {sm[f'B{r}'].value: row_months(r) for r in range(38, 43)},
           'status': {'open': sm['C46'].value, 'reviewOverdue': sm['C47'].value, 'sentinel': sm['C48'].value, 'rca': sm['C49'].value}}
json.dump({'today': today.isoformat(), 'year': y, 'source': os.path.basename(inc_src), 'cases': out, 'summary': summary},
          open(os.path.join(outdir, 'incident_excel_cases.json'), 'w'), indent=1)
print(len(out), 'incident cases')
