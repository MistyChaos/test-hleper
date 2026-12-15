// Extract the PAPERS array from the legacy single-file mock exam HTML.
// Usage: node extract_2026.js <legacy.html> <out.json>
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync(process.argv[2], 'utf8');
const start = html.indexOf('const PAPERS = [');
if (start < 0) throw new Error('PAPERS array not found');
const end = html.indexOf('];', start);
const arr = html.slice(start + 'const PAPERS = '.length, end + 1);
const PAPERS = vm.runInNewContext(arr, Object.create(null));
fs.writeFileSync(process.argv[3], JSON.stringify(PAPERS, null, 1), 'utf8');
console.log('papers=' + PAPERS.length + ' ids=' + PAPERS.map(p => p.id).join(','));
