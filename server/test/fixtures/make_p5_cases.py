"""Build test/fixtures/audit_findings_excel_cases.json and competence_excel_cases.json: test inputs typed into copies of
the approved BDH-ADM-AO-08F06 Rev 1 and BDH-ADM-AO-15F01 Rev 0 workbooks, recalculated by LibreOffice, with the Excel's
own results. The JS tests (test/p5calc.test.js) check that src/auditFindings.js and src/competence.js agree.

Usage (needs openpyxl and LibreOffice):
  python3 test/fixtures/make_p5_cases.py "<AO-08F06 Rev 1.xlsx>" "<AO-15F01 Rev 0.xlsx>" test/fixtures
All test data are made up. The license status uses TODAY(): the fixture records the date it was made (asOf).
"""
import datetime, json, os, shutil, subprocess, sys, tempfile
import openpyxl

f06_src, f01_src, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
today = datetime.date.today()
d = lambda n: today + datetime.timedelta(days=n)
tmp = tempfile.mkdtemp()

def recalc(path):
    subprocess.run(['soffice', '--headless', '--calc', '--convert-to', 'xlsx', '--outdir', os.path.join(tmp, 'out'), path], check=True, capture_output=True)
    return openpyxl.load_workbook(os.path.join(tmp, 'out', os.path.basename(path)), data_only=True)
iso = lambda v: v.isoformat()[:10] if isinstance(v, (datetime.date, datetime.datetime)) else v
blank = lambda v: None if v in (None, '') else v

# ---------------- F06: C type, D clause, E area -> Summary counts (PO excluded) ----------------
f06_cases = [
    ('MaNC', '7.5', 'Laboratory'), ('MiNC', '7.5', 'Laboratory'), ('PO', '7.5', 'Laboratory'), ('OB', '8.5', 'Nursing Service'),
    ('OFI', '9.1', 'Pharmacy'), ('MiNC', '4.1', 'Top Management'), ('MiNC', '10.3', 'Information Technology'),
    ('OB', '7.5', 'Laboratory'), ('PO', '9.2', 'HRMU'), ('MaNC', '8.5', 'Emergency Room'), ('MiNC', '8.5', 'Emergency Room'),
    ('OFI', '6.1', 'QMS/ CQIC/ Document Control'), ('MiNC', '8.3', 'Laboratory'), ('MiNC', '7.1', 'Not an area'),
    ('OB', '7.1', 'Housekeeping and Waste Management'), (None, '7.1', 'Dietary'),
]
work = os.path.join(tmp, 'f06.xlsx'); shutil.copy(f06_src, work)
wb = openpyxl.load_workbook(work); ws = wb['Monitoring']
for i, (t, c, a) in enumerate(f06_cases):
    r = 6 + i
    ws[f'B{r}'] = f'Sample finding {i + 1}'
    if t: ws[f'C{r}'] = t
    ws[f'D{r}'] = c; ws[f'E{r}'] = a
wb.save(work)
s = recalc(work)['Summary']
areas = [s.cell(row=4, column=j).value for j in range(2, 22)]
clauses = [str(s.cell(row=i, column=1).value) for i in range(5, 32)]
cells = [[s.cell(row=i, column=j).value for j in range(2, 22)] for i in range(5, 32)]
row_tot = [s.cell(row=i, column=22).value for i in range(5, 32)]
col_tot = [s.cell(row=37, column=j).value for j in range(2, 22)]
json.dump(dict(findings=[dict(type=t, clause=c, area=a) for t, c, a in f06_cases], areas=areas, clauses=clauses, cells=cells,
               rowTotals=row_tot, colTotals=col_tot, total=s.cell(row=37, column=22).value),
          open(os.path.join(outdir, 'audit_findings_excel_cases.json'), 'w'), indent=1)

# ---------------- F01 Personnel: A name, D expiry, F-I Y/N, J orientation, K refresher, Q effect -> E, L, M ----------------
N = 'Sample person'
f01_cases = [
    dict(A=None), dict(A=N), dict(A=N, D=d(-1)), dict(A=N, D=today), dict(A=N, D=d(90)), dict(A=N, D=d(91)), dict(A=N, D=d(400)),
    dict(A=N, F='Y', G='Y', H='Y', I='Y'), dict(A=N, F='N'), dict(A=N, G='N', Q='Competent'), dict(A=N, H='N', Q='Not yet'),
    dict(A=N, I='N'), dict(A=N, D=d(-10), F='Y', G='Y', H='Y', I='Y'), dict(A=N, D=d(-10), Q='Competent'),
    dict(A=N, J=datetime.date(2026, 1, 15)), dict(A=N, K=datetime.date(2025, 3, 1)),
    dict(A=N, J=datetime.date(2025, 6, 1), K=datetime.date(2026, 2, 28)), dict(A=N, J=datetime.date(2026, 5, 1), K=datetime.date(2025, 5, 1)),
    dict(A=N, J=datetime.date(2024, 2, 29)), dict(A=None, F='N', J=datetime.date(2026, 1, 1)),
]
work = os.path.join(tmp, 'f01.xlsx'); shutil.copy(f01_src, work)
wb = openpyxl.load_workbook(work); ws = wb['Personnel']
for r in range(8, 258):
    for col in 'ABCDFGHIJKNOPQRS': ws[f'{col}{r}'] = None
for i, c in enumerate(f01_cases):
    for col, v in c.items():
        if v is not None: ws[f'{col}{8 + i}'] = v
wb.save(work)
rs = recalc(work)['Personnel']
out = []
for i, c in enumerate(f01_cases):
    r = 8 + i
    out.append(dict(input={k: iso(v) for k, v in c.items() if v is not None},
                    excel=dict(license=rs[f'E{r}'].value or '', refresherDue=iso(blank(rs[f'L{r}'].value)), gap=rs[f'M{r}'].value or '')))
json.dump(dict(asOf=today.isoformat(), cases=out), open(os.path.join(outdir, 'competence_excel_cases.json'), 'w'), indent=1)
print('ok', len(f06_cases), len(f01_cases))
