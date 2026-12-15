# -*- coding: utf-8 -*-
"""Parse the four 2022-2025 Henan xingce papers out of the docx web dump.

Usage: python -I parse_docx.py <docx> <out.json>
The docx is treated as untrusted input: only text/images are read.
"""
import sys, json, zipfile, re
import xml.etree.ElementTree as ET

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
V = 'urn:schemas-microsoft-com:vml'

SECTION_NAMES = ['言语理解与表达', '数量关系', '判断推理', '政治理论', '常识判断', '资料分析']
NAV_LINES = {'首页', '历年真题', '打包下载', '招考信息', '关于本站'}


def qn(ns, tag):
    return '{%s}%s' % (ns, tag)


def para_text(p):
    return ''.join(t.text or '' for t in p.iter(qn(W, 't')))


def para_images(p):
    ids = []
    for blip in p.iter(qn(A, 'blip')):
        rid = blip.get(qn(R, 'embed'))
        if rid and rid not in ids:
            ids.append(rid)
    for im in p.iter(qn(V, 'imagedata')):
        rid = im.get(qn(R, 'id'))
        if rid and rid not in ids:
            ids.append(rid)
    return ids


def load_items(docx):
    z = zipfile.ZipFile(docx)
    rels = {}
    for rel in ET.fromstring(z.read('word/_rels/document.xml.rels')):
        rels[rel.get('Id')] = rel.get('Target')
    root = ET.fromstring(z.read('word/document.xml'))
    body = root.find(qn(W, 'body'))
    items = []
    for child in body:
        if child.tag == qn(W, 'p'):
            txt = para_text(child)
            imgs = para_images(child)
            if txt.strip() or imgs:
                items.append({'type': 'p', 'text': txt, 'images': imgs})
        elif child.tag == qn(W, 'tbl'):
            items.append({'type': 'table', 'text': ''})
    return items, rels, z


def clean_text(s):
    s = s.replace('\xa0', ' ').replace('\u3000', ' ')
    s = re.sub(r'[ \t]+', ' ', s)
    return s.strip()


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


QRE = re.compile(r'^(?:\d{1,2}\.)?(\d{1,3})[.．、]\s*')
OPTRE = re.compile(r'^([A-D])[、.．]\s*(.*)$')
SECRE = re.compile(r'^[一二三四五六]、\s*(.+?)[。.]')
PAPERRE = re.compile(r'(20\d\d)河南省考行测真题及答案解析')


def is_nav(t):
    if t in NAV_LINES:
        return True
    if t.startswith('您当前位置') or '爱真题>' in t:
        return True
    if re.match(r'^20\d\d-\d\d-\d\d \d\d:\d\d:\d\d', t):
        return True
    if t.startswith('注：篇幅有限'):
        return True
    return False


def new_question(num, mid):
    return {
        'number': num,
        'stem_parts': [],   # list of {'text':..., 'imgs':[rid]}
        'options': [[], [], [], []],  # each list of parts
        'material_id': mid,
        'warnings': [],
    }


def add_part(parts, text, imgs):
    text = clean_text(text)
    if text or imgs:
        parts.append({'text': text, 'imgs': imgs})


def parse(docx):
    items, rels, z = load_items(docx)
    papers = []
    cur_paper = None
    cur_sec = None
    cur_q = None
    opt_idx = -1
    cur_mat = None
    mat_count = 0
    in_data = False

    def finish_q():
        nonlocal cur_q
        if cur_q is not None and cur_sec is not None:
            cur_sec['questions'].append(cur_q)
        cur_q = None

    def finish_sec():
        nonlocal cur_sec, cur_q, cur_mat, in_data
        finish_q()
        cur_mat = None
        in_data = False
        cur_sec = None

    for it in items:
        if it['type'] != 'p':
            continue
        raw = it['text']
        t = clean_text(raw)
        imgs = it['images']

        m = PAPERRE.search(t)
        if m:
            year = int(m.group(1))
            existing = next((p for p in papers if p['year'] == year), None)
            if existing is not None and cur_paper is existing:
                # duplicated title line of the paper we are already in
                continue
            finish_sec()
            if existing is None:
                cur_paper = {'year': year, 'sections': [], 'materials': {}}
                papers.append(cur_paper)
            else:
                cur_paper = existing
            continue
        if cur_paper is None:
            continue
        if is_nav(t) and not imgs:
            continue

        m = SECRE.match(t)
        if m:
            name = m.group(1).strip()
            for cand in SECTION_NAMES:
                if name.startswith(cand):
                    name = cand
                    break
            finish_sec()
            cur_sec = {'name': name, 'questions': []}
            cur_paper['sections'].append(cur_sec)
            in_data = (name == '资料分析')
            opt_idx = -1
            continue
        if cur_sec is None:
            continue

        if in_data and re.match(r'^（[一二三四五六七八九十]+）$', t):
            finish_q()
            mat_count += 1
            mid = 'm%d' % mat_count
            cur_mat = {'id': mid, 'title': t, 'parts': []}
            cur_paper['materials'][mid] = cur_mat
            opt_idx = -1
            continue

        qm = QRE.match(t)
        if qm:
            num = int(qm.group(1))
            finish_q()
            cur_q = new_question(num, cur_mat['id'] if (in_data and cur_mat) else None)
            rest = t[qm.end():]
            add_part(cur_q['stem_parts'], rest, imgs)
            opt_idx = -1
            continue

        om = OPTRE.match(t)
        if om and cur_q is not None:
            opt_idx = 'ABCD'.index(om.group(1))
            rest = om.group(2)
            add_part(cur_q['options'][opt_idx], rest, imgs)
            continue

        # Non-question text
        if cur_q is not None:
            if opt_idx >= 0:
                add_part(cur_q['options'][opt_idx], t, imgs)
            else:
                add_part(cur_q['stem_parts'], t, imgs)
        elif in_data and cur_mat is not None:
            add_part(cur_mat['parts'], t, imgs)
        # else: stray page text -> ignore

    finish_sec()
    # sort papers by year
    papers.sort(key=lambda p: p['year'])
    return papers, rels, z


def main():
    docx, out = sys.argv[1], sys.argv[2]
    papers, rels, z = parse(docx)
    json.dump({'papers': papers, 'rels': rels}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for p in papers:
        print('%d sections=%d materials=%d questions=%d' % (
            p['year'], len(p['sections']), len(p['materials']),
            sum(len(s['questions']) for s in p['sections'])))


if __name__ == '__main__':
    main()
