import { DEFAULT_SETTINGS } from "./models";
import type {
  Book,
  BookFormat,
  ConversionTask,
  NarrationSettings,
} from "./models";

export interface VoicePreset {
  id: "celeste" | "gabriel" | "camille";
  name: string;
  description: string;
  tag: string;
}

/** Préréglages futurs uniquement : aucune de ces voix n'est intégrée. */
export const VOICES: readonly VoicePreset[] = [
  {
    id: "celeste",
    name: "Céleste",
    description: "Préréglage prévu : voix douce et posée. Voix non disponible.",
    tag: "Bientôt",
  },
  {
    id: "gabriel",
    name: "Gabriel",
    description:
      "Préréglage prévu : voix chaleureuse et grave. Voix non disponible.",
    tag: "Bientôt",
  },
  {
    id: "camille",
    name: "Camille",
    description:
      "Préréglage prévu : voix claire et expressive. Voix non disponible.",
    tag: "Bientôt",
  },
];

const MAX_BOOK_SIZE = 100 * 1024 * 1024;
let taskSequence = 0;

function baseName(name: string): string {
  return name.trim().split(/[\\/]/).pop()?.trim() ?? "";
}

export function detectBookFormat(name: string): BookFormat | null {
  const fileName = baseName(name);
  const match = /\.(epub|pdf)$/i.exec(fileName);
  return match ? (match[1].toLowerCase() as BookFormat) : null;
}

/** Valide les métadonnées, pas le contenu EPUB/PDF ni son intégrité. */
export function validateBookFile(
  name: string,
  size: number,
): { valid: boolean; error?: string; format?: BookFormat } {
  const format = detectBookFormat(name);
  if (!format) {
    return {
      valid: false,
      error: "Choisissez un livre au format EPUB ou PDF.",
    };
  }
  if (!Number.isFinite(size) || !Number.isInteger(size) || size <= 0) {
    return {
      valid: false,
      error: "Le fichier est vide ou sa taille est invalide.",
    };
  }
  if (size > MAX_BOOK_SIZE) {
    return {
      valid: false,
      error: "Le fichier dépasse la limite de 100 Mo (100 Mio).",
    };
  }
  return { valid: true, format };
}

export function titleFromFile(name: string): string {
  const title = baseName(name)
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return title || "Livre sans titre";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 o";
  const units = ["o", "Ko", "Mo", "Go", "To", "Po"];
  const unit = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const index = Math.max(0, unit);
  const amount = bytes / 1024 ** index;
  return `${amount.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ${units[index]}`;
}

export function createBlockedTask(book: Book): ConversionTask {
  // Le compteur garantit l'unicité dans ce module, même au même milliseconde.
  taskSequence += 1;
  return {
    id: `conversion-${Date.now().toString(36)}-${taskSequence.toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    bookId: book.id,
    bookTitle: book.title,
    status: "blocked",
    progress: 0,
    createdAt: new Date().toISOString(),
    message:
      "Conversion indisponible : le moteur de synthèse vocale n’est pas intégré. Aucun audio n’a été généré.",
  };
}

function clamp(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  return Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

export function validateSettings(value: NarrationSettings): NarrationSettings {
  return {
    voiceId: (VOICES.some((voice) => voice.id === value.voiceId) || /^android:[\w.:-]{1,180}$/.test(value.voiceId) || /^pack:[\w.:-]{1,180}$/.test(value.voiceId) || /^neural:[\w.:-]{1,180}$/.test(value.voiceId))
      ? value.voiceId
      : DEFAULT_SETTINGS.voiceId,
    rate: clamp(value.rate, 0.5, 2, DEFAULT_SETTINGS.rate),
    pitch: clamp(value.pitch, 0.5, 1.5, DEFAULT_SETTINGS.pitch),
    pauseMs: clamp(value.pauseMs, 0, 2000, DEFAULT_SETTINGS.pauseMs),
  };
}
