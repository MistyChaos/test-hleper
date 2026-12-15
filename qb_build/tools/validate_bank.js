// Load output/question-bank.js in a bare VM and assert the data contract.
// Usage: node validate_bank.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.dirname(__dirname);
const jsPath = path.join(root, 'output', 'question-bank.js');
const jsonPath = path.join(root, 'output', 'question-bank.json');
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(jsPath, 'utf8'), ctx, { filename: jsPath });
const bank = ctx.window.QUESTION_BANK;
const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

const errors = [];
function check(cond, msg) { if (!cond) errors.push(msg); }

check(!!bank && typeof bank === 'object', 'window.QUESTION_BANK missing');
check(bank.version === 1, 'version must be 1');
check(Array.isArray(bank.papers) && bank.papers.length === 5, 'papers must be 5');
check(JSON.stringify(bank) === JSON.stringify(json), 'js/json content differ');

const ids = new Set();
let totalQ = 0, totalAnswered = 0;
for (const p of bank.papers) {
  check(!ids.has(p.id), 'duplicate paper id ' + p.id);
  ids.add(p.id);
  check(p.year === Number(p.id), 'paper id/year mismatch ' + p.id);
  check(p.minutes === 120, 'minutes != 120 for ' + p.id);
  const nums = [];
  for (const s of p.sections) {
    check(!!s.name, 'section without name in ' + p.id);
    check(Array.isArray(s.questions) && s.questions.length > 0, 'empty section ' + s.name);
    for (const q of s.questions) {
      totalQ++;
      nums.push(q.number);
      check(q.id === p.year + '-' + String(q.number).padStart(3, '0'), 'bad id ' + q.id);
      check(typeof q.stem === 'string' && q.stem.length > 0, 'empty stem ' + q.id);
      check(Array.isArray(q.options) && q.options.length === 4, 'options != 4 ' + q.id);
      check(q.options.every(o => typeof o === 'string' && o.trim().length > 0), 'empty option ' + q.id);
      check(q.answer === null || (Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4),
        'bad answer ' + q.id + '=' + q.answer);
      if (Number.isInteger(q.answer)) totalAnswered++;
      check(typeof q.explanation === 'string', 'explanation not string ' + q.id);
      if (q.materialId !== null) check(!!p.materials[q.materialId], 'missing material ' + q.id);
      if (/\[IMAGE\]/.test(q.stem + q.options.join(''))) errors.push('[IMAGE] left in ' + q.id);
      for (const h of [q.stem, ...q.options]) {
        check(!/data:/i.test(h), 'data URI in ' + q.id);
        check(!/https?:\/\//i.test(h), 'remote URL in ' + q.id);
        for (const m of h.matchAll(/<img[^>]+src="([^"]+)"/g)) {
          const f = path.join(root, 'output', m[1]);
          check(fs.existsSync(f), 'missing image ' + m[1] + ' in ' + q.id);
        }
      }
    }
  }
  const sorted = [...nums].sort((a, b) => a - b);
  check(sorted.length === 120, p.id + ' question count ' + sorted.length);
  for (let i = 0; i < 120; i++) check(sorted[i] === i + 1, p.id + ' number gap at ' + (i + 1));
  totalQ += 0;
}

console.log(JSON.stringify({
  papers: bank.papers.length,
  questions: totalQ,
  answered: totalAnswered,
  errors,
}, null, 1));
if (errors.length) process.exit(1);
