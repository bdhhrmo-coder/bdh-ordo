"""Import the hospital's Email Response Matrix (BDH-ADM-ARTA-01) into BDH Ordo.

Usage:  python3 scripts/import_email_matrix.py <matrix.docx> client/src/data/emailMatrix.json
Run it again whenever the matrix is revised, then rebuild the client.
Reads both layouts: the original Parts I-X layout and the BDH manual format (Rev. 1),
where each template and situation paragraph is a boxed table.
Needs: pip install python-docx
"""
import json, re, sys
from docx import Document

TYPES = {'COM': 'Communication', 'REQ': 'Request', 'CPL': 'Complaint', 'GEN': 'General'}
STAGES = {'01': 'Acknowledgement', '02': 'Update', '03': 'Status', '04': 'Follow-Up', '05': 'Final Closure'}

def paragraphs(path):
    return [p.text.replace(' ', ' ').rstrip() for p in Document(path).paragraphs]

def blocks_to_text(lines):
    """Lines separated by blank lines are paragraphs; wrapped lines inside a paragraph are joined.
    The signature block keeps its line breaks; optional « lines become one '« ' paragraph."""
    out, cur = [], []
    def flush():
        if not cur: return
        if cur[0].startswith('[NAME OF SIGNATORY]') or cur[0].startswith('---'):
            out.append('\n'.join(cur) if cur[0].startswith('[NAME') else cur[0] + '\n' + ' '.join(cur[1:]))
        else:
            opt = all(l.startswith('«') for l in cur)
            # A wrapped line that starts with a short "Label:" begins a new line (e.g. "Expected date of release:").
            label = re.compile(r"^[A-Z][A-Za-z’'()/ -]{2,40}:\s")
            parts = []
            for l in (x.lstrip('«').strip() for x in cur):
                if parts and label.match(l): parts.append(l)
                elif parts: parts[-1] += ' ' + l
                else: parts.append(l)
            text = '\n'.join(re.sub(r'\s+', ' ', x).strip() for x in parts)
            out.append(('« ' if opt else '') + text)
        cur.clear()
    for l in lines:
        if not l.strip(): flush()
        else: cur.append(l.strip())
    flush()
    return '\n\n'.join(out).strip()

def tables(path):
    return [[[c.text.replace('\u00a0', ' ').strip() for c in r.cells] for r in t.rows] for t in Document(path).tables]

def revision(tbls, path=None):
    for t in tbls:
        for r in t:
            if len(r) >= 2 and r[0] == 'Revision': return r[1]
    if path:  # manual format: "Revision No.:" sits in the page header
        for sec in Document(path).sections:
            for hdr in (sec.first_page_header, sec.header):
                for t in hdr.tables:
                    for r in t.rows:
                        for c in r.cells:
                            m = re.search(r'Revision No\.?:?\s*(\d+)', c.text)
                            if m: return f'Rev. {m[1]}'
    return 'Rev. ?'

def recording(tbls):
    """Part II-B (Rev. 1 onwards): what to record in BDH Ordo for each email status phrase."""
    for t in tbls:
        if t and t[0][:2] == ['Status phrase (email)', 'What to record in BDH Ordo']:
            return {r[0]: r[1] for r in t[1:] if r[0]}
    return {}

def from_tables(path):
    """Manual format: a template is a table whose first row is 'BDH-EM-XXX-NN | title', followed by
    When to use / Required information / Subject rows and a Message cell; a situation paragraph is a
    table whose first row is 'REQ-V01 | title', followed by Status tag / Use when rows and the text."""
    head = re.compile(r'^\s*BDH-EM-(COM|REQ|CPL|GEN)-(0[1-5])\s*\|\s*(.+)$')
    variant = re.compile(r'^\s*(REQ|CPL)-V(\d\d)\s*\|\s*(.+)$')
    templates, variants = [], []
    for t in Document(path).tables:
        first = t.rows[0].cells[0].text.replace('\u00a0', ' ').strip()
        m, v = head.match(first), variant.match(first)
        if not (m or v): continue
        rows = {}
        for r in t.rows[1:]:
            cells = r.cells
            if len(cells) >= 2 and cells[0]._tc is not cells[1]._tc: rows[cells[0].text.strip()] = cells[1].text.strip()
            else: rows['_last'] = cells[0]
        if m:
            lines = [p.text.replace('\u00a0', ' ').rstrip() for p in rows['_last'].paragraphs]
            if lines and lines[0].strip() == 'Message': lines = lines[1:]
            templates.append({'code': f'BDH-EM-{m[1]}-{m[2]}', 'type': TYPES[m[1]], 'stage': STAGES[m[2]], 'title': m[3].strip(),
                              'whenToUse': rows.get('When to use', ''), 'required': rows.get('Required information', ''),
                              'subject': re.sub(r'\s+', ' ', rows.get('Subject', '')).strip(), 'body': blocks_to_text(lines)})
        else:
            item = {'code': f'{v[1]}-V{v[2]}', 'type': TYPES[v[1]], 'title': v[3].strip(), 'status': rows.get('Status tag', '')}
            if rows.get('Use when'): item['useWhen'] = rows['Use when']
            item['text'] = re.sub(r'\s+', ' ', rows['_last'].text).strip()
            variants.append(item)
    return templates, variants

def main(src, dst):
    ps = paragraphs(src)
    tbls = tables(src)
    head = re.compile(r'^\s*BDH-EM-(COM|REQ|CPL|GEN)-(0[1-5])\s*\|\s*(.+)$')
    variant = re.compile(r'^\s*(REQ|CPL)-V(\d\d)\s*[—-]\s*(.+)$')
    stop = re.compile(r'^\s*(PART [IVX]+|[A-D]\. [A-Z]+$)')
    templates, variants = [], []
    i = 0
    while i < len(ps):
        m, v = head.match(ps[i]), variant.match(ps[i])
        if m:
            t = {'code': f'BDH-EM-{m[1]}-{m[2]}', 'type': TYPES[m[1]], 'stage': STAGES[m[2]], 'title': m[3].strip()}
            j = i + 1; body = []
            while j < len(ps) and not head.match(ps[j]) and not stop.match(ps[j]):
                line = ps[j]
                if line.startswith('When to use:'): t['whenToUse'] = line.split(':', 1)[1].strip()
                elif line.startswith('Required information:'): t['required'] = line.split(':', 1)[1].strip()
                elif line.startswith('SUBJECT:'): t['subject'] = re.sub(r'\s+', ' ', line.split(':', 1)[1]).strip()
                elif 'subject' in t: body.append(line)
                j += 1
            t['body'] = blocks_to_text(body)
            templates.append(t); i = j; continue
        if v:
            item = {'code': f'{v[1]}-V{v[2]}', 'type': TYPES[v[1]], 'title': v[3].strip()}
            j = i + 1; body = []
            while j < len(ps) and not variant.match(ps[j]) and not stop.match(ps[j]) and not head.match(ps[j]):
                line = ps[j]
                if line.startswith('Status tag:'):
                    parts = line.split('|')
                    item['status'] = parts[0].split(':', 1)[1].strip()
                    if len(parts) > 1: item['useWhen'] = parts[1].split(':', 1)[1].strip()
                else: body.append(line)
                j += 1
            item['text'] = blocks_to_text(body)
            variants.append(item); i = j; continue
        i += 1
    if not templates:  # manual format: boxed tables
        templates, variants = from_tables(src)
    assert len(templates) == 20, f'expected 20 templates, found {len(templates)}'
    json.dump({'source': f'BDH-ADM-ARTA-01 Email Response Matrix, {revision(tbls, src)}', 'templates': templates, 'variants': variants, 'recording': recording(tbls)},
              open(dst, 'w'), ensure_ascii=False, indent=1)
    print(f'{len(templates)} templates, {len(variants)} variants -> {dst}')

if __name__ == '__main__':
    main(*sys.argv[1:3])
