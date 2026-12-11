import { Mp3Encoder } from "@breezystack/lamejs";

/** Échantillons signés 16 bits, entrelacés par trame (L, R, L, R en stéréo). */
export interface PcmAudio {
  sampleRate: number;
  channels: number;
  samples: Int16Array;
}

// Garde-fou par tampon, pas une promesse de mémoire disponible sur le téléphone.
const MAX_BUFFER_BYTES = 256 * 1024 * 1024;
const MAX_SAMPLE_RATE = 384000;
const MAX_CHANNELS = 32;
const MP3_SAMPLE_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
const MPEG1_BITRATES = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MPEG2_BITRATES = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

function checkSize(bytes: number): void {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > MAX_BUFFER_BYTES) {
    throw new Error("Audio trop volumineux : la limite de mémoire par tampon est de 256 Mio.");
  }
}

function allocateBytes(length: number): Uint8Array {
  checkSize(length);
  try {
    return new Uint8Array(length);
  } catch {
    throw new Error("Mémoire insuffisante pour créer le tampon audio.");
  }
}

function allocateSamples(length: number): Int16Array {
  checkSize(length * 2);
  try {
    return new Int16Array(length);
  } catch {
    throw new Error("Mémoire insuffisante pour créer les échantillons audio.");
  }
}

function validateFormat(sampleRate: number, channels: number): void {
  if (!Number.isInteger(sampleRate) || sampleRate < 1 || sampleRate > MAX_SAMPLE_RATE) {
    throw new Error("Fréquence audio invalide : un entier de 1 à 384 000 Hz est requis.");
  }
  if (!Number.isInteger(channels) || channels < 1 || channels > MAX_CHANNELS) {
    throw new Error("WAV audio PCM invalide : un nombre entier de 1 à 32 canaux est requis.");
  }
}

function validatePcm(pcm: PcmAudio): void {
  if (!pcm || !(pcm.samples instanceof Int16Array)) {
    throw new Error("Audio PCM invalide : les échantillons doivent être un Int16Array.");
  }
  validateFormat(pcm.sampleRate, pcm.channels);
  if (pcm.samples.length % pcm.channels !== 0) {
    throw new Error("Audio PCM corrompu : une trame contient un nombre incomplet de canaux.");
  }
  checkSize(pcm.samples.byteLength);
}

function fourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset), view.getUint8(offset + 1),
    view.getUint8(offset + 2), view.getUint8(offset + 3),
  );
}

function writeFourCC(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < 4; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
}

interface WavFormat {
  sampleRate: number;
  channels: number;
  bits: number;
  blockAlign: number;
  float: boolean;
}

function readFormat(view: DataView, offset: number, size: number): WavFormat {
  if (size < 16 || size === 17) throw new Error("WAV corrompu : chunk fmt incomplet.");
  let tag = view.getUint16(offset, true);
  const channels = view.getUint16(offset + 2, true);
  const sampleRate = view.getUint32(offset + 4, true);
  const byteRate = view.getUint32(offset + 8, true);
  const blockAlign = view.getUint16(offset + 12, true);
  const bits = view.getUint16(offset + 14, true);
  validateFormat(sampleRate, channels);
  if (size >= 18 && view.getUint16(offset + 16, true) !== size - 18) {
    throw new Error("WAV corrompu : taille de l’extension fmt incohérente.");
  }
  if (tag === 0xfffe) {
    if (size < 40) throw new Error("WAV extensible corrompu : extension fmt incomplète.");
    const validBits = view.getUint16(offset + 18, true);
    const channelMask = view.getUint32(offset + 20, true);
    const guid = [0, 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
    tag = view.getUint8(offset + 24);
    guid[0] = tag;
    if ((tag !== 1 && tag !== 3) || guid.some((byte, i) => view.getUint8(offset + 24 + i) !== byte)) {
      throw new Error("Format WAV extensible non pris en charge : seuls PCM et IEEE Float sont acceptés.");
    }
    if (validBits < 1 || validBits > bits || (bits === 8 && validBits !== 8) || (tag === 3 && validBits !== 32)) {
      throw new Error("WAV extensible corrompu : nombre de bits valides incohérent.");
    }
    if (channelMask !== 0) {
      let mask = channelMask;
      let count = 0;
      while (mask !== 0) { count += mask & 1; mask >>>= 1; }
      if (count !== channels) throw new Error("WAV extensible corrompu : masque de canaux incohérent.");
    }
  }
  if (tag !== 1 && tag !== 3) {
    throw new Error("Format WAV non pris en charge : seuls PCM et IEEE Float sont acceptés.");
  }
  if ((tag === 1 && ![8, 16, 24, 32].includes(bits)) || (tag === 3 && bits !== 32)) {
    throw new Error("Résolution WAV non prise en charge : PCM 8/16/24/32 bits ou Float32 requis.");
  }
  if (blockAlign !== channels * (bits / 8) || byteRate !== sampleRate * blockAlign) {
    throw new Error("WAV corrompu : alignement ou débit des trames incohérent.");
  }
  return { sampleRate, channels, bits, blockAlign, float: tag === 3 };
}

/** Lit RIFF/WAVE little-endian, sans codec natif. Réduit les hautes résolutions en PCM16. */
export function decodeWav(bytes: Uint8Array): PcmAudio {
  if (!(bytes instanceof Uint8Array)) throw new Error("WAV invalide : un Uint8Array est requis.");
  checkSize(bytes.byteLength);
  if (bytes.byteLength < 12) throw new Error("WAV corrompu : en-tête RIFF incomplet.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (fourCC(view, 0) !== "RIFF" || fourCC(view, 8) !== "WAVE") {
    throw new Error("Format audio invalide : un fichier RIFF/WAVE little-endian est requis.");
  }
  const end = view.getUint32(4, true) + 8;
  if (end !== bytes.byteLength || end < 12) {
    throw new Error("WAV corrompu : la longueur RIFF ne correspond pas au fichier.");
  }
  let format: WavFormat | undefined;
  let dataOffset: number | undefined;
  let dataSize = 0;
  let offset = 12;
  while (offset < end) {
    if (end - offset < 8) throw new Error("WAV corrompu : en-tête de chunk incomplet.");
    const id = fourCC(view, offset);
    const size = view.getUint32(offset + 4, true);
    const payload = offset + 8;
    const next = payload + size + (size % 2);
    if (next > end) throw new Error("WAV corrompu : chunk tronqué ou octet de padding manquant.");
    if (id === "fmt ") {
      if (format) throw new Error("WAV corrompu : plusieurs chunks fmt sont ambigus.");
      format = readFormat(view, payload, size);
    } else if (id === "data") {
      if (dataOffset !== undefined) throw new Error("WAV non pris en charge : plusieurs chunks data sont ambigus.");
      dataOffset = payload;
      dataSize = size;
    }
    offset = next;
  }
  if (!format || dataOffset === undefined) throw new Error("WAV corrompu : chunk fmt ou data absent.");
  if (dataSize % format.blockAlign !== 0) throw new Error("WAV corrompu : données audio contenant une trame incomplète.");
  const width = format.bits / 8;
  const samples = allocateSamples(dataSize / width);
  for (let i = 0, pos = dataOffset; i < samples.length; i += 1, pos += width) {
    if (format.float) {
      const value = view.getFloat32(pos, true);
      if (!Number.isFinite(value)) throw new Error("WAV corrompu : échantillon flottant NaN ou infini.");
      const clamped = Math.max(-1, Math.min(1, value));
      samples[i] = Math.round(clamped * (clamped < 0 ? 32768 : 32767));
    } else if (format.bits === 8) {
      samples[i] = (view.getUint8(pos) - 128) * 256;
    } else if (format.bits === 16) {
      samples[i] = view.getInt16(pos, true);
    } else if (format.bits === 24) {
      let value = view.getUint8(pos) | (view.getUint8(pos + 1) << 8) | (view.getUint8(pos + 2) << 16);
      if (value & 0x800000) value -= 0x1000000;
      samples[i] = Math.floor(value / 256);
    } else {
      samples[i] = view.getInt32(pos, true) >> 16;
    }
  }
  return { sampleRate: format.sampleRate, channels: format.channels, samples };
}

/** Produit un vrai WAV RIFF PCM signé 16 bits, entrelacé et little-endian. */
export function encodeWav(pcm: PcmAudio): Uint8Array {
  validatePcm(pcm);
  const dataSize = pcm.samples.length * 2;
  const bytes = allocateBytes(44 + dataSize);
  const view = new DataView(bytes.buffer);
  writeFourCC(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeFourCC(view, 8, "WAVE");
  writeFourCC(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, pcm.channels, true);
  view.setUint32(24, pcm.sampleRate, true);
  view.setUint32(28, pcm.sampleRate * pcm.channels * 2, true);
  view.setUint16(32, pcm.channels * 2, true);
  view.setUint16(34, 16, true);
  writeFourCC(view, 36, "data");
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < pcm.samples.length; i += 1) view.setInt16(44 + i * 2, pcm.samples[i], true);
  return bytes;
}

/** Assemble uniquement des formats identiques. Silence entre parties, jamais aux extrémités. */
export function concatenatePcm(parts: PcmAudio[], pauseMs = 0): PcmAudio {
  if (!Array.isArray(parts) || parts.length === 0) throw new Error("La concaténation requiert au moins une partie audio.");
  if (!Number.isFinite(pauseMs) || pauseMs < 0) throw new Error("La pause doit être une durée finie et positive ou nulle.");
  if (pauseMs > 60_000) throw new Error("La pause entre les parties dépasse les limites mémoire de 256 Mio ou de durée de 60 secondes.");
  for (const part of parts) validatePcm(part);
  const { sampleRate, channels } = parts[0];
  for (const part of parts) {
    if (part.sampleRate !== sampleRate || part.channels !== channels) {
      throw new Error("Formats audio incompatibles : fréquence et nombre de canaux doivent être identiques, sans rééchantillonnage.");
    }
  }
  // Arrondi à la trame entière la plus proche, donc au plus une demi-trame d’écart.
  const pauseSamples = Math.round((pauseMs / 1000) * sampleRate) * channels;
  checkSize(pauseSamples * 2 * (parts.length - 1));
  const total = parts.reduce((sum, part) => sum + part.samples.length, 0) + pauseSamples * (parts.length - 1);
  checkSize(total * 2);
  const samples = allocateSamples(total);
  let offset = 0;
  parts.forEach((part, index) => {
    samples.set(part.samples, offset);
    offset += part.samples.length;
    if (index < parts.length - 1) offset += pauseSamples;
  });
  return { sampleRate, channels, samples };
}

/** Intervalle [début, fin[, borné par la durée réelle; arrondi inférieur à la trame. */
export function slicePcm(pcm: PcmAudio, startSeconds: number, endSeconds: number): PcmAudio {
  validatePcm(pcm);
  const frames = pcm.samples.length / pcm.channels;
  const duration = frames / pcm.sampleRate;
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || startSeconds < 0 || endSeconds <= startSeconds || endSeconds > duration) {
    throw new Error("Bornes audio invalides : 0 ≤ début < fin ≤ durée de l’audio est requis.");
  }
  const firstFrame = Math.floor(startSeconds * pcm.sampleRate);
  const lastFrame = Math.min(frames, Math.floor(endSeconds * pcm.sampleRate));
  if (lastFrame <= firstFrame) throw new Error("Extrait audio trop court : au moins une trame complète est requise.");
  const samples = allocateSamples((lastFrame - firstFrame) * pcm.channels);
  samples.set(pcm.samples.subarray(firstFrame * pcm.channels, lastFrame * pcm.channels));
  return { sampleRate: pcm.sampleRate, channels: pcm.channels, samples };
}

/** Segments de 15 à 30 minutes; le dernier peut être plus court. Aucun silence ajouté. */
export function segmentPcm(pcm: PcmAudio, minutes: number): PcmAudio[] {
  validatePcm(pcm);
  if (!Number.isFinite(minutes) || minutes < 15 || minutes > 30) {
    throw new Error("La durée des segments doit être comprise entre 15 et 30 minutes.");
  }
  const chunkLength = Math.floor(minutes * 60 * pcm.sampleRate) * pcm.channels;
  const result: PcmAudio[] = [];
  for (let offset = 0; offset < pcm.samples.length; offset += chunkLength) {
    const length = Math.min(chunkLength, pcm.samples.length - offset);
    const samples = allocateSamples(length);
    samples.set(pcm.samples.subarray(offset, offset + length));
    result.push({ sampleRate: pcm.sampleRate, channels: pcm.channels, samples });
  }
  return result;
}

/** Encodage MP3 CBR synchrone en JS, par blocs de 1152 trames; aucune API Node/RN. */
export function encodeMp3(pcm: PcmAudio, bitrate = 128): Uint8Array {
  validatePcm(pcm);
  if (pcm.channels !== 1 && pcm.channels !== 2) throw new Error("L’encodage MP3 accepte uniquement les audios mono ou stéréo.");
  if (!MP3_SAMPLE_RATES.includes(pcm.sampleRate)) throw new Error("Fréquence MP3 non prise en charge : choisissez une fréquence MPEG standard de 8 000 à 48 000 Hz.");
  const supportedBitrates = pcm.sampleRate >= 32000 ? MPEG1_BITRATES : MPEG2_BITRATES;
  if (!supportedBitrates.includes(bitrate)) throw new Error("Débit MP3 invalide ou incompatible avec la fréquence audio (en kbit/s).");
  if (pcm.samples.length === 0) throw new Error("Impossible d’encoder un MP3 vide.");
  try {
    const encoder = new Mp3Encoder(pcm.channels, pcm.sampleRate, bitrate);
    const chunks: Uint8Array[] = [];
    let total = 0;
    const append = (chunk: Int8Array | Uint8Array): void => {
      if (chunk.byteLength === 0) return;
      checkSize(total + chunk.byteLength);
      const copy = allocateBytes(chunk.byteLength);
      // lamejs 1.2.7 renvoie réellement des Int8Array, contrairement à ses types livrés.
      copy.set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
      chunks.push(copy);
      total += copy.byteLength;
    };
    const frames = pcm.samples.length / pcm.channels;
    for (let offset = 0; offset < frames; offset += 1152) {
      const count = Math.min(1152, frames - offset);
      if (pcm.channels === 1) {
        append(encoder.encodeBuffer(pcm.samples.subarray(offset, offset + count)));
      } else {
        const left = new Int16Array(count);
        const right = new Int16Array(count);
        for (let i = 0; i < count; i += 1) {
          left[i] = pcm.samples[(offset + i) * 2];
          right[i] = pcm.samples[(offset + i) * 2 + 1];
        }
        append(encoder.encodeBuffer(left, right));
      }
    }
    append(encoder.flush());
    if (total === 0) throw new Error("L’encodeur MP3 n’a produit aucune donnée.");
    const bytes = allocateBytes(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "erreur interne de l’encodeur";
    throw new Error(`Échec de l’encodage MP3 : ${reason}`);
  }
}
