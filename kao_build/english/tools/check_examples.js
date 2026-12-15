#!/usr/bin/env node
/* Validator for high-frequency word example drafts.
 * Usage: node tools/check_examples.js <out.json> --in <batch_input.json>
 */
const fs = require('fs');
const args = process.argv.slice(2);
let out = null, inp = null;
for (let i = 0; i < args.length; i++) { if (args[i] === '--in') inp = args[++i]; else if (!out) out = args[i]; }
if (!out || !inp) { console.error('usage: node tools/check_examples.js <out.json> --in <input.json>'); process.exit(2); }
const IRREG = { be: ['is','are','was','were','been','being','am'], go: ['went','gone','goes'], make: ['made','makes'], take: ['took','taken','takes'], have: ['has','had','having'], do: ['did','done','does'], say: ['said','says'], get: ['got','gotten','gets'], come: ['came','coming','comes'], see: ['saw','seen','sees'], know: ['knew','known','knows'], think: ['thought','thinks'], give: ['gave','given','gives'], find: ['found','finds'], tell: ['told','tells'], become: ['became','becomes'], leave: ['left','leaves'], feel: ['felt','feels'], bring: ['brought','brings'], begin: ['began','begun','begins'], keep: ['kept','keeps'], hold: ['held','holds'], write: ['wrote','written','writes'], stand: ['stood','stands'], hear: ['heard','hears'], let: ['lets'], mean: ['meant','means'], set: ['sets'], meet: ['met','meets'], run: ['ran','runs'], pay: ['paid','pays'], sit: ['sat','sits'], speak: ['spoke','spoken','speaks'], lead: ['led','leads'], grow: ['grew','grown','grows'], lose: ['lost','loses'], fall: ['fell','fallen','falls'], send: ['sent','sends'], build: ['built','builds'], understand: ['understood','understands'], draw: ['drew','drawn','draws'], break: ['broke','broken','breaks'], spend: ['spent','spends'], cut: ['cuts'], rise: ['rose','risen','rises'], drive: ['drove','driven','drives'], buy: ['bought','buys'], wear: ['wore','worn','wears'], choose: ['chose','chosen','chooses'], seek: ['sought','seeks'], throw: ['threw','thrown','throws'], catch: ['caught','catches'], deal: ['dealt','deals'], win: ['won','wins'], forget: ['forgot','forgotten','forgets'], lie: ['lay','lain','lies'], sell: ['sold','sells'], fight: ['fought','fights'], bear: ['bore','borne','bears'], beat: ['beaten','beats'], teach: ['taught','teaches'], eat: ['ate','eaten','eats'], sleep: ['slept','sleeps'], swim: ['swam','swum','swims'], fly: ['flew','flown','flies'], drink: ['drank','drunk','drinks'], ring: ['rang','rung','rings'], sing: ['sang','sung','sings'], sink: ['sank','sunk','sinks'], arise: ['arose','arisen','arises'], awake: ['awoke','awoken','awakes'], breed: ['bred','breeds'], cling: ['clung','clings'], dig: ['dug','digs'], feed: ['fed','feeds'], hang: ['hung','hangs'], hide: ['hid','hidden','hides'], hurt: ['hurts'], lay: ['laid','lays'], lend: ['lent','lends'], light: ['lit','lights'], prove: ['proved','proven','proves'], quit: ['quits'], ride: ['rode','ridden','rides'], shake: ['shook','shaken','shakes'], shine: ['shone','shines'], shoot: ['shot','shoots'], shut: ['shuts'], slide: ['slid','slides'], smell: ['smelt','smelled','smells'], stick: ['stuck','sticks'], strike: ['struck','strikes'], swear: ['swore','sworn','swears'], sweep: ['swept','sweeps'], tear: ['tore','torn','tears'], wake: ['woke','woken','wakes'], weave: ['wove','woven','weaves'] };
function tokens(s) { return (s.toLowerCase().match(/[a-z]+(?:['’][a-z]+)?/g) || []); }
function hasWord(example, word) {
  const w = word.toLowerCase().trim();
  const toks = tokens(example);
  if (w.includes(' ')) return example.toLowerCase().includes(w);
  if (toks.includes(w)) return true;
  const variants = new Set([w]);
  if (w.endsWith('e')) variants.add(w.slice(0, -1) + 'ing'); // make→making
  if (w.endsWith('y')) { variants.add(w.slice(0, -1) + 'ies'); variants.add(w.slice(0, -1) + 'ied'); }
  else { variants.add(w + 's'); variants.add(w + 'es'); variants.add(w + 'ed'); variants.add(w + 'ing'); }
  if (/[^aeiou][aeiou][bdgmnpt]$/.test(w)) { const last = w.slice(-1); variants.add(w + last + 'ed'); variants.add(w + last + 'ing'); }
  (IRREG[w] || []).forEach(v => variants.add(v));
  // allow stem prefix match for long words (e.g. "characteristic" -> "characteristics" handled; "analyse" -> "analyzed"??)
  for (const t of toks) {
    for (const v of variants) if (t === v) return true;
  }
  const stem = w.length >= 6 ? w.slice(0, w.length - 2) : w;
  if (w.length >= 6) for (const t of toks) if (t.startsWith(stem) && Math.abs(t.length - w.length) <= 3) return true;
  return false;
}
function cjk(s) { return (s.match(/[\u4e00-\u9fff]/g) || []).length; }
function countTokens(s) { return (s.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length; }
const input = JSON.parse(fs.readFileSync(inp, 'utf8'));
const data = JSON.parse(fs.readFileSync(out, 'utf8'));
if (!Array.isArray(data)) { console.log('x output must be a JSON array'); process.exit(1); }
const errs = [], warns = [];
const byId = {};
for (const d of data) { if (byId[d.id]) errs.push('duplicate id ' + d.id); byId[d.id] = d; }
const inIds = new Set(input.map(x => x.id));
for (const d of data) if (!inIds.has(d.id)) errs.push('unknown id ' + d.id);
let wcMin = 99, wcMax = 0, sumWc = 0;
for (const w of input) {
  const d = byId[w.id];
  if (!d) { errs.push('missing entry ' + w.id + ' (' + w.word + ')'); continue; }
  const E = (m) => errs.push('[' + w.id + ' ' + w.word + '] ' + m);
  for (const k of ['example', 'exampleZh', 'phrase']) if (!d[k] || typeof d[k] !== 'string') { E('missing ' + k); }
  if (!d.example) continue;
  const wc = countTokens(d.example);
  wcMin = Math.min(wcMin, wc); wcMax = Math.max(wcMax, wc); sumWc += wc;
  if (wc < 6 || wc > 24) E('example length ' + wc + ' words not in 6-24');
  if (!hasWord(d.example, w.word)) E('example does not contain the word: ' + d.example);
  if (cjk(d.example)) E('example contains Chinese');
  if (d.exampleZh) {
    if (cjk(d.exampleZh) < 4) E('exampleZh too short');
    if (/[A-Za-z]{3,}/.test(d.exampleZh.replace(/[A-Z][a-z]?\./g, '')) && cjk(d.exampleZh) < 6) warns.push('[' + w.id + '] exampleZh has much English');
  }
  if (d.phrase) {
    if (cjk(d.phrase) < 2) E('phrase missing Chinese gloss: ' + d.phrase);
    if (!/[A-Za-z]/.test(d.phrase)) E('phrase missing English: ' + d.phrase);
    const m = d.phrase.match(/^([A-Za-z][A-Za-z'’\- ]{1,50}?)\s*([\u4e00-\u9fff].*)$/);
    if (!m) E('phrase format should be "english collocation 中文": ' + d.phrase);
    else if (!hasWord(m[1], w.word)) warns.push('[' + w.id + ' ' + w.word + '] phrase may not contain the word: ' + d.phrase);
  }
  const flat = JSON.stringify(d);
  if (/https?:\/\/|www\.|<script|javascript:/i.test(flat)) E('forbidden string');
  if (/[\u4e00-\u9fff]/.test(d.example || '')) E('Chinese in example');
}
console.log('STATS entries=' + data.length + '/' + input.length + ' exampleWords[min=' + wcMin + ',max=' + wcMax + ',avg=' + (data.length ? (sumWc / data.length).toFixed(1) : 0) + ']');
if (warns.length) { console.log('WARNINGS (' + warns.length + '):'); warns.slice(0, 30).forEach(w => console.log('  ! ' + w)); if (warns.length > 30) console.log('  ...'); }
if (errs.length) { console.log('ERRORS (' + errs.length + '):'); errs.slice(0, 60).forEach(e => console.log('  x ' + e)); if (errs.length > 60) console.log('  ...'); process.exit(1); }
console.log('OK');
