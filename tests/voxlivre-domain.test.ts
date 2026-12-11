import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, INITIAL_DATA } from "../domain/models";
import type { Book, NarrationSettings } from "../domain/models";
import {
  createBlockedTask,
  detectBookFormat,
  formatBytes,
  titleFromFile,
  validateBookFile,
  validateSettings,
  VOICES,
} from "../domain/library";
import {
  EngineCancelledError,
  EngineUnavailableError,
  unavailableOcrEngine,
  unavailableTtsEngine,
} from "../services/engines";
import type { OcrRequest, TtsRequest } from "../services/engines";

const book: Book = {
  id: "book-real-file",
  title: "Le Petit Prince",
  fileName: "Le_Petit_Prince.epub",
  uri: "file:///documents/Le_Petit_Prince.epub",
  format: "epub",
  size: 4096,
  createdAt: "2026-12-10T20:00:00.000Z",
  status: "imported",
  storage: "persistent",
};

const ttsRequest: TtsRequest = {
  operationId: "tts-operation",
  text: "Bonjour.",
  settings: { ...DEFAULT_SETTINGS },
  outputMimeType: "audio/wav",
};

const ocrRequest: OcrRequest = {
  operationId: "ocr-operation",
  uri: "file:///documents/livre.pdf",
  mimeType: "application/pdf",
  language: "fr",
};

describe("données initiales", () => {
  it("ne contient aucun livre, audio ou résultat de démonstration", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      voiceId: "celeste",
      rate: 1,
      pitch: 1,
      pauseMs: 500,
    });
    expect(INITIAL_DATA).toEqual({
      books: [],
      audio: [],
      tasks: [],
      settings: DEFAULT_SETTINGS,
      selectedBookId: null,
      selectedAudioId: null,
      chapters: [],
      processing: {},
      bookmarks: {},
      exports: [],
    });
    expect(INITIAL_DATA.settings).not.toBe(DEFAULT_SETTINGS);
  });

  it("présente les trois voix comme des préréglages futurs indisponibles", () => {
    expect(VOICES.map((voice) => voice.id)).toEqual([
      "celeste",
      "gabriel",
      "camille",
    ]);
    for (const voice of VOICES) {
      expect(voice.name).toBeTruthy();
      expect(voice.description).toContain("Voix non disponible");
      expect(voice.tag).toBe("Bientôt");
    }
  });
});

describe("validation des métadonnées de livres", () => {
  it.each([
    ["livre.epub", "epub"],
    ["LIVRE.PDF", "pdf"],
    [" livre.EPUB ", "epub"],
    ["/documents/un.livre.pdf", "pdf"],
    ["C:\\Livres\\roman.EpUb", "epub"],
  ] as const)("détecte %s", (name, format) => {
    expect(detectBookFormat(name)).toBe(format);
    expect(validateBookFile(name, 1)).toEqual({ valid: true, format });
  });

  it.each([
    "",
    "   ",
    "livre",
    "livre.txt",
    "livre.mp3",
    "livre.epub.zip",
    "epub",
    "livre.pdf?download=1",
  ])("rejette l'extension invalide %s", (name) => {
    expect(detectBookFormat(name)).toBeNull();
    expect(validateBookFile(name, 1024)).toMatchObject({
      valid: false,
      error: expect.any(String),
    });
  });

  it.each([0, -1, NaN, Infinity, -Infinity, 1.5])(
    "rejette la taille invalide %s",
    (size) => {
      expect(validateBookFile("livre.pdf", size)).toMatchObject({
        valid: false,
        error: expect.any(String),
      });
    },
  );

  it("accepte exactement 100 Mio et rejette l'octet suivant", () => {
    const limit = 100 * 1024 * 1024;
    expect(validateBookFile("livre.epub", limit)).toEqual({
      valid: true,
      format: "epub",
    });
    expect(validateBookFile("livre.pdf", limit + 1)).toMatchObject({
      valid: false,
      error: expect.stringContaining("100"),
    });
  });
});

describe("titres et tailles lisibles", () => {
  it.each([
    ["Le_Petit-Prince.epub", "Le Petit Prince"],
    ["  Éloge  de la lenteur.PDF  ", "Éloge de la lenteur"],
    ["/documents/volume.2.pdf", "volume.2"],
    ["C:\\Livres\\Mon_livre.epub", "Mon livre"],
    ["Roman sans extension", "Roman sans extension"],
    ["", "Livre sans titre"],
    [".pdf", "Livre sans titre"],
  ])("extrait un titre depuis %s", (name, title) => {
    expect(titleFromFile(name)).toBe(title);
  });

  it.each([
    [0, "0 o"],
    [-10, "0 o"],
    [NaN, "0 o"],
    [Infinity, "0 o"],
    [500, "500 o"],
    [1024, "1 Ko"],
    [1536, "1,5 Ko"],
    [1024 ** 2, "1 Mo"],
    [1024 ** 3, "1 Go"],
  ])("formate %s octets", (bytes, formatted) => {
    expect(formatBytes(bytes)).toBe(formatted);
  });
});

describe("réglages de narration", () => {
  it("borne les valeurs inférieures et remplace une voix inconnue", () => {
    expect(
      validateSettings({
        voiceId: "inconnue",
        rate: -1,
        pitch: 0,
        pauseMs: -20,
      }),
    ).toEqual({
      voiceId: "celeste",
      rate: 0.5,
      pitch: 0.5,
      pauseMs: 0,
    });
  });

  it("borne les valeurs supérieures", () => {
    expect(
      validateSettings({
        voiceId: "gabriel",
        rate: 3,
        pitch: 2,
        pauseMs: 9000,
      }),
    ).toEqual({
      voiceId: "gabriel",
      rate: 2,
      pitch: 1.5,
      pauseMs: 2000,
    });
  });

  it.each([NaN, Infinity, -Infinity])(
    "remplace les nombres non finis %s par les valeurs par défaut",
    (value) => {
      expect(
        validateSettings({
          voiceId: "celeste",
          rate: value,
          pitch: value,
          pauseMs: value,
        }),
      ).toEqual(DEFAULT_SETTINGS);
    },
  );

  it.each(["celeste", "gabriel", "camille"])(
    "conserve le préréglage connu %s sans muter l'entrée",
    (voiceId) => {
      const input: NarrationSettings = {
        voiceId,
        rate: 1.25,
        pitch: 0.75,
        pauseMs: 1000,
      };
      const snapshot = { ...input };
      const validated = validateSettings(input);
      expect(validated).toEqual(snapshot);
      expect(input).toEqual(snapshot);
      expect(validated).not.toBe(input);
    },
  );
});

describe("conversions bloquées", () => {
  it("ne prétend ni avancer, ni réussir, ni générer un audio", () => {
    const before = { ...book };
    const task = createBlockedTask(book);
    expect(task).toMatchObject({
      bookId: book.id,
      bookTitle: book.title,
      status: "blocked",
      progress: 0,
    });
    expect(task.message).toContain(
      "moteur de synthèse vocale n’est pas intégré",
    );
    expect(task.message).toContain("Aucun audio");
    expect(task).not.toHaveProperty("audioId");
    expect(Number.isNaN(Date.parse(task.createdAt))).toBe(false);
    expect(book).toEqual(before);
  });

  it("crée des identifiants uniques même si l'horloge et l'aléa sont identiques", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1234567890);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const tasks = Array.from({ length: 100 }, () => createBlockedTask(book));
      expect(new Set(tasks.map((task) => task.id)).size).toBe(100);
      expect(
        tasks.every((task) => task.status === "blocked" && task.progress === 0),
      ).toBe(true);
    } finally {
      clock.mockRestore();
      random.mockRestore();
    }
  });
});

describe("moteurs locaux non intégrés", () => {
  it("découvre un TTS indisponible sans voix réellement installée", async () => {
    expect(unavailableTtsEngine.available).toBe(false);
    expect(await unavailableTtsEngine.discover()).toMatchObject({
      kind: "tts",
      available: false,
      unavailableReason: expect.any(String),
      capabilities: {
        voices: [],
        languages: [],
        outputMimeTypes: [],
        supportsProgress: false,
        supportsCancellation: false,
      },
    });
  });

  it("découvre un OCR indisponible sans format ou langue pris en charge", async () => {
    expect(unavailableOcrEngine.available).toBe(false);
    expect(await unavailableOcrEngine.discover()).toMatchObject({
      kind: "ocr",
      available: false,
      unavailableReason: expect.any(String),
      capabilities: {
        languages: [],
        inputMimeTypes: [],
        supportsProgress: false,
        supportsCancellation: false,
      },
    });
  });

  it("rejette la synthèse avec une erreur typée sans artefact ou progression", async () => {
    const onProgress = vi.fn();
    const result = unavailableTtsEngine.synthesize(ttsRequest, { onProgress });
    await expect(result).rejects.toBeInstanceOf(EngineUnavailableError);
    await expect(result).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      kind: "tts",
      engineId: unavailableTtsEngine.id,
    });
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("rejette l'OCR avec une erreur typée sans texte ou progression", async () => {
    const onProgress = vi.fn();
    const result = unavailableOcrEngine.recognize(ocrRequest, { onProgress });
    await expect(result).rejects.toBeInstanceOf(EngineUnavailableError);
    await expect(result).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      kind: "ocr",
      engineId: unavailableOcrEngine.id,
    });
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("ne confirme pas faussement une annulation prise en charge", async () => {
    await expect(
      unavailableTtsEngine.cancel(ttsRequest.operationId),
    ).rejects.toBeInstanceOf(EngineUnavailableError);
    await expect(
      unavailableOcrEngine.cancel(ocrRequest.operationId),
    ).rejects.toBeInstanceOf(EngineUnavailableError);
  });

  it("ne démarre rien et ne rapporte aucune réussite pour un signal déjà annulé", async () => {
    const controller = new AbortController();
    controller.abort();
    const onProgress = vi.fn();
    const options = { signal: controller.signal, onProgress };
    await expect(
      unavailableTtsEngine.synthesize(ttsRequest, options),
    ).rejects.toBeInstanceOf(EngineUnavailableError);
    await expect(
      unavailableOcrEngine.recognize(ocrRequest, options),
    ).rejects.toBeInstanceOf(EngineUnavailableError);
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("distingue l'erreur d'annulation destinée aux futurs moteurs intégrés", () => {
    const error = new EngineCancelledError("operation-cancelled");
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(EngineUnavailableError);
    expect(error).toMatchObject({
      name: "EngineCancelledError",
      code: "ENGINE_CANCELLED",
      operationId: "operation-cancelled",
    });
  });
});
