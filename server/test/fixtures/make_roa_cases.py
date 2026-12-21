"""Build test/fixtures/roa_excel_cases.json: test inputs typed into a copy of the approved
BDH-ADM-AO-03F03 Rev 1 register, recalculated by LibreOffice, with the Excel's own results
(RS, Risk Rating, Residual RS/Rating, OS, Opportunity Rating, Flags).

Usage (needs openpyxl and LibreOffice):
  python3 test/fixtures/make_roa_cases.py "<path to F03 Rev 1 .xlsx>" test/fixtures/roa_excel_cases.json
The JS tests (test/registers.test.js) check that src/registers.js gives the same results.
"""
import datetime, json, os, shutil, subprocess, sys, tempfile
import openpyxl

src, out = sys.argv[1], sys.argv[2]
today = datetime.date.today()
d = lambda n: today + datetime.timedelta(days=n)

# Each case: dict of register fields (F03 column letters) -> value.
OPP_COLS = ['AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AO']
def opp(*s): return dict(zip(OPP_COLS, s))
R = 'risk description'
cases = [
    dict(B='For validation', J=R),                                   # nothing rated, not validated: no flags
    dict(B='Validated', J=R),                                        # Rate risk
    dict(B='Validated', J=R, K=3, L=3, M=3),                         # RS 27 Low
    dict(B='Validated', J=R, K=2, L=3, M=5),                         # RS 30 Moderate (28 cannot be made from 1-5 ratings)
    dict(B='Validated', J=R, K=4, L=4, M=4),                         # RS 64 Moderate, RTAP + residual + COH? no
    dict(B='Validated', J=R, K=5, L=3, M=5),                         # RS 75 High (65 cannot be made from 1-5 ratings)
    dict(B='Validated', J=R, K=5, L=4, M=3),                         # RS 60 Moderate
    dict(B='Validated', J=R, K=1, L=5, M=1),                         # Severity 5, RS 5 -> Moderate, COH + contingency
    dict(B='Validated', J=R, F='NC'),                                # NC unrated -> High
    dict(B='Revised', J=R, F='NC', K=1, L=1, M=1),                   # NC rated low -> High
    dict(B='Validated', J=R, K=4, L=4, M=4, R='rtap', S=2, T=2, U=2),               # residual Low
    dict(B='Validated', J=R, K=4, L=4, M=5, R='rtap', S=3, T=3, U=4, Q=d(-3)),      # residual Moderate, contingency needed
    dict(B='Validated', J=R, K=4, L=4, M=5, R='rtap', S=3, T=3, U=4, Q=d(-3), X='plan'),
    dict(B='Validated', J=R, K=2, L=2, M=2, Z=d(-1), AA='Ongoing'),                 # RTAP overdue
    dict(B='Validated', J=R, K=2, L=2, M=2, Z=d(-1), AA='Completed'),
    dict(B='Validated', J=R, K=2, L=2, M=2, Z=d(-1), AB=d(-2)),
    dict(B='Validated', J=R, K=2, L=2, M=2, Z=d(-1), AA='Not required'),
    dict(B='Validated', J=R, K=2, L=2, M=2, Z=d(0), AA='Ongoing'),                  # due today: not overdue
    dict(B='Dropped', J=R, K=5, L=5, M=5),                                          # dropped: no flags, rating still computed
    dict(B='Validated', AE='opportunity'),                                          # Rate opportunity
    dict(B='Validated', AE='opportunity', **opp(4, 4, 4, 4, 4, 4, 4, 4, 4, 4)),     # OS 120 Excellent
    dict(B='Validated', AE='opportunity', **opp(3, 3, 3, 3, 3, 3, 3, 3, 3, 3)),     # 90 Excellent
    dict(B='Validated', AE='opportunity', **opp(3, 3, 3, 3, 3, 3, 3, 2, 3, 3)),     # 89 Fair
    dict(B='Validated', AE='opportunity', **opp(2, 2, 2, 2, 2, 2, 2, 2, 2, 2)),     # 60 Fair
    dict(B='Validated', AE='opportunity', **opp(2, 2, 2, 2, 2, 2, 2, 1, 2, 2)),     # 59 Poor
    dict(B='Validated', AE='opportunity', **opp(4, 4, 4, 4, 4, 4, 4, 4, 4, None)),  # 9 of 10: blank
    dict(B='Validated', AE='opportunity', AR='Pursue', **opp(4, 4, 4, 4, 4, 4, 4, 4, 4, 4)),  # plan needed
    dict(B='Validated', AE='opportunity', AR='Pursue', AS='plan', AU=d(-5), AV='Not started', **opp(4, 4, 4, 4, 4, 4, 4, 4, 4, 4)),
    dict(B='Validated', J=R, AE='opportunity', K=5, L=5, M=5),                      # both risk and opportunity
    dict(B='Revised', J=R, K=5, L=5, M=5, R='rtap', Q=d(-1), S=1, T=5, U=1, X='c'),  # residual Sev 5
]

tmp = tempfile.mkdtemp()
work = os.path.join(tmp, 'roa.xlsx')
shutil.copy(src, work)
wb = openpyxl.load_workbook(work)
ws = wb['Register']
for r in range(10, 310):  # clear the 50 imported rows (inputs only; formulas stay)
    for col in ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'P', 'Q', 'R', 'S', 'T', 'U', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AE',
                *OPP_COLS, 'AR', 'AS', 'AT', 'AU', 'AV', 'AW', 'AX', 'AY']:
        ws[f'{col}{r}'] = None
for i, c in enumerate(cases):
    for col, v in c.items():
        if v is not None:
            ws[f'{col}{10 + i}'] = v
wb.save(work)
subprocess.run(['soffice', '--headless', '--calc', '--convert-to', 'xlsx', '--outdir', os.path.join(tmp, 'out'), work], check=True, capture_output=True)
res = openpyxl.load_workbook(os.path.join(tmp, 'out', 'roa.xlsx'), data_only=True)['Register']

def iso(v):
    return v.isoformat()[:10] if isinstance(v, (datetime.date, datetime.datetime)) else v
blank = lambda v: None if v in (None, '') else v
result = []
for i, c in enumerate(cases):
    r = 10 + i
    flags = (res[f'AD{r}'].value or '').replace('• ', '|').strip('| ').split('|')
    result.append({
        'input': {k: iso(v) for k, v in c.items()},
        'excel': {
            'rs': blank(res[f'N{r}'].value), 'rating': blank(res[f'O{r}'].value),
            'residualRs': blank(res[f'V{r}'].value), 'residualRating': blank(res[f'W{r}'].value),
            'os': blank(res[f'AP{r}'].value), 'oppRating': blank(res[f'AQ{r}'].value),
            'flags': [f.strip() for f in flags if f.strip()],
        },
    })
json.dump({'today': today.isoformat(), 'source': os.path.basename(src), 'cases': result}, open(out, 'w'), indent=1)
print(len(result), 'cases written to', out)
