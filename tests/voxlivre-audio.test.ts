import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  concatenatePcm,
  decodeWav,
  encodeMp3,
  encodeWav,
  segmentPcm,
  slicePcm,
} from "../domain/audio";
import type { PcmAudio } from "../domain/audio";

function pcm(samples: number[], sampleRate = 8000, channels = 1): PcmAudio {
  return { samples: Int16Array.from(samples), sampleRate, channels };
}

function text(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, end));
}

interface Chunk { id: string; bytes: Uint8Array }

function riff(chunks: Chunk[]): Uint8Array {
  const length = 12 + chunks.reduce((sum, chunk) => sum + 8 + chunk.bytes.length + chunk.bytes.length % 2, 0);
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  bytes.set([82, 73, 70, 70], 0);
  view.setUint32(4, length - 8, true);
  bytes.set([87, 65, 86, 69], 8);
  let offset = 12;
  for (const chunk of chunks) {
    bytes.set(Array.from(chunk.id, (c) => c.charCodeAt(0)), offset);
    view.setUint32(offset + 4, chunk.bytes.length, true);
    bytes.set(chunk.bytes, offset + 8);
    offset += 8 + chunk.bytes.length + chunk.bytes.length % 2;
  }
  return bytes;
}

function fmt(bits = 16, tag = 1, channels = 1, sampleRate = 8000): Uint8Array {
  const bytes = new Uint8Array(16);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, tag, true);
  view.setUint16(2, channels, true);
  view.setUint32(4, sampleRate, true);
  view.setUint32(8, sampleRate * channels * (bits / 8), true);
  view.setUint16(12, channels * (bits / 8), true);
  view.setUint16(14, bits, true);
  return bytes;
}

function fixture(data: Uint8Array, format = fmt()): Uint8Array {
  return riff([{ id: "fmt ", bytes: format }, { id: "data", bytes: data }]);
}

function mutate(bytes: Uint8Array, offset: number, value: number, width = 4): Uint8Array {
  const copy = bytes.slice();
  const view = new DataView(copy.buffer);
  if (width === 2) view.setUint16(offset, value, true);
  else view.setUint32(offset, value, true);
  return copy;
}

function extensible(bits = 24, tag = 1, validBits = bits, channels = 2): Uint8Array {
  const bytes = new Uint8Array(40);
  bytes.set(fmt(bits, 0xfffe, channels));
  const view = new DataView(bytes.buffer);
  view.setUint16(16, 22, true);
  view.setUint16(18, validBits, true);
  view.setUint32(20, channels === 2 ? 3 : 0, true);
  bytes.set([tag, 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113], 24);
  return bytes;
}

describe("WAV RIFF et conversion PCM16", () => {
  it.each([1, 2, 4])("aller-retour exact signé 16 bits, %s canal/canaux", (channels) => {
    const source = pcm(Array.from({ length: 6 * channels }, (_, i) => [-32768, -12000, -1, 0, 10000, 32767][i % 6]), 44100, channels);
    const original = source.samples.slice();
    const bytes = encodeWav(source);
    const view = new DataView(bytes.buffer);
    expect(text(bytes, 0, 4)).toBe("RIFF");
    expect(text(bytes, 8, 12)).toBe("WAVE");
    expect(text(bytes, 12, 16)).toBe("fmt ");
    expect(text(bytes, 36, 40)).toBe("data");
    expect(view.getUint32(4, true)).toBe(bytes.length - 8);
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(channels);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(28, true)).toBe(44100 * channels * 2);
    expect(view.getUint16(32, true)).toBe(channels * 2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(source.samples.byteLength);
    expect(view.getInt16(44, true)).toBe(-32768);
    const decoded = decodeWav(bytes);
    expect(decoded).toEqual(source);
    expect(decoded.samples).not.toBe(source.samples);
    expect(source.samples).toEqual(original);
  });

  it("respecte le byteOffset d’un Uint8Array et ignore les chunks inconnus impairs avec padding", () => {
    const encoded = encodeWav(pcm([-32768, 0, 32767]));
    const bytes = riff([
      { id: "JUNK", bytes: Uint8Array.of(1, 2, 3) },
      { id: "data", bytes: encoded.slice(44) },
      { id: "LIST", bytes: Uint8Array.of(4) },
      { id: "fmt ", bytes: fmt() },
      { id: "bext", bytes: new Uint8Array(0) },
    ]);
    const wrapped = new Uint8Array(bytes.length + 11);
    wrapped.set(bytes, 5);
    expect(decodeWav(wrapped.subarray(5, 5 + bytes.length))).toEqual(pcm([-32768, 0, 32767]));
  });

  it("accepte un chunk fmt PCM avec extension vide", () => {
    const format = new Uint8Array(18);
    format.set(fmt());
    expect(decodeWav(fixture(Uint8Array.of(1, 0), format))).toEqual(pcm([1]));
  });

  it("convertit le PCM 8 bits non signé avec son padding impair", () => {
    expect(decodeWav(fixture(Uint8Array.of(0, 128, 255), fmt(8))).samples).toEqual(Int16Array.of(-32768, 0, 32512));
  });

  it("convertit le PCM 24 bits signé little-endian", () => {
    const data = Uint8Array.of(0, 0, 128, 0, 255, 255, 0, 0, 0, 0, 1, 0, 255, 255, 127);
    expect(decodeWav(fixture(data, fmt(24))).samples).toEqual(Int16Array.of(-32768, -1, 0, 1, 32767));
  });

  it("convertit le PCM 32 bits signé little-endian", () => {
    const data = new Uint8Array(20);
    const view = new DataView(data.buffer);
    [-2147483648, -65536, 0, 65536, 2147483647].forEach((value, i) => view.setInt32(i * 4, value, true));
    expect(decodeWav(fixture(data, fmt(32))).samples).toEqual(Int16Array.of(-32768, -1, 0, 1, 32767));
  });

  it("convertit Float32 et sature les amplitudes hors de [-1, 1]", () => {
    const data = new Uint8Array(28);
    const view = new DataView(data.buffer);
    [-2, -1, -0.5, 0, 0.5, 1, 2].forEach((value, i) => view.setFloat32(i * 4, value, true));
    expect(decodeWav(fixture(data, fmt(32, 3))).samples).toEqual(Int16Array.of(-32768, -32768, -16384, 0, 16384, 32767, 32767));
  });

  it.each([NaN, Infinity, -Infinity])("rejette un Float32 non fini : %s", (value) => {
    const data = new Uint8Array(4);
    new DataView(data.buffer).setFloat32(0, value, true);
    expect(() => decodeWav(fixture(data, fmt(32, 3)))).toThrow(/NaN ou infini/);
  });

  it("accepte PCM extensible 24 bits, GUID et masque stéréo valides", () => {
    const data = Uint8Array.of(0, 0, 128, 255, 255, 127);
    expect(decodeWav(fixture(data, extensible()))).toEqual(pcm([-32768, 32767], 8000, 2));
  });

  it("accepte PCM extensible 24 bits valides alignés à gauche dans 32 bits", () => {
    const data = new Uint8Array(8);
    new DataView(data.buffer).setInt32(0, -2147483648, true);
    new DataView(data.buffer).setInt32(4, 2147483392, true);
    expect(decodeWav(fixture(data, extensible(32, 1, 24)))).toEqual(pcm([-32768, 32767], 8000, 2));
  });

  it("accepte IEEE Float32 extensible", () => {
    const data = new Uint8Array(4);
    new DataView(data.buffer).setFloat32(0, 0.5, true);
    expect(decodeWav(fixture(data, extensible(32, 3, 32, 1))).samples).toEqual(Int16Array.of(16384));
  });

  it.each([
    ["GUID inconnu", 27, 1],
    ["bits valides nuls", 18, 0],
    ["bits valides supérieurs au conteneur", 18, 25],
    ["masque de canaux incompatible", 20, 1],
    ["extension trop courte", 16, 20],
  ])("rejette une extension incohérente : %s", (_label, offset, value) => {
    const format = extensible();
    format[offset as number] = value as number;
    expect(() => decodeWav(fixture(new Uint8Array(6), format))).toThrow(/WAV/);
  });

  it("accepte un WAV vide et conserve son format", () => {
    const source = pcm([], 22050, 2);
    expect(encodeWav(source).length).toBe(44);
    expect(decodeWav(encodeWav(source))).toEqual(source);
  });
});

describe("rejet des WAV corrompus et formats non pris en charge", () => {
  const good = encodeWav(pcm([1, -1]));
  it.each([
    ["en-tête tronqué", good.subarray(0, 11)],
    ["fichier tronqué", good.subarray(0, good.length - 1)],
    ["longueur RIFF trop courte", mutate(good, 4, 36)],
    ["longueur RIFF trop grande", mutate(good, 4, 1000)],
    ["chunk démesuré", mutate(good, 40, 0xffffffff)],
    ["trame incomplète", fixture(new Uint8Array(2), fmt(16, 1, 2))],
    ["PCM compressé ADPCM", fixture(new Uint8Array(2), fmt(16, 2))],
    ["Float64", fixture(new Uint8Array(8), fmt(64, 3))],
    ["PCM 12 bits", fixture(new Uint8Array(6), fmt(12))],
    ["fréquence nulle", mutate(good, 24, 0)],
    ["canaux nuls", mutate(good, 22, 0, 2)],
    ["alignement faux", mutate(good, 32, 1, 2)],
    ["débit faux", mutate(good, 28, 1)],
    ["fmt trop court", fixture(new Uint8Array(2), new Uint8Array(15))],
    ["fmt absent", riff([{ id: "data", bytes: new Uint8Array(2) }])],
    ["data absent", riff([{ id: "fmt ", bytes: fmt() }])],
    ["fmt dupliqué", riff([{ id: "fmt ", bytes: fmt() }, { id: "fmt ", bytes: fmt() }, { id: "data", bytes: new Uint8Array(2) }])],
    ["data dupliqué", riff([{ id: "fmt ", bytes: fmt() }, { id: "data", bytes: new Uint8Array(2) }, { id: "data", bytes: new Uint8Array(2) }])],
  ])("rejette %s avec un message français", (_label, bytes) => {
    expect(() => decodeWav(bytes as Uint8Array)).toThrow(/WAV|audio/);
  });

  it("rejette un padding manquant même si la taille RIFF a été ajustée", () => {
    const bytes = fixture(Uint8Array.of(128), fmt(8));
    const missing = bytes.slice(0, -1);
    new DataView(missing.buffer).setUint32(4, missing.length - 8, true);
    expect(() => decodeWav(missing)).toThrow(/padding/);
  });

  it("rejette un en-tête de chunk final incomplet", () => {
    const bytes = new Uint8Array(good.length + 3);
    bytes.set(good);
    new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
    expect(() => decodeWav(bytes)).toThrow(/chunk incomplet/);
  });

  it.each(["RIFX", "RF64", "OggS"])("ne traite pas %s comme un WAV RIFF PCM", (id) => {
    const bytes = good.slice();
    bytes.set(Array.from(id, (c) => c.charCodeAt(0)));
    expect(() => decodeWav(bytes)).toThrow(/RIFF\/WAVE/);
  });
});

describe("validation PCM commune et limites mémoire", () => {
  it.each([
    { ...pcm([1]), sampleRate: NaN },
    { ...pcm([1]), sampleRate: Infinity },
    { ...pcm([1]), sampleRate: -1 },
    { ...pcm([1]), sampleRate: 8000.5 },
    { ...pcm([1]), sampleRate: 384001 },
    { ...pcm([1]), channels: 0 },
    { ...pcm([1]), channels: NaN },
    { ...pcm([1]), channels: 1.5 },
    { ...pcm([1]), channels: 33 },
    pcm([1, 2, 3], 8000, 2),
    { ...pcm([1]), samples: new Float32Array([NaN]) } as unknown as PcmAudio,
  ])("rejette les métadonnées ou trames invalides (%j)", (source) => {
    expect(() => encodeWav(source)).toThrow(/audio|Audio|PCM/);
    expect(() => concatenatePcm([source])).toThrow();
    expect(() => slicePcm(source, 0, 0.0001)).toThrow();
    expect(() => segmentPcm(source, 15)).toThrow();
    expect(() => encodeMp3(source)).toThrow();
  });

  it("rejette une pause démesurée avant toute allocation", () => {
    expect(() => concatenatePcm([pcm([1]), pcm([2])], 1e12)).toThrow(/mémoire.*256 Mio/);
  });

  it("rejette une somme de silences excessive même si chaque pause est sous la limite", () => {
    const tiny = { samples: new Int16Array(2), sampleRate: 384000, channels: 2 };
    expect(() => concatenatePcm(Array.from({ length: 20 }, () => tiny), 10_000)).toThrow(/mémoire/);
  });
});

describe("concaténation, durée et silence intersegment", () => {
  it("ajoute uniquement le silence demandé entre les parties mono", () => {
    const a = pcm([1, 2], 1000);
    const b = pcm([3, 4], 1000);
    const result = concatenatePcm([a, b], 3);
    expect(result).toEqual(pcm([1, 2, 0, 0, 0, 3, 4], 1000));
    expect(result.samples.length / (result.sampleRate * result.channels)).toBe(0.007);
    expect(a.samples).toEqual(Int16Array.of(1, 2));
    expect(b.samples).toEqual(Int16Array.of(3, 4));
  });

  it("calcule les trames stéréo et n’ajoute pas de pause par défaut", () => {
    const parts = [pcm([1, 11, 2, 22], 1000, 2), pcm([3, 33], 1000, 2)];
    expect(concatenatePcm(parts)).toEqual(pcm([1, 11, 2, 22, 3, 33], 1000, 2));
    const result = concatenatePcm(parts, 2);
    expect(result).toEqual(pcm([1, 11, 2, 22, 0, 0, 0, 0, 3, 33], 1000, 2));
    expect(result.samples.length / (result.sampleRate * result.channels)).toBe(0.005);
  });

  it("arrondit une pause fractionnaire à la trame entière la plus proche", () => {
    expect(concatenatePcm([pcm([1], 1000), pcm([2], 1000)], 1.6).samples).toEqual(Int16Array.of(1, 0, 0, 2));
  });

  it("une seule partie est copiée sans silence final", () => {
    const source = pcm([1, 2]);
    const result = concatenatePcm([source], 1000);
    expect(result).toEqual(source);
    expect(result.samples).not.toBe(source.samples);
  });

  it.each([-1, NaN, Infinity, -Infinity])("rejette la pause %s", (pause) => {
    expect(() => concatenatePcm([pcm([1])], pause)).toThrow(/pause/);
  });

  it("rejette une liste vide et les fréquences/canaux différents sans faux resampling", () => {
    expect(() => concatenatePcm([])).toThrow(/au moins/);
    expect(() => concatenatePcm([pcm([1], 8000), pcm([2], 16000)])).toThrow(/sans rééchantillonnage/);
    expect(() => concatenatePcm([pcm([1], 8000), pcm([2, 3], 8000, 2)])).toThrow(/incompatibles/);
  });
});

describe("découpage temporel et segmentation 15–30 minutes", () => {
  it("découpe en secondes et respecte les trames stéréo, sans muter l’entrée", () => {
    const source = pcm([1, 11, 2, 22, 3, 33, 4, 44], 4, 2);
    const result = slicePcm(source, 0.25, 0.75);
    expect(result).toEqual(pcm([2, 22, 3, 33], 4, 2));
    expect(source.samples.length / (source.sampleRate * source.channels)).toBe(1);
    result.samples[0] = 999;
    expect(source.samples[2]).toBe(2);
    expect(slicePcm(source, 0, 1)).toEqual(source);
  });

  it("arrondit les temps fractionnaires vers les trames inférieures", () => {
    expect(slicePcm(pcm([1, 2, 3, 4], 4), 0.26, 0.99)).toEqual(pcm([2, 3], 4));
  });

  it.each([
    [-1, 1], [0, -1], [1, 0], [0, 0], [0.5, 0.5], [0, 1.01],
    [NaN, 1], [0, NaN], [Infinity, 1], [0, Infinity], [0, 0.01],
  ])("rejette les bornes %s à %s", (start, end) => {
    expect(() => slicePcm(pcm([1, 2, 3, 4], 4), start, end)).toThrow(/Bornes audio|trop court/);
  });

  it.each([15, 20, 30])("segmente à %s minutes avec un dernier segment plus court", (minutes) => {
    const framesPerSegment = minutes * 60;
    const source: PcmAudio = { sampleRate: 1, channels: 2, samples: Int16Array.from({ length: (framesPerSegment * 2 + 7) * 2 }, (_, i) => i % 30000) };
    const parts = segmentPcm(source, minutes);
    expect(parts.map((part) => part.samples.length / (part.sampleRate * part.channels))).toEqual([minutes * 60, minutes * 60, 7]);
    expect(concatenatePcm(parts)).toEqual(source);
    expect(parts[0].samples).not.toBe(source.samples);
  });

  it("ne crée pas de segment vide à la frontière exacte, ni de segment pour un audio vide", () => {
    expect(segmentPcm({ sampleRate: 1, channels: 1, samples: new Int16Array(900) }, 15)).toHaveLength(1);
    expect(segmentPcm(pcm([]), 15)).toEqual([]);
    expect(segmentPcm(pcm([1]), 30)).toEqual([pcm([1])]);
  });

  it.each([14.99, 30.01, 0, -15, NaN, Infinity, -Infinity])("rejette une durée de segment hors 15–30 : %s", (minutes) => {
    expect(() => segmentPcm(pcm([1]), minutes)).toThrow(/15 et 30 minutes/);
  });
});

function sinePcm(channels: number): PcmAudio {
  const sampleRate = 44100;
  const frames = Math.floor(sampleRate * 0.75);
  const samples = new Int16Array(frames * channels);
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const frequency = channel === 0 ? 440 : 880;
      samples[frame * channels + channel] = Math.round(12000 * Math.sin(2 * Math.PI * frequency * frame / sampleRate));
    }
  }
  return { sampleRate, channels, samples };
}

function toneMagnitude(samples: Int16Array, channel: number, channels: number, frequency: number, sampleRate: number): number {
  let real = 0;
  let imaginary = 0;
  const first = 3000;
  const last = Math.min(Math.floor(samples.length / channels) - 3000, first + 22050);
  for (let frame = first; frame < last; frame += 1) {
    const sample = samples[frame * channels + channel];
    const angle = 2 * Math.PI * frequency * frame / sampleRate;
    real += sample * Math.cos(angle);
    imaginary += sample * Math.sin(angle);
  }
  return Math.hypot(real, imaginary) / (last - first);
}

describe("vrai MP3 lamejs décodable (ffprobe/ffmpeg dans les tests uniquement)", () => {
  it.each([1, 2])("encode et décode réellement un MP3 %s canal/canaux avec les bonnes tonalités", (channels) => {
    const source = sinePcm(channels);
    const original = source.samples.slice();
    const bytes = encodeMp3(source);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(1000);
    expect(text(bytes, 0, 4)).not.toBe("RIFF");
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1] & 0xe0).toBe(0xe0);
    expect(source.samples).toEqual(original);
    const dir = mkdtempSync(join(tmpdir(), "voxlivre-audio-"));
    try {
      const input = join(dir, "test.mp3");
      const output = join(dir, "decoded.pcm");
      writeFileSync(input, bytes);
      const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_name,sample_rate,channels,bit_rate:format=format_name,duration", "-of", "json", input], { encoding: "utf8", timeout: 10000 }));
      expect(probe.streams).toHaveLength(1);
      expect(probe.streams[0]).toMatchObject({ codec_name: "mp3", sample_rate: "44100", channels, bit_rate: "128000" });
      expect(probe.format.format_name).toBe("mp3");
      expect(Number(probe.format.duration)).toBeGreaterThanOrEqual(0.75);
      expect(Number(probe.format.duration)).toBeLessThan(0.9);
      execFileSync("ffmpeg", ["-v", "error", "-xerror", "-i", input, "-f", "s16le", "-acodec", "pcm_s16le", output], { timeout: 10000 });
      const decodedBytes = readFileSync(output);
      const view = new DataView(decodedBytes.buffer, decodedBytes.byteOffset, decodedBytes.byteLength);
      const decoded = new Int16Array(decodedBytes.length / 2);
      for (let i = 0; i < decoded.length; i += 1) decoded[i] = view.getInt16(i * 2, true);
      const duration = decoded.length / (44100 * channels);
      expect(duration).toBeGreaterThanOrEqual(0.75);
      expect(duration).toBeLessThan(0.9);
      expect(toneMagnitude(decoded, 0, channels, 440, 44100)).toBeGreaterThan(4000);
      if (channels === 2) {
        expect(toneMagnitude(decoded, 1, channels, 880, 44100)).toBeGreaterThan(4000);
        expect(toneMagnitude(decoded, 0, channels, 880, 44100)).toBeLessThan(500);
        expect(toneMagnitude(decoded, 1, channels, 440, 44100)).toBeLessThan(500);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20000);

  it("encode aussi un dernier bloc très court et un signal silencieux", () => {
    expect(encodeMp3(pcm([123], 44100)).length).toBeGreaterThan(0);
    expect(encodeMp3({ sampleRate: 44100, channels: 2, samples: new Int16Array(2400) }, 192).length).toBeGreaterThan(0);
  });

  it.each([NaN, Infinity, -1, 0, 127, 128.5, 1000])("rejette un débit MP3 non standard : %s", (bitrate) => {
    expect(() => encodeMp3(pcm([1], 44100), bitrate)).toThrow(/Débit MP3/);
  });

  it("rejette les formats impossibles plutôt que renommer des bytes WAV", () => {
    expect(() => encodeMp3(pcm([]))).toThrow(/MP3 vide/);
    expect(() => encodeMp3(pcm([1], 12345))).toThrow(/Fréquence MP3/);
    expect(() => encodeMp3(pcm([1, 2, 3], 44100, 3))).toThrow(/mono ou stéréo/);
    expect(() => encodeMp3(pcm([1], 22050), 320)).toThrow(/incompatible/);
  });
});
