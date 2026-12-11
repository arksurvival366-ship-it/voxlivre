import type { NarrationSettings, StorageMode } from "../domain/models";

export type EngineKind = "tts" | "ocr";

export class EngineUnavailableError extends Error {
  readonly code = "ENGINE_UNAVAILABLE";

  constructor(
    readonly engineId: string,
    readonly kind: EngineKind,
    message: string,
  ) {
    super(message);
    this.name = "EngineUnavailableError";
  }
}

/** À utiliser par un moteur intégré lorsqu'une opération est réellement annulée. */
export class EngineCancelledError extends Error {
  readonly code = "ENGINE_CANCELLED";

  constructor(readonly operationId: string) {
    super(
      "L’opération a été annulée. Aucun résultat terminé n’est disponible.",
    );
    this.name = "EngineCancelledError";
  }
}

export interface EngineProgress {
  operationId: string;
  stage: "preparing" | "synthesizing" | "recognizing" | "writing";
  /** Pourcentage mesuré de 0 à 100, jamais fondé sur un minuteur simulé. */
  percent: number;
  message: string;
}

export interface EngineOperationOptions {
  /** Un moteur intégré doit rejeter avec EngineCancelledError si annulé. */
  signal?: AbortSignal;
  /** Aucun événement de réussite ne doit précéder un artefact réellement écrit. */
  onProgress?: (progress: EngineProgress) => void;
}

export interface EngineArtifact {
  uri: string;
  fileName: string;
  size: number;
  mimeType: string;
  createdAt: string;
  storage: StorageMode;
}

export interface AudioArtifact extends EngineArtifact {
  mimeType: "audio/wav" | "audio/mpeg" | "audio/mp4";
  durationMs: number;
}

export interface TextArtifact extends EngineArtifact {
  mimeType: "text/plain";
  text: string;
  pageCount: number;
}

export interface TtsCapabilities {
  languages: readonly string[];
  /** Voix réellement installées, indépendantes des préréglages futurs de l'UI. */
  voices: readonly { id: string; name: string; language: string }[];
  outputMimeTypes: readonly AudioArtifact["mimeType"][];
  supportsProgress: boolean;
  supportsCancellation: boolean;
}

export interface OcrCapabilities {
  languages: readonly string[];
  inputMimeTypes: readonly string[];
  supportsProgress: boolean;
  supportsCancellation: boolean;
}

export interface EngineDiscovery<Capabilities> {
  id: string;
  name: string;
  kind: EngineKind;
  available: boolean;
  unavailableReason?: string;
  capabilities: Capabilities;
}

export interface TtsRequest {
  operationId: string;
  text: string;
  settings: NarrationSettings;
  outputMimeType: AudioArtifact["mimeType"];
}

export interface OcrRequest {
  operationId: string;
  uri: string;
  mimeType: string;
  language: string;
}

/** Contrat local : pas de service distant implicite, de TTS ou d'audio fictif. */
export interface TtsEngine {
  readonly id: string;
  readonly available: boolean;
  readonly capabilities: TtsCapabilities;
  discover(): Promise<EngineDiscovery<TtsCapabilities>>;
  /** Résout uniquement après production et vérification d'un vrai fichier audio. */
  synthesize(
    request: TtsRequest,
    options?: EngineOperationOptions,
  ): Promise<AudioArtifact>;
  /** Résout seulement lorsque le travail ciblé est arrêté (ou déjà inexistant). */
  cancel(operationId: string): Promise<void>;
}

/** Contrat local : le texte doit provenir d'une reconnaissance effective. */
export interface OcrEngine {
  readonly id: string;
  readonly available: boolean;
  readonly capabilities: OcrCapabilities;
  discover(): Promise<EngineDiscovery<OcrCapabilities>>;
  recognize(
    request: OcrRequest,
    options?: EngineOperationOptions,
  ): Promise<TextArtifact>;
  cancel(operationId: string): Promise<void>;
}

const TTS_REASON =
  "Le moteur de synthèse vocale local n’est pas intégré. Aucun audio n’a été généré.";
const OCR_REASON =
  "Le moteur OCR local n’est pas intégré. Aucun texte n’a été reconnu.";

const ttsCapabilities: TtsCapabilities = Object.freeze({
  languages: Object.freeze([]),
  voices: Object.freeze([]),
  outputMimeTypes: Object.freeze([]),
  supportsProgress: false,
  supportsCancellation: false,
});

const ocrCapabilities: OcrCapabilities = Object.freeze({
  languages: Object.freeze([]),
  inputMimeTypes: Object.freeze([]),
  supportsProgress: false,
  supportsCancellation: false,
});

// Aucun traitement ne démarre : pas de fichier, de progression ou de réussite simulée.
// Même une demande d'annulation est rejetée explicitement, pas faussement confirmée.
export const unavailableTtsEngine: TtsEngine = Object.freeze({
  id: "local-tts-unavailable",
  available: false,
  capabilities: ttsCapabilities,
  async discover() {
    return {
      id: this.id,
      name: "Synthèse vocale locale",
      kind: "tts" as const,
      available: false,
      unavailableReason: TTS_REASON,
      capabilities: this.capabilities,
    };
  },
  async synthesize(
    _request: TtsRequest,
    _options?: EngineOperationOptions,
  ): Promise<AudioArtifact> {
    throw new EngineUnavailableError(
      "local-tts-unavailable",
      "tts",
      TTS_REASON,
    );
  },
  async cancel(_operationId: string): Promise<void> {
    throw new EngineUnavailableError(
      "local-tts-unavailable",
      "tts",
      TTS_REASON,
    );
  },
});

export const unavailableOcrEngine: OcrEngine = Object.freeze({
  id: "local-ocr-unavailable",
  available: false,
  capabilities: ocrCapabilities,
  async discover() {
    return {
      id: this.id,
      name: "Reconnaissance de texte locale",
      kind: "ocr" as const,
      available: false,
      unavailableReason: OCR_REASON,
      capabilities: this.capabilities,
    };
  },
  async recognize(
    _request: OcrRequest,
    _options?: EngineOperationOptions,
  ): Promise<TextArtifact> {
    throw new EngineUnavailableError(
      "local-ocr-unavailable",
      "ocr",
      OCR_REASON,
    );
  },
  async cancel(_operationId: string): Promise<void> {
    throw new EngineUnavailableError(
      "local-ocr-unavailable",
      "ocr",
      OCR_REASON,
    );
  },
});
