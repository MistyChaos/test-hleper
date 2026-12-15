# -*- coding: utf-8 -*-
"""Extract ordered text / images / tables from a .docx (web-page dump).

Usage: python -I docx_extract.py <docx> <out.json>
Writes JSON: [{type:'p', text:..., images:[rIds]}, {type:'table', html:...}, ...]
plus a mapping of rId -> media file name.
"""
import sys, json, zipfile, re
import xml.etree.ElementTree as ET

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
V = 'urn:schemas-microsoft-com:vml'


def qn(ns, tag):
    return '{%s}%s' % (ns, tag)


def para_text(p):
    parts = []
    for t in p.iter(qn(W, 't')):
        parts.append(t.text or '')
    # tabs / breaks
    return ''.join(parts)


def para_images(p):
    ids = []
    for blip in p.iter(qn(A, 'blip')):
        rid = blip.get(qn(R, 'embed'))
        if rid:
            ids.append(rid)
    for im in p.iter(qn(V, 'imagedata')):
        rid = im.get(qn(R, 'id'))
        if rid:
            ids.append(rid)
    return ids


def esc(s):
    return (s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'))


def table_html(tbl):
    rows = []
    for tr in tbl.findall(qn(W, 'tr')):
        cells = []
        for tc in tr.findall(qn(W, 'tc')):
            texts = []
            for p in tc.findall(qn(W, 'p')):
                tx = para_text(p).strip()
                if tx:
                    texts.append(tx)
            cells.append('<td>%s</td>' % esc(' '.join(texts)))
        rows.append('<tr>%s</tr>' % ''.join(cells))
    if not rows:
        return ''
    return '<table><tbody>%s</tbody></table>' % ''.join(rows)


def main():
    docx, out = sys.argv[1], sys.argv[2]
    z = zipfile.ZipFile(docx)
    rels = {}
    rel_xml = ET.fromstring(z.read('word/_rels/document.xml.rels'))
    for rel in rel_xml:
        rels[rel.get('Id')] = rel.get('Target')
    root = ET.fromstring(z.read('word/document.xml'))
    body = root.find(qn(W, 'body'))
    items = []
    for child in body:
        tag = child.tag
        if tag == qn(W, 'p'):
            txt = para_text(child)
            imgs = para_images(child)
            if txt.strip() or imgs:
                items.append({'type': 'p', 'text': txt, 'images': imgs})
        elif tag == qn(W, 'tbl'):
            items.append({'type': 'table', 'html': table_html(child)})
    json.dump({'items': items, 'rels': rels}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('items=%d images=%d' % (len(items), sum(len(i.get('images', [])) for i in items)))


if __name__ == '__main__':
    main()
