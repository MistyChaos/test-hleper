// Full decode scan of output/audio/**/*.mp3: verifies decode success, duration, non-silence.
const fs = require('fs'), path = require('path');
const { MPEGDecoder } = require('mpg123-decoder');
const ROOT = path.resolve(__dirname, '..', '..');
const AUD = path.join(ROOT, 'output', 'audio');
(async () => {
  const dec = new MPEGDecoder(); await dec.ready;
  const lists = fs.readdirSync(AUD).filter(d => fs.statSync(path.join(AUD, d)).isDirectory()).sort();
  let n = 0, bad = 0, minDur = 99, maxDur = 0, minRms = 1, silent = 0;
  const badList = [];
  for (const l of lists) for (const f of fs.readdirSync(path.join(AUD, l)).filter(x => x.endsWith('.mp3')).sort()) {
    const p = path.join(AUD, l, f); n++;
    try {
      const res = dec.decode(fs.readFileSync(p));
      let peak = 0, sum = 0, cnt = 0;
      for (const ch of res.channelData) for (let i = 0; i < ch.length; i++) { const v = Math.abs(ch[i]); if (v > peak) peak = v; sum += v * v; cnt++; }
      const rms = cnt ? Math.sqrt(sum / cnt) : 0, dur = res.samplesDecoded / res.sampleRate;
      if (dur < minDur) minDur = dur; if (dur > maxDur) maxDur = dur; if (rms < minRms) minRms = rms;
      if (rms < 0.005 || dur < 0.1) { silent++; if (badList.length < 10) badList.push(l + '/' + f + ' dur=' + dur.toFixed(2) + ' rms=' + rms.toFixed(4)); }
    } catch (e) { bad++; if (badList.length < 10) badList.push(l + '/' + f + ' ERR ' + e.message); }
  }
  console.log(JSON.stringify({ decoded: n, fail: bad, silentOrShort: silent, minDur: +minDur.toFixed(2), maxDur: +maxDur.toFixed(2), minRms: +minRms.toFixed(4), badList }));
  dec.free();
})();
