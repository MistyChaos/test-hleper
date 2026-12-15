# -*- coding: utf-8 -*-
"""Step 1: build stable word ids / lists / audio paths from the NETEM word list."""
import json, os, io, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
netem = json.load(open(os.path.join(ROOT, 'downloads/netem/netem_full_list.json'), encoding='utf-8'))['5530考研词汇词频排序表']
FUNC_CATS = {'数词、代词与限定词', '介词、连词与功能词'}
words = []
for i, x in enumerate(netem):
    wid = 'w%04d' % (i + 1)
    list_idx = i // 50 + 1
    list_id = 'list-%02d' % list_idx
    words.append({
        'id': wid, 'rank': i + 1, 'word': x['单词'].strip(),
        'listId': list_id, 'audio': 'audio/%s/%s.mp3' % (list_id, wid),
        'netemMeaning': x['释义'], 'netemPhonetic': x['英式音标'], 'category': x['分类名称'],
        'cefr': x['CEFR等级'],
    })
# High-frequency set: first 2000 content words (excluding function-word categories)
hifi = []
for w in words:
    if w['category'] in FUNC_CATS:
        continue
    hifi.append(w['id'])
    if len(hifi) == 2000:
        break
for w in words:
    w['isHigh'] = w['id'] in set(hifi)
json.dump({'words': words, 'highIds': hifi}, open(os.path.join(ROOT, 'work/word_ids.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
with open(os.path.join(ROOT, 'work/audio_input.tsv'), 'w', encoding='utf-8-sig', newline='\n') as f:
    for w in words:
        f.write('%s\t%s\t%s\n' % (w['id'], w['listId'], w['word']))
print('words', len(words), 'lists', (len(words) + 49) // 50, 'high', len(hifi),
      'high rank max', max(next(w['rank'] for w in words if w['id'] == x) for x in hifi))
