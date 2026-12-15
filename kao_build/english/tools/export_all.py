# -*- coding: utf-8 -*-
"""Merge drafts into output/kao-vocab.{js,json}, kao-readings.{js,json}, kao-writing.{js,json}."""
import json, os, glob, io, sys, re, collections
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'output')
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
os.makedirs(OUT, exist_ok=True)

def write_js(name, var, payload, compact=True):
    js = 'window.%s = %s;\n' % (var, json.dumps(payload, ensure_ascii=False, separators=(',', ':') if compact else None, indent=None if compact else 2))
    with open(os.path.join(OUT, name + '.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(js)
    with open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    return len(js.encode('utf-8'))

def export_vocab():
    base = json.load(open(os.path.join(ROOT, 'work/vocab_base.json'), encoding='utf-8'))
    ex = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'work/examples_out/batch-*.json'))):
        try:
            data = json.load(open(f, encoding='utf-8'))
        except Exception as e:
            print('WARN parse', f, e); continue
        if not isinstance(data, list): print('WARN not list', f); continue
        for d in data:
            if isinstance(d, dict) and d.get('id'):
                ex[d['id']] = d
    missing = []
    words = []
    lists = collections.OrderedDict()
    for w in base:
        e = ex.get(w['id'])
        if w['_isHigh']:
            if e and e.get('example') and e.get('exampleZh') and e.get('phrase'):
                w['example'] = e['example'].strip(); w['exampleZh'] = e['exampleZh'].strip(); w['phrase'] = e['phrase'].strip()
            else:
                missing.append(w['id'] + ' ' + w['word'])
        entry = {
            'id': w['id'], 'word': w['word'], 'phonetic': w['phonetic'], 'pos': w['pos'], 'meaning': w['meaning'],
            'example': w['example'], 'exampleZh': w['exampleZh'], 'phrase': w['phrase'],
            'tags': w['tags'], 'audio': w['audio'],
        }
        words.append(entry)
        lists.setdefault(w['_listId'], []).append(w['id'])
    list_arr = [{'id': lid, 'name': 'List %d' % (i + 1), 'wordIds': ids} for i, (lid, ids) in enumerate(lists.items())]
    payload = {
        'version': 1,
        'title': '考研英语大纲词汇',
        'disclaimer': '词库依据全国硕士研究生招生考试英语大纲词汇表整理（词头与词频顺序参考公开大纲词表），音标、词性、释义、例句与搭配为学习用整理/原创简明编写，不照搬版权词典；仅供个人学习使用。',
        'dailyGoalOptions': [20, 30, 50],
        'lists': list_arr,
        'words': words,
    }
    size = write_js('kao-vocab', 'KAO_VOCAB', payload)
    print('vocab: words=%d lists=%d examples_filled=%d missing_high=%d js_bytes=%d' % (len(words), len(list_arr), sum(1 for w in words if w['example']), len(missing), size))
    if missing: print('  missing examples:', missing[:20], '...' if len(missing) > 20 else '')

def export_readings():
    files = sorted(glob.glob(os.path.join(ROOT, 'work/readings/part-*/*.json')))
    items = {}
    for f in files:
        try:
            d = json.load(open(f, encoding='utf-8'))
        except Exception as e:
            print('WARN parse', f, e); continue
        objs = d if isinstance(d, list) else ([d] if isinstance(d, dict) and 'id' in d else (d.get('readings', []) if isinstance(d, dict) else []))
        for r in objs:
            if r.get('id'):
                items[r['id']] = r
    order = ['rd-%02d' % i for i in range(1, 61)]
    readings = []
    miss = []
    for rid in order:
        r = items.get(rid)
        if not r:
            miss.append(rid); continue
        readings.append({
            'id': r['id'], 'title': r['title'], 'topic': r['topic'], 'difficulty': r['difficulty'],
            'wordCount': r['wordCount'], 'minutes': r['minutes'], 'html': r['html'], 'glossary': r['glossary'],
            'englishSummary': r['englishSummary'], 'translationHtml': r['translationHtml'], 'sourceNote': r['sourceNote'],
        })
    payload = {
        'version': 1,
        'title': '考研英语阅读 60 篇',
        'disclaimer': '阅读文章为原创编写或改编自公开资料，难度对标考研英语阅读，非考研真题原文，不含题目与打分；生词注释、梗概与参考译文仅供学习参考。',
        'readings': readings,
    }
    size = write_js('kao-readings', 'KAO_READINGS', payload, compact=False)
    print('readings: got=%d missing=%s js_bytes=%d' % (len(readings), miss, size))

def export_writing():
    gmeta = [('xiaozuowen', '小作文', '书信 · 通知 · 告示 · 纪要'), ('dayitu', '大作文 · 图画', '英语一'),
             ('dazhuangtu', '大作文 · 图表', '英语二'), ('universal', '万能句型', '开头 · 衔接 · 论证 · 结尾')]
    groups = []
    miss = []
    for gid, name, sub in gmeta:
        p = os.path.join(ROOT, 'work/writing', gid + '.json')
        if not os.path.exists(p):
            miss.append(gid); continue
        g = json.load(open(p, encoding='utf-8'))
        items = []
        for it in g.get('items', []):
            items.append({
                'id': it['id'], 'name': it['name'], 'scene': it['scene'],
                'parts': [{'label': p_['label'], 'sentences': [{'en': s_['en'], 'zh': s_['zh']} for s_ in p_['sentences']]} for p_ in it['parts']],
                'swaps': [{'basic': s_['basic'], 'better': s_['better']} for s_ in it['swaps']],
                'tips': list(it['tips']), 'demo': it['demo'],
            })
        groups.append({'id': gid, 'name': name, 'subtitle': sub, 'items': items})
    payload = {
        'version': 1,
        'title': '考研英语作文句子模板',
        'disclaimer': '作文句子模板为学习用原创常用句型整理，非官方答案，不提供自动打分与批改；示例段落为原创参考示例，非官方范文。',
        'groups': groups,
    }
    size = write_js('kao-writing', 'KAO_WRITING', payload, compact=False)
    print('writing: groups=%d items=%d missing=%s js_bytes=%d' % (len(groups), sum(len(g['items']) for g in groups), miss, size))

if __name__ == '__main__':
    which = sys.argv[1:] or ['vocab', 'readings', 'writing']
    if 'vocab' in which: export_vocab()
    if 'readings' in which: export_readings()
    if 'writing' in which: export_writing()
