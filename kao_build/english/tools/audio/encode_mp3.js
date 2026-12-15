// Encode SAPI WAV files to 32 kbps mono MP3 with leading/trailing silence trimmed.
// Uses lamejs (browser bundle evaluated in a vm sandbox; works around Node CJS import issue).
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..');
const LAME = path.join(ROOT, 'tools', 'node_modules', 'lamejs', 'lame.all.js');
const sandbox = { console, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array, Uint8Array, ArrayBuffer, Math, Array, Object, Number, String, Error };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(LAME, 'utf8') + '\nthis.lamejs = lamejs;', sandbox);
const lamejs = sandbox.lamejs;

const BITRATE = parseInt(process.env.BITRATE || '32', 10);
const WAV_DIR = process.argv[2] || path.join(ROOT, 'work', 'audio_wav');
const OUT_DIR = process.argv[3] || path.join(ROOT, 'output', 'audio');

function readWav(p) {
  const b = fs.readFileSync(p);
  let off = 12, fmt = null, data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4), sz = b.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: b.readUInt16LE(off + 10), sr: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) };
    if (id === 'data') { data = b.subarray(off + 8, off + 8 + sz); break; }
    off += 8 + sz + (sz & 1);
  }
  if (!data || !fmt) throw new Error('bad wav ' + p);
  const n = Math.floor(data.length / 2);
  const s = new Int16Array(n);
  for (let i = 0; i < n; i++) s[i] = data.readInt16LE(i * 2);
  return { samples: s, sr: fmt.sr };
}
function trim(s, sr, th = 350, pad = 0.045) {
  let a = 0, b = s.length - 1;
  while (a < b && Math.abs(s[a]) < th) a++;
  while (b > a && Math.abs(s[b]) < th) b--;
  a = Math.max(0, a - Math.floor(sr * pad));
  b = Math.min(s.length - 1, b + Math.floor(sr * pad));
  return s.subarray(a, b + 1);
}
function encode(samples, sr) {
  const enc = new lamejs.Mp3Encoder(1, sr, BITRATE);
  const out = [];
  const BS = 1152;
  for (let i = 0; i < samples.length; i += BS) {
    const buf = enc.encodeBuffer(samples.subarray(i, i + BS));
    if (buf.length) out.push(Buffer.from(buf));
  }
  const end = enc.flush();
  if (end.length) out.push(Buffer.from(end));
  return Buffer.concat(out);
}
const lists = fs.readdirSync(WAV_DIR).filter(d => fs.statSync(path.join(WAV_DIR, d)).isDirectory()).sort();
let n = 0, skip = 0, bytes = 0, totalMs = 0;
for (const list of lists) {
  const outList = path.join(OUT_DIR, list);
  if (!fs.existsSync(outList)) fs.mkdirSync(outList, { recursive: true });
  const files = fs.readdirSync(path.join(WAV_DIR, list)).filter(f => f.endsWith('.wav')).sort();
  for (const f of files) {
    const outPath = path.join(outList, f.replace(/\.wav$/, '.mp3'));
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 500) { skip++; continue; }
    const w = readWav(path.join(WAV_DIR, list, f));
    const t = trim(w.samples, w.sr);
    const ms = t.length / w.sr * 1000;
    const mp3 = encode(t, w.sr);
    fs.writeFileSync(outPath, mp3);
    n++; bytes += mp3.length; totalMs += ms;
  }
}
console.log(JSON.stringify({ encoded: n, skipped: skip, bytes, avgBytes: n ? Math.round(bytes / n) : 0, avgMs: n ? Math.round(totalMs / n) : 0 }));
