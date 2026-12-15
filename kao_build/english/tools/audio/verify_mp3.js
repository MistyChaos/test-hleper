// Decode a sample of generated MP3 files with mpg123-decoder (pure JS/WASM) to confirm they are valid, non-silent audio.
const fs = require('fs'), path = require('path');
const { MPEGDecoder } = require('mpg123-decoder');
const ROOT = path.resolve(__dirname, '..', '..');
const files = process.argv.slice(2);
(async () => {
  const dec = new MPEGDecoder();
  await dec.ready;
  let ok = 0, bad = 0;
  for (const f of files) {
    try {
      const buf = fs.readFileSync(f);
      const res = dec.decode(buf);
      let peak = 0, sum = 0, n = 0;
      for (const ch of res.channelData) for (let i = 0; i < ch.length; i++) { const v = Math.abs(ch[i]); if (v > peak) peak = v; sum += v * v; n++; }
      const rms = n ? Math.sqrt(sum / n) : 0;
      const dur = res.samplesDecoded / res.sampleRate;
      console.log(path.basename(f), 'sr=' + res.sampleRate, 'ch=' + res.channelData.length, 'dur=' + dur.toFixed(2) + 's', 'rms=' + rms.toFixed(4), 'peak=' + peak.toFixed(3));
      if (dur > 0.1 && rms > 0.01) ok++; else bad++;
    } catch (e) { console.log('DECODE FAIL', f, e.message); bad++; }
  }
  console.log('DECODE_RESULT ok=' + ok + ' bad=' + bad);
  dec.free();
})();
