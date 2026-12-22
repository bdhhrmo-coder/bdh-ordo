"""Build test/fixtures/calibration_excel_cases.json and provider_excel_cases.json: test inputs typed into copies of the
approved BDH-ADM-AO-14F01 Rev 0 and BDH-ADM-AO-13F01 Rev 0 workbooks, recalculated by LibreOffice, with the Excel's
own results. The JS tests (test/p4calc.test.js) check that src/calibration.js and src/providers.js agree.

Usage (needs openpyxl and LibreOffice):
  python3 test/fixtures/make_p4_cases.py "<AO-14F01 Rev 0.xlsx>" "<AO-13F01 Rev 0.xlsx>" test/fixtures
All test data are made up. The calibration status uses TODAY(): the fixture records the date it was made (asOf).
"""
import datetime, json, os, shutil, subprocess, sys, tempfile
import openpyxl

cal_src, prov_src, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
today = datetime.date.today()
d = lambda n: today + datetime.timedelta(days=n)
tmp = tempfile.mkdtemp()

def recalc(path):
    subprocess.run(['soffice', '--headless', '--calc', '--convert-to', 'xlsx', '--outdir', os.path.join(tmp, 'out'), path], check=True, capture_output=True)
    return openpyxl.load_workbook(os.path.join(tmp, 'out', os.path.basename(path)), data_only=True)
iso = lambda v: v.isoformat()[:10] if isinstance(v, (datetime.date, datetime.datetime)) else v
blank = lambda v: None if v in (None, '') else v

def month_back(n, day=None):
    y, m = today.year, today.month - n
    while m < 1: m += 12; y -= 1
    return datetime.date(y, m, day or min(today.day, 28))

# ---------------- Calibration (F01): B equipment, H interval, I last, L result -> J next due, K status ----------------
E = 'Sample scale'
cal_cases = [
    dict(B=None), dict(B=E), dict(B=E, H=12), dict(B=E, I=d(-30)),
    dict(B=E, H=12, I=d(-30)), dict(B=E, H=12, I=month_back(12, 1)), dict(B=E, H=12, I=d(-400)),
    dict(B=E, H=6, I=d(-170)), dict(B=E, H=6, I=d(-150)), dict(B=E, H=12, I=d(-30), L='Out of calibration'),
    dict(B=E, H=12, I=d(-30), L='Adjusted, within limits'), dict(B=E, L='Out of calibration'), dict(B=E, H=1, I=datetime.date(2026, 1, 31)),
    dict(B=E, H=3, I=d(-62)), dict(B=E, H=12, I=today - datetime.timedelta(days=365) + datetime.timedelta(days=30)),
]
work = os.path.join(tmp, 'cal.xlsx'); shutil.copy(cal_src, work)
wb = openpyxl.load_workbook(work); ws = wb['Calibration Master List']
for r in range(8, 508):
    for col in 'ABCDEFGHILMNOP': ws[f'{col}{r}'] = None
for i, c in enumerate(cal_cases):
    for col, v in c.items():
        if v is not None: ws[f'{col}{8 + i}'] = v
wb.save(work)
rs = recalc(work)['Calibration Master List']
out = []
for i, c in enumerate(cal_cases):
    r = 8 + i
    out.append(dict(input={k: iso(v) for k, v in c.items() if v is not None}, excel=dict(nextDue=iso(blank(rs[f'J{r}'].value)), status=blank(rs[f'K{r}'].value))))
head = dict(calibrated=rs['J5'].value, dueOverdueDoNotUse=rs['L5'].value, pct=rs['N5'].value)
json.dump(dict(asOf=today.isoformat(), cases=out, header=head), open(os.path.join(outdir, 'calibration_excel_cases.json'), 'w'), indent=1)

# ---------------- Providers (F01): B name, E critical, J-N scores -> O total, P rating, Q next evaluation ----------------
P = 'Sample provider'
prov_cases = [
    dict(B=None), dict(B=P), dict(B=P, E='Y'), dict(B=P, E='N', J=3, K=3, L=3, M=3, N=3), dict(B=P, J=3, K=3, L=3, M=2, N=2),
    dict(B=P, J=3, K=2, L=2, M=2, N=3), dict(B=P, J=2, K=2, L=2, M=2, N=2), dict(B=P, J=2, K=2, L=1, M=2, N=1),
    dict(B=P, J=1, K=3, L=3, M=3, N=3), dict(B=P, J=1, K=2, L=2, M=2, N=1), dict(B=P, J=1, K=1, L=1, M=1, N=1),
    dict(B=P, J=3, K=3, L=3, M=3), dict(B=P, E='Y', J=1, K=1, L=2, M=2, N=2), dict(B=P, J=2, K=3, L=3, M=3, N=2),
]
work = os.path.join(tmp, 'prov.xlsx'); shutil.copy(prov_src, work)
wb = openpyxl.load_workbook(work); ws = wb['Provider Register']
for r in range(8, 208):
    for col in 'BCDEFGHIJKLMNRS': ws[f'{col}{r}'] = None
for i, c in enumerate(prov_cases):
    for col, v in c.items():
        if v is not None: ws[f'{col}{8 + i}'] = v
wb.save(work)
rs = recalc(work)['Provider Register']
out = []
for i, c in enumerate(prov_cases):
    r = 8 + i
    t = blank(rs[f'O{r}'].value)
    out.append(dict(input=c, excel=dict(total=int(t) if t is not None else None, rating=blank(rs[f'P{r}'].value), next=blank(rs[f'Q{r}'].value))))
head = dict(acceptable=rs['G5'].value, improve=rs['I5'].value, notAcceptable=rs['K5'].value)
json.dump(dict(cases=out, header=head), open(os.path.join(outdir, 'provider_excel_cases.json'), 'w'), indent=1)
print('ok', len(cal_cases), len(prov_cases))
