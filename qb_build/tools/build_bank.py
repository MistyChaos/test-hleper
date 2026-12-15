# -*- coding: utf-8 -*-
"""Build qb_build/output/question-bank.{js,json} and copy all figures.

Usage (from qb_build/):
  python -I tools/parse_docx.py source/2026真题.docx work/parsed.json
  node tools/extract_2026.js "../河南省考行测_整卷模考.html" work/papers_raw.json
  python -I tools/build_bank.py
"""
import os, re, json, zipfile, shutil, sys, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, 'work')
OUT = os.path.join(ROOT, 'output')
FIG = os.path.join(OUT, 'figures')
SRC_DOCX = os.path.join(ROOT, 'source', '2026真题.docx')

SEC_ID = {
    '言语理解与表达': 'yanyu',
    '数量关系': 'shuliang',
    '判断推理': 'panduan',
    '政治理论': 'zhengzhi',
    '常识判断': 'changshi',
    '资料分析': 'ziliao',
}
CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

# Images that are missing from the docx dump but present in the public paper page.
# Cross-checked corrections to the primary public key.
# 2023 q54: mainstream key B (BOOK, closed-area count 0/1/2/3); primary key page had A.
# 2023 q79: mainstream key B (mechanism explanation); primary key page had C.
ANSWER_OVERRIDE = {
    (2023, 54): 1,
    (2023, 79): 1,
}

SUPPLEMENT = {
    (2022, 19, 'opt', 3): 'fill/2022_q19_D.png',
    (2022, 72, 'stem', 0): 'fill/2022_q72_stem.png',
    (2023, 46, 'stem', 0): 'fill/2023_q46_stem.png',
    (2023, 48, 'stem', 0): 'fill/2023_q48_stem.png',
    (2023, 49, 'stem', 0): 'fill/2023_q49_stem.png',
    (2023, 52, 'stem', 0): 'fill/2023_q52_stem.png',
    (2023, 53, 'stem', 0): 'fill/2023_q53_stem.png',
    (2023, 117, 'opt', 2): 'fill/2023_q117_C.png',
    (2024, 37, 'stem', 0): 'fill/2024_q37_stem.png',
    (2024, 105, 'stem', 0): 'fill/2024_q105_stem.jpg',
    (2024, 115, 'opt', 2): 'fill/2024_q115_C.png',
    (2024, 115, 'opt', 3): 'fill/2024_q115_D.png',
    (2025, 42, 'stem', 0): 'fill/2025_q42_stem.png',
}
for _n in range(46, 56):
    SUPPLEMENT[(2024, _n, 'stem', 0)] = 'fill/2024_q%d_stem.%s' % (
        _n, 'gif' if _n == 48 else 'png')


def esc(s):
    s = html.unescape(s)
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def load_answers(year):
    path = os.path.join(WORK, 'gk%d.txt' % year)
    ans = {}
    for line in open(path, encoding='utf-8'):
        m = re.match(r'^\s*(\d{1,3})、([A-D])\s*$', line)
        if m:
            ans[int(m.group(1))] = 'ABCD'.index(m.group(2))
    return ans


def copy_bytes(data, ext, year, name):
    d = os.path.join(FIG, str(year))
    os.makedirs(d, exist_ok=True)
    fname = name + ext
    with open(os.path.join(d, fname), 'wb') as f:
        f.write(data)
    return 'figures/%d/%s' % (year, fname)


def media_ext(target):
    ext = os.path.splitext(target)[1].lower()
    return ext if ext in ('.png', '.jpg', '.jpeg', '.gif') else '.png'


def build_docx_papers():
    D = json.load(open(os.path.join(WORK, 'parsed.json'), encoding='utf-8'))
    rels = D['rels']
    z = zipfile.ZipFile(SRC_DOCX)
    papers = []
    img_total = 0
    for p in D['papers']:
        year = p['year']
        ans = load_answers(year)
        # renumber materials m1..m3 and build html later
        mat_map = {}
        for i, old in enumerate(sorted(p['materials'].keys(), key=lambda k: int(k[1:]))):
            mat_map[old] = 'm%d' % (i + 1)

        sections = []
        for s in p['sections']:
            qs = []
            for q in s['questions']:
                # drop the repeated site logo and duplicated rel ids
                q['stem_parts'] = [x for x in q['stem_parts']]
                for x in q['stem_parts']:
                    x['imgs'] = [r for r in x['imgs'] if r != 'rId6']
                for o in q['options']:
                    for x in o:
                        x['imgs'] = [r for r in x['imgs'] if r != 'rId6']

                stem_html_parts = []
                for part in q['stem_parts']:
                    t = esc(part['text'].strip())
                    imgs = []
                    for rid in part['imgs']:
                        target = rels[rid]
                        ext = media_ext(target)
                        name = 'q%03d_s%d' % (q['number'], len(imgs) + 1)
                        src = copy_bytes(z.read('word/' + target), ext, year, name)
                        imgs.append('<img src="%s" alt="第%d题图">' % (src, q['number']))
                        img_total += 1
                    if t and imgs:
                        stem_html_parts.append('<p>%s %s</p>' % (t, ' '.join(imgs)))
                    elif t:
                        stem_html_parts.append('<p>%s</p>' % t)
                    elif imgs:
                        stem_html_parts.append('<p>%s</p>' % ' '.join(imgs))
                # supplemental stem images
                sup = SUPPLEMENT.get((year, q['number'], 'stem', 0))
                if sup:
                    srcfile = os.path.join(WORK, sup)
                    ext = os.path.splitext(srcfile)[1]
                    with open(srcfile, 'rb') as f:
                        src = copy_bytes(f.read(), ext, year, 'q%03d_s1' % q['number'])
                    img_total += 1
                    stem_html_parts.append('<p><img src="%s" alt="第%d题图"></p>' % (src, q['number']))
                stem = ''.join(stem_html_parts)

                options = []
                for oi, o in enumerate(q['options']):
                    html = ''
                    for part in o:
                        if part['text'].strip():
                            ptxt = part['text'].strip()
                            if year == 2022 and q['number'] == 107 and oi == 3 and ptxt == '3':
                                ptxt = '3.5'  # corrected against the public paper page
                            html += esc(ptxt)
                        for rid in part['imgs']:
                            target = rels[rid]
                            ext = media_ext(target)
                            name = 'q%03d_%s%d' % (q['number'], 'ABCD'[oi], 1)
                            src = copy_bytes(z.read('word/' + target), ext, year, name)
                            html += '<img src="%s" alt="第%d题选项%s图">' % (src, q['number'], 'ABCD'[oi])
                            img_total += 1
                    sup = SUPPLEMENT.get((year, q['number'], 'opt', oi))
                    if sup:
                        srcfile = os.path.join(WORK, sup)
                        ext = os.path.splitext(srcfile)[1]
                        with open(srcfile, 'rb') as f:
                            src = copy_bytes(f.read(), ext, year, 'q%03d_%s1' % (q['number'], 'ABCD'[oi]))
                        html += '<img src="%s" alt="第%d题选项%s图">' % (src, q['number'], 'ABCD'[oi])
                        img_total += 1
                    options.append(html)

                answer = ANSWER_OVERRIDE.get((year, q['number']), ans.get(q['number']))
                qs.append({
                    'id': '%d-%03d' % (year, q['number']),
                    'number': q['number'],
                    'stem': stem,
                    'options': options,
                    'answer': answer,
                    'explanation': '',
                    'materialId': mat_map.get(q['material_id']) if q['material_id'] else None,
                })
            sections.append({'id': SEC_ID[s['name']], 'name': s['name'], 'questions': qs})

        materials = {}
        for i, old in enumerate(sorted(p['materials'].keys(), key=lambda k: int(k[1:]))):
            mid = 'm%d' % (i + 1)
            m = p['materials'][old]
            html = ['<p><strong>资料%s</strong></p>' % CN_NUM[i]]
            if year == 2022 and i == 0:
                # material is missing from the docx; restored from the public paper page
                src = copy_bytes(open(os.path.join(WORK, 'mat2022_1.png'), 'rb').read(),
                                 '.png', year, 'q106_m1')
                img_total += 1
                html.append('<p><img src="%s" alt="资料一图"></p>' % src)
            if year == 2023 and i == 2:
                # 图1/表1/图2 were dropped from the docx; 图3 is present below
                for j, f in enumerate(['fill/2023_m3_1.png', 'fill/2023_m3_2.png',
                                       'fill/2023_m3_3.png'], 1):
                    with open(os.path.join(WORK, f), 'rb') as fh:
                        src = copy_bytes(fh.read(), '.png', year, 'q116_m%d' % j)
                    img_total += 1
                    html.append('<p><img src="%s" alt="资料图%d"></p>' % (src, j))
            if year == 2023 and i == 1:
                # PMI trend chart, dropped from the docx; table is present below
                with open(os.path.join(WORK, 'fill/2023_m2_1.png'), 'rb') as fh:
                    src = copy_bytes(fh.read(), '.png', year, 'q111_m1')
                img_total += 1
                html.append('<p><img src="%s" alt="资料图"></p>' % src)
            for part in m['parts']:
                t = esc(part['text'].strip())
                if t:
                    html.append('<p>%s</p>' % t)
                for rid in part['imgs']:
                    target = rels[rid]
                    ext = media_ext(target)
                    name = 'q%03d_m%d' % (next(q['number'] for s in p['sections'] if s['name'] == '资料分析' for q in s['questions'] if q['material_id'] == old), len(html))
                    src = copy_bytes(z.read('word/' + target), ext, year, name)
                    html.append('<p><img src="%s" alt="资料图"></p>' % src)
                    img_total += 1
            if year == 2024 and i == 0:
                # internet-penetration chart, dropped from the docx
                with open(os.path.join(WORK, 'fill/2024_m1_1.png'), 'rb') as fh:
                    src = copy_bytes(fh.read(), '.png', year, 'q106_m1')
                img_total += 1
                html.append('<p><img src="%s" alt="资料图"></p>' % src)
            materials[mid] = ''.join(html)

        papers.append({
            'id': str(year),
            'year': year,
            'title': '%d年河南省考行测真题' % year,
            'subtitle': '网友回忆版',
            'minutes': 120,
            'sections': sections,
            'materials': materials,
        })
    return papers, img_total


def norm_2026_material(html):
    html = re.sub(r'<div class="material-title">(.*?)</div>',
                  lambda m: '<p><strong>%s</strong></p>' % m.group(1).strip(), html, flags=re.S)
    html = html.replace('<div class="table-scroll">', '').replace('</div>', '')
    html = re.sub(r'\sclass="[^"]*"', '', html)
    html = re.sub(r'<p>\s*</p>', '', html)
    return html.strip()


def plain_html(s):
    s = s.strip()
    if not s:
        return ''
    if '<' in s and re.search(r'</?[a-zA-Z]', s):
        return s
    return '<p>%s</p>' % esc(s)


def build_2026():
    P = json.load(open(os.path.join(WORK, 'papers_raw.json'), encoding='utf-8'))
    p = next(x for x in P if x['id'] == 'real-2026')
    assets = os.path.join(os.path.dirname(ROOT), 'build_full', 'assets')
    fig_map = {}
    for qi, q in enumerate(p['questions'], 1):
        if q.get('fig'):
            n = qi
            fname = 'q115chart.png' if n == 115 else 'q%02d.png' % n
            srcfile = os.path.join(assets, fname)
            if not os.path.exists(srcfile):
                raise SystemExit('missing 2026 asset: ' + srcfile)
            shutil.copyfile(srcfile, os.path.join(FIG, '2026', 'q%03d.png' % n))
            fig_map[n] = 'figures/2026/q%03d.png' % n
    sections = []
    order = []
    for q in p['questions']:
        s = q['s']
        if s not in order:
            order.append(s)
    for name in order:
        qs = []
        for qi, q in enumerate(p['questions'], 1):
            if q['s'] != name:
                continue
            qnum = qi
            stem = plain_html(q['q'])
            if qnum in fig_map:
                stem += '<p><img src="%s" alt="第%d题图"></p>' % (fig_map[qnum], qnum)
            opts = [plain_html(o) if o.strip().startswith('<') else esc(o.strip()) for o in q['o']]
            # options are plain text in the legacy data
            opts = [o if o.startswith('<') else o for o in opts]
            if len(set(x.strip() for x in q['o'])) == 1 and q['o'][0].strip() in ('如图所示', '如图'):
                opts = ['A', 'B', 'C', 'D']
            qs.append({
                'id': '2026-%03d' % qnum,
                'number': qnum,
                'stem': stem,
                'options': opts,
                'answer': q['a'] if isinstance(q['a'], int) else None,
                'explanation': esc(q.get('e', '') or '') if '<' not in (q.get('e') or '') else q.get('e'),
                'materialId': q.get('m'),
            })
        sections.append({'id': SEC_ID[name], 'name': name, 'questions': qs})
    materials = {}
    for k, v in p.get('materials', {}).items():
        materials[k] = norm_2026_material(v)
    return [{
        'id': '2026',
        'year': 2026,
        'title': '2026年河南省考行测真题',
        'subtitle': '网友回忆版',
        'minutes': 120,
        'sections': sections,
        'materials': materials,
    }], len(fig_map)


def main():
    if os.path.isdir(FIG):
        shutil.rmtree(FIG)
    os.makedirs(FIG, exist_ok=True)
    os.makedirs(os.path.join(FIG, '2026'), exist_ok=True)
    papers, n1 = build_docx_papers()
    p2026, n2 = build_2026()
    papers.extend(p2026)
    papers.sort(key=lambda x: x['year'])
    bank = {
        'version': 1,
        'title': '河南行测真题',
        'disclaimer': '真题为网友回忆或公开资料整理，仅供学习练习，非官方原卷；答案非官方标准答案，仅供参考。',
        'papers': papers,
    }
    json_path = os.path.join(OUT, 'question-bank.json')
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(bank, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, 'question-bank.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('window.QUESTION_BANK = ')
        json.dump(bank, f, ensure_ascii=False, indent=1)
        f.write(';\n')
    print('papers=%d docx_images=%d 2026_figures=%d' % (len(papers), n1, n2))
    for p in papers:
        qs = [q for s in p['sections'] for q in s['questions']]
        print('%d questions=%d answered=%d' % (
            p['year'], len(qs), sum(1 for q in qs if isinstance(q['answer'], int))))


if __name__ == '__main__':
    main()
