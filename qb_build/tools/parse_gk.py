# -*- coding: utf-8 -*-
"""Parse a gkzhenti paper page (saved HTML) into question records.

Usage: python -I parse_gk.py <paper.html> <out.json> <base_url>
"""
import sys, re, json, html

ROW = re.compile(r'<div class="row">(.*?)</div></div>', re.S)
NUM = re.compile(r'<div class="col-xs-1 left">\s*(\d{1,3})\s*</div>')
OPTL = re.compile(r'<div class="col-xs-(?:12|3)">\s*([A-D])[、.．]\s*(.*?)</div>', re.S)
IMG = re.compile(r'<img[^>]+src="([^"]+)"', re.I)


def strip_tags(s):
    s = re.sub(r'<br\s*/?>', '\n', s)
    s = re.sub(r'<[^>]+>', '', s)
    return html.unescape(s).replace('\xa0', ' ').strip()


def images(s, base):
    out = []
    for src in IMG.findall(s):
        if src.startswith('//'):
            src = 'https:' + src
        elif src.startswith('/'):
            src = base + src
        out.append(src)
    return out


def parse(path, base):
    t = open(path, encoding='utf-8', errors='replace').read()
    questions = []
    materials = []
    cur_mat = None
    # carve body into rows naively: rows are flat divs
    rows = re.findall(r'<div class="row">(.*?)(?=<div class="row">|$)', t, re.S)
    for row in rows:
        m = NUM.search(row)
        if m:
            num = int(m.group(1))
            body = row[m.end():]
            # split body at option divs
            parts = re.split(r'(<div class="col-xs-(?:12|3)">\s*[A-D][、.．].*?</div>)', body, flags=re.S)
            stem_part = parts[0]
            opts = [''] * 4
            for p in parts[1:]:
                om = OPTL.search(p)
                if om:
                    idx = 'ABCD'.index(om.group(1))
                    opts[idx] = strip_tags(om.group(2))
            stem = strip_tags(stem_part)
            q = {'number': num, 'stem': stem, 'options': opts,
                 'images': images(stem_part, base), 'option_images': [[] for _ in range(4)]}
            # option images could be inside the option div; reparse with images
            for p in parts[1:]:
                om = re.search(r'<div class="col-xs-(?:12|3)">\s*([A-D])[、.．]', p)
                if om:
                    q['option_images']['ABCD'.index(om.group(1))] = images(p, base)
            questions.append(q)
        else:
            # material block
            txt = strip_tags(row)
            if re.search(r'<div class="col-xs-12 sub2title">', row):
                cur_mat = {'title': txt, 'texts': [], 'images': []}
                materials.append(cur_mat)
            elif cur_mat is not None:
                if txt:
                    cur_mat['texts'].append(txt)
                cur_mat['images'].extend(images(row, base))
    return {'questions': questions, 'materials': materials}


if __name__ == '__main__':
    data = parse(sys.argv[1], sys.argv[3] if len(sys.argv) > 3 else 'https://gwy.gkzhenti.cn')
    json.dump(data, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('questions=%d materials=%d' % (len(data['questions']), len(data['materials'])))
