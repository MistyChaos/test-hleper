# -*- coding: utf-8 -*-
"""Auto-compose concise pos/meaning from NETEM + KaoYan_2024 + ECDICT (a-u part)."""
import json, csv, re, io, sys, os, collections
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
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
CANON = {'n':'n.','v':'v.','vt':'v.','vi':'v.','adj':'adj.','a':'adj.','adv':'adv.','ad':'adv.','prep':'prep.','conj':'conj.','pron':'pron.','num':'num.','art':'art.','int':'int.','interj':'int.','aux':'aux.','modal':'modal'}
POS_RE = re.compile(r'(?<![A-Za-z])(n|vt|vi|v|adj|adv|ad|a|prep|conj|pron|num|art|int|interj|aux|modal)\.\s*')
def parse_ec(text):
    groups = []
    for line in text.replace('\\n', '\n').split('\n'):
        line = line.strip()
        if not line or line.startswith('['): continue
        ms = list(POS_RE.finditer(line))
        if not ms:
            groups.append(('', line)); continue
        for i, m in enumerate(ms):
            st = m.end(); en = ms[i+1].start() if i+1 < len(ms) else len(line)
            groups.append((m.group(1), line[st:en]))
    return groups
def parse_ky(text):
    groups = []
    ms = list(POS_RE.finditer(text))
    if not ms: return [('', text)]
    for i, m in enumerate(ms):
        st = m.end(); en = ms[i+1].start() if i+1 < len(ms) else len(text)
        groups.append((m.group(1), text[st:en]))
    return groups
def split_senses(s):
    out = []
    for x in re.split(r'[；;，,、]', s):
        x = x.strip().strip('。.')
        x = re.sub(r'[（(][^）)]*[）)]', '', x).strip() if len(x) > 10 else x
        x = x.replace('…', '').strip()
        if x and x not in out: out.append(x)
    return out
def norm(s):
    return re.sub(r'[\s（）()·]', '', s)
def compose(w):
    netem = split_senses(w['netemMeaning'])
    k = ky.get(w['word'].lower())
    e = ec.get(w['word'].lower())
    kg = parse_ky(k['trans'][0]) if k else []
    eg = parse_ec(e[3]) if e else []
    # POS from EC first, then KY
    pos_seq = []
    for src in (eg, kg):
        for p, seg in src:
            if not p: continue
            c = CANON.get(p, p + '.')
            if c not in pos_seq: pos_seq.append(c)
    # senses composition
    senses = []
    def add(x):
        nx = norm(x)
        if not nx or len(nx) > 14: return
        for y in senses:
            ny = norm(y)
            if nx in ny or ny in nx: return
        senses.append(x)
    for s in netem[:2]: add(s)
    # KY primary groups senses
    for p, seg in kg[:2]:
        for s in split_senses(seg):
            if len(senses) >= 3: break
            add(s)
    if len(senses) < 2:
        for p, seg in eg[:2]:
            for s in split_senses(seg):
                if len(senses) >= 3: break
                add(s)
    if not senses:
        for p, seg in eg[:1]:
            for s in split_senses(seg):
                if len(senses) >= 2: break
                add(s)
    # trim total length
    while len(senses) > 1 and len('；'.join(senses)) > 26:
        senses.pop()
    return '；'.join(senses[:3]), '/'.join(pos_seq[:3])
out = []
for w in ids:
    meaning, pos = compose(w)
    out.append({'id': w['id'], 'word': w['word'], 'pos': pos, 'meaning': meaning, 'netem': w['netemMeaning'], 'cat': w['category'], 'hasKY': w['word'].lower() in ky, 'hasEC': w['word'].lower() in ec})
json.dump(out, open(os.path.join(ROOT, 'work/vocab_auto.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
# stats
nopos = [x for x in out if not x['pos']]
nomean = [x for x in out if not x['meaning']]
print('total', len(out), 'no pos', len(nopos), 'no meaning', len(nomean))
print('no pos samples:', [(x['word'], x['cat']) for x in nopos[:40]])
# print function words for review
func = [x for x in out if x['cat'] in ('数词、代词与限定词', '介词、连词与功能词')]
print('func count', len(func))
for x in func[:160]:
    print(x['id'], x['word'], '|', x['pos'], '|', x['meaning'], '| netem:', x['netem'])
