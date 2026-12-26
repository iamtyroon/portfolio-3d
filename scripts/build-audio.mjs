import fs from 'node:fs';
import path from 'node:path';

/**
 * Generates self-hosted CC0 16-bit PCM WAV sound effects in public/audio/
 * for zero-network offline keynote reliability:
 * - click.wav (subtle tactile UI tick)
 * - whoosh.wav (drone camera sweep)
 * - card-fan.wav (crisp playing card fan flutter)
 */
function writeWav(filename, sampleRate, samplesFloat32) {
  const numSamples = samplesFloat32.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20); // Mono
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samplesFloat32[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  const outPath = path.resolve('public/audio', filename);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
  console.log(`Generated CC0 audio: ${outPath} (${(buf.length / 1024).toFixed(1)} KB)`);
}

const sr = 22050;

// 1. click.wav (80ms warm woody marimba/clay tap)
{
  const len = Math.floor(sr * 0.08);
  const data = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.exp(-t * 55);
    data[i] = (Math.sin(2 * Math.PI * 520 * t) * 0.6 + Math.sin(2 * Math.PI * 980 * t) * 0.3) * env * 0.5;
  }
  writeWav('click.wav', sr, data);
}

// 2. whoosh.wav (650ms soft drone air sweep)
{
  const len = Math.floor(sr * 0.65);
  const data = new Float32Array(len);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const norm = t / 0.65;
    const env = Math.sin(Math.PI * norm) ** 1.6;
    const noise = (Math.random() * 2 - 1) * 0.35;
    const alpha = 0.06 + 0.14 * Math.sin(Math.PI * norm);
    lp = lp + alpha * (noise - lp);
    const sub = Math.sin(2 * Math.PI * (90 + 70 * norm) * t) * 0.2;
    data[i] = (lp + sub) * env * 0.7;
  }
  writeWav('whoosh.wav', sr, data);
}

// 3. card-fan.wav (420ms multi-card riffle flutter)
{
  const len = Math.floor(sr * 0.42);
  const data = new Float32Array(len);
  const impulses = [0.02, 0.08, 0.15, 0.22, 0.30];
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let v = 0;
    for (let k = 0; k < impulses.length; k++) {
      const dt = t - impulses[k];
      if (dt >= 0 && dt < 0.07) {
        const env = Math.exp(-dt * 65);
        const freq = 620 + k * 95;
        v += (Math.sin(2 * Math.PI * freq * dt) * 0.4 + (Math.random() * 2 - 1) * 0.25) * env;
      }
    }
    data[i] = v * 0.55;
  }
  writeWav('card-fan.wav', sr, data);
}
