# -*- coding: utf-8 -*-
"""Build the base vocabulary entries (id/word/phonetic/pos/meaning/tags/audio)."""
import json, csv, re, io, sys, os, collections
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import vocab_manual as M
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

ids = json.load(open(os.path.join(ROOT, 'work/word_ids.json'), encoding='utf-8'))['words']
ec = {}
with open(os.path.join(ROOT, 'downloads/netem/ecdict.csv'), encoding='utf-8', errors='replace', newline='') as f:
    r = csv.reader(f); next(r)
    for row in r:
        if len(row) >= 8:
            k = row[0].strip().lower()
            if k not in ec: ec[k] = row
ky = {x['name'].strip().lower(): x for x in json.load(open(os.path.join(ROOT, 'downloads/netem/KaoYan_2024.json'), encoding='utf-8'))}
CANON = {'n': 'n.', 'v': 'v.', 'vt': 'v.', 'vi': 'v.', 'adj': 'adj.', 'a': 'adj.', 'adv': 'adv.', 'ad': 'adv.', 'prep': 'prep.', 'conj': 'conj.', 'pron': 'pron.', 'num': 'num.', 'art': 'art.', 'int': 'int.', 'interj': 'int.', 'aux': 'aux.', 'modal': 'aux.'}
POS_RE = re.compile(r'(?<![A-Za-z])(n|vt|vi|v|adj|adv|ad|a|prep|conj|pron|num|art|int|interj|aux|modal)\.\s*')

def parse_groups(text, is_ec=False):
    groups = []
    lines = text.replace('\\n', '\n').split('\n') if is_ec else [text]
    for line in lines:
        line = line.strip()
        if not line or line.startswith('['): continue
        ms = list(POS_RE.finditer(line))
        if not ms:
            groups.append(('', line)); continue
        for i, m in enumerate(ms):
            st = m.end(); en = ms[i + 1].start() if i + 1 < len(ms) else len(line)
            groups.append((m.group(1), line[st:en]))
    return groups

def split_senses(s):
    out = []
    for x in re.split(r'[；;，,、]', s):
        x = x.strip().strip('。.')
        if len(x) > 10:
            x = re.sub(r'[（(][^）)]*[）)]', '', x).strip()
        x = x.replace('…', '').replace('...', '').strip()
        if x and '[' not in x and x not in out: out.append(x)
    return out

def norm(s):
    return re.sub(r'[\s（）()·]', '', s)

def auto_compose(w):
    netem = split_senses(w['netemMeaning'])
    k = ky.get(w['word'].lower())
    e = ec.get(w['word'].lower())
    kg = parse_groups(k['trans'][0]) if k else []
    eg = parse_groups(e[3], True) if e else []
    # POS: EC order first, then KY
    pos_seq = []
    for src in (eg, kg):
        for p, seg in src:
            if not p: continue
            c = CANON.get(p, p + '.')
            if c not in pos_seq: pos_seq.append(c)
    pos = '/'.join(pos_seq[:3])
    # primary POS
    src_groups = kg if kg else eg
    ec_primary = next((CANON.get(p) for p, _ in eg if p), None)
    ky_primary = next((CANON.get(p) for p, _ in kg if p), None)
    primary = ec_primary or ky_primary
    def sort_groups(gs):
        return sorted(gs, key=lambda g: 0 if CANON.get(g[0]) == primary else 1)
    picks = []
    def add(x):
        nx = norm(x)
        if not nx or len(nx) > 14: return False
        for y in picks:
            ny = norm(y)
            if nx in ny or ny in nx: return False
        picks.append(x); return True
    sg = [g for g in sort_groups(src_groups) if g[0]][:3]
    for i, (p, seg) in enumerate(sg):
        quota = 2 if i == 0 else (2 if len(sg) == 2 else 1)
        n = 0
        for s in split_senses(seg):
            if n >= quota: break
            if add(s): n += 1
    if len(picks) < 3:
        for s in netem:
            if len(picks) >= 3: break
            if len(norm(s)) <= 14: add(s)
    if len(picks) < 2:
        eg_sorted = [g for g in sort_groups(eg) if g[0]][:2]
        for i, (p, seg) in enumerate(eg_sorted):
            for s in split_senses(seg):
                if len(picks) >= 3: break
                add(s)
    if not picks:
        picks = [w['netemMeaning'][:16]]
    while len(picks) > 1 and len('；'.join(picks)) > 26:
        picks.pop()
    return pos, '；'.join(picks[:4])

def get_phonetic(w):
    ph = (w.get('netemPhonetic') or '').strip()
    if ph:
        first = ph.split(';')[0].strip()
        if first.startswith('/') and first.endswith('/') and len(first) > 2:
            return first
        return '/' + first.strip('/') + '/'
    k = ky.get(w['word'].lower())
    if k and k.get('ukphone'):
        return '/' + k['ukphone'].strip().strip('/') + '/'
    return ''

words = []
miss_ph = []
for w in ids:
    wd = w['word']
    low = wd.lower()
    ov = None
    shupi = False
    if wd in M.EXTRA: ov = M.EXTRA[wd]
    elif low in M.EXTRA: ov = M.EXTRA[low]
    elif wd in M.FUNC: ov = M.FUNC[wd]
    elif wd in M.MISSING: ov = M.MISSING[wd]
    elif low in M.SHUPI: ov = M.SHUPI[low]; shupi = True
    elif low in M.FUNC: ov = M.FUNC[low]
    elif low in M.MISSING: ov = M.MISSING[low]
    if ov:
        pos, meaning = ov
        shupi = (low in M.SHUPI) and (low not in M.NO_SHUPI_TAG)
    else:
        pos, meaning = auto_compose(w)
        if not pos:
            raise SystemExit('missing pos for ' + wd)
    ph = get_phonetic(w)
    if not ph: miss_ph.append(wd)
    tags = ['高频'] if w['isHigh'] else ['基础']
    if shupi: tags.append('熟词僻义')
    words.append({
        'id': w['id'], 'word': wd, 'phonetic': ph, 'pos': pos, 'meaning': meaning,
        'example': '', 'exampleZh': '', 'phrase': '', 'tags': tags, 'audio': w['audio'],
        '_listId': w['listId'], '_rank': w['rank'], '_isHigh': w['isHigh'],
    })
json.dump(words, open(os.path.join(ROOT, 'work/vocab_base.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
cnt = collections.Counter()
for x in words:
    for t in x['tags']: cnt[t] += 1
    if not x['pos']: cnt['NO_POS'] += 1
    if not x['meaning']: cnt['NO_MEANING'] += 1
print('total', len(words), 'tags', dict(cnt), 'missing phonetic', len(miss_ph), miss_ph[:20])
# per-list stats
print('lists', len(set(x['_listId'] for x in words)), 'high with example slots', sum(1 for x in words if x['_isHigh']))
