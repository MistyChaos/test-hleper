#!/usr/bin/env node
/* Validator for KAO_WRITING group drafts / merged data.
 * Usage: node tools/check_writing.js <file-or-dir> [--full]
 */
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
let target = null, full = false;
for (const a of args) { if (a === '--full') full = true; else if (!target) target = a; }
if (!target) { console.error('usage: node tools/check_writing.js <file-or-dir> [--full]'); process.exit(2); }
const GROUP_IDS = ['xiaozuowen', 'dayitu', 'dazhuangtu', 'universal'];
const GROUP_NAMES = { xiaozuowen: '小作文', dayitu: '大作文 · 图画', dazhuangtu: '大作文 · 图表', universal: '万能句型' };
function countWords(s) { return (s.trim().match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length; }
function cjk(s) { return (s.match(/[\u4e00-\u9fff]/g) || []).length; }
function collect(p) {
  const st = fs.statSync(p);
  let files = st.isDirectory() ? fs.readdirSync(p).filter(f => f.endsWith('.json')).sort().map(f => path.join(p, f)) : [p];
  let groups = [];
  for (const f of files) {
    let d;
    try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.log('x parse error ' + f + ': ' + e.message); process.exitCode = 1; continue; }
    if (Array.isArray(d)) d.forEach(g => groups.push(g));
    else if (d && Array.isArray(d.groups)) d.groups.forEach(g => groups.push(g));
    else if (d && d.id) groups.push(d);
  }
  return groups;
}
const errs = [], warns = [];
const groups = collect(target);
const seenGroups = {}, seenItems = {};
const stats = { groups: groups.length, items: 0, parts: 0, sentences: 0, swaps: 0, tips: 0, demoWords: [] };
for (const g of groups) {
  const G = (m) => errs.push('[' + (g.id || '?') + '] ' + m);
  if (!GROUP_IDS.includes(g.id)) G('bad group id: ' + g.id);
  if (seenGroups[g.id]) G('duplicate group id');
  seenGroups[g.id] = true;
  if (!g.name) G('missing name');
  if (!g.subtitle) G('missing subtitle');
  if (g.id && g.name && g.name !== GROUP_NAMES[g.id]) warns.push('[' + g.id + '] name "' + g.name + '" differs from expected "' + GROUP_NAMES[g.id] + '"');
  if (!Array.isArray(g.items)) { G('items not array'); continue; }
  if (g.items.length < 5 || g.items.length > 8) G('items count ' + g.items.length + ' not in 5-8');
  for (const it of g.items) {
    stats.items++;
    const I = (m) => errs.push('[' + g.id + '/' + (it.id || '?') + '] ' + m);
    if (!it.id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(it.id)) I('bad item id');
    if (seenItems[it.id]) I('duplicate item id'); seenItems[it.id] = true;
    if (!it.name) I('missing name');
    if (!it.scene || typeof it.scene !== 'string' || it.scene.length < 8) I('missing/short scene');
    const parts = Array.isArray(it.parts) ? it.parts : [];
    if (parts.length < 3 || parts.length > 5) I('parts count ' + parts.length + ' not in 3-5');
    let itemSents = 0, itemXX = 0, partsWithXX = 0;
    parts.forEach((p, pi) => {
      stats.parts++;
      if (!p.label) I('part ' + (pi + 1) + ' missing label');
      if (!Array.isArray(p.sentences) || p.sentences.length < 2 || p.sentences.length > 5) I('part ' + (pi + 1) + ' sentences count not in 2-5');
      let partXX = 0;
      (p.sentences || []).forEach((s, si) => {
        stats.sentences++; itemSents++;
        if (!s || typeof s.en !== 'string' || !s.en.trim()) I('part ' + (pi + 1) + ' sentence ' + (si + 1) + ' missing en');
        if (!s || typeof s.zh !== 'string' || !s.zh.trim()) I('part ' + (pi + 1) + ' sentence ' + (si + 1) + ' missing zh');
        if (s && s.en) {
          if (!/[A-Za-z]/.test(s.en)) I('part ' + (pi + 1) + ' sentence ' + (si + 1) + ' en has no English');
          if (cjk(s.en)) I('part ' + (pi + 1) + ' sentence ' + (si + 1) + ' en contains Chinese');
          if (/https?:\/\/|www\.|<script|javascript:/i.test(s.en)) I('forbidden string in en');
          if (s.en.includes('××')) { itemXX++; partXX++; }
        }
        if (s && s.zh) {
          if (cjk(s.zh) < 2) I('part ' + (pi + 1) + ' sentence ' + (si + 1) + ' zh too short');
          if (/https?:\/\//i.test(s.zh)) I('forbidden string in zh');
        }
      });
      if (partXX > 0) partsWithXX++;
    });
    if (itemSents < 6) I('total sentences ' + itemSents + ' too few');
    if (itemXX < 3) I('only ' + itemXX + ' sentences contain ×× placeholder (need >=3)');
    if (partsWithXX < 2) I('only ' + partsWithXX + ' parts contain ×× placeholder (need >=2)');
    const swaps = Array.isArray(it.swaps) ? it.swaps : [];
    if (swaps.length < 3 || swaps.length > 8) I('swaps count ' + swaps.length + ' not in 3-8');
    swaps.forEach((sw, si) => {
      stats.swaps++;
      if (!sw || !sw.basic || !sw.better) I('swap ' + (si + 1) + ' missing basic/better');
      else {
        if (sw.basic.trim().toLowerCase() === sw.better.trim().toLowerCase()) I('swap ' + (si + 1) + ' basic == better');
        if (!/[A-Za-z]/.test(sw.basic) || !/[A-Za-z]/.test(sw.better)) I('swap ' + (si + 1) + ' must be English');
      }
    });
    const tips = Array.isArray(it.tips) ? it.tips : [];
    if (tips.length < 1 || tips.length > 3) I('tips count ' + tips.length + ' not in 1-3');
    tips.forEach((t, ti) => { stats.tips++; if (!t || typeof t !== 'string' || cjk(t) < 4) I('tip ' + (ti + 1) + ' too short'); });
    if (typeof it.demo !== 'string' || !it.demo.trim()) I('missing demo');
    else {
      const dw = countWords(it.demo);
      stats.demoWords.push(dw);
      if (dw < 100 || dw > 150) I('demo words ' + dw + ' not in 100-150');
      if (cjk(it.demo) > 0) I('demo contains Chinese');
      if (/https?:\/\/|www\.|<script|javascript:/i.test(it.demo)) I('forbidden string in demo');
    }
  }
}
if (full) for (const id of GROUP_IDS) if (!seenGroups[id]) errs.push('missing group: ' + id);
const flat = JSON.stringify(groups);
if (/https?:\/\//i.test(flat) || /<script/i.test(flat)) errs.push('data contains http/script');
const dws = stats.demoWords;
console.log('STATS groups=' + stats.groups + ' items=' + stats.items + ' parts=' + stats.parts + ' sentences=' + stats.sentences + ' swaps=' + stats.swaps + ' tips=' + stats.tips + ' demoWords[min=' + Math.min(...dws) + ',max=' + Math.max(...dws) + ']');
if (warns.length) { console.log('WARNINGS (' + warns.length + '):'); warns.forEach(w => console.log('  ! ' + w)); }
if (errs.length) { console.log('ERRORS (' + errs.length + '):'); errs.forEach(e => console.log('  x ' + e)); process.exit(1); }
console.log('OK');
