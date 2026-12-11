import { beforeEach, describe, expect, it, vi } from "vitest";
const storage = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: storage,
}));
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
import { decodeData, encodeData, repository } from "../services/repository";
import { INITIAL_DATA } from "../domain/models";
import { createBlockedTask } from "../domain/library";
import type { AppData, Book } from "../domain/models";
const book: Book = {
  id: "a",
  title: "Histoire",
  fileName: "histoire.pdf",
  uri: "file:///histoire.pdf",
  size: 123,
  createdAt: "2026-12-10",
  format: "pdf",
  storage: "persistent",
  status: "imported",
};
describe("Stockage VOXLIVRE", () => {
  beforeEach(() => vi.clearAllMocks());
  it("commence sans livre ni audio ni tâche", () => {
    expect(decodeData(null)).toEqual(INITIAL_DATA);
  });
  it("conserve les documents Android et les réglages", () => {
    const data: AppData = {
      ...INITIAL_DATA,
      books: [book],
      tasks: [createBlockedTask(book)],
      settings: { voiceId: "gabriel", rate: 1.4, pitch: 1.2, pauseMs: 800 },
    };
    expect(decodeData(encodeData(data, false))).toEqual(data);
  });
  it("migre une sauvegarde V1 et initialise les nouvelles collections V2", () => {
    const legacy = { books: [book], audio: [], tasks: [], settings: INITIAL_DATA.settings };
    expect(decodeData(JSON.stringify({ version: 1, data: legacy }))).toMatchObject({
      books: [book], audio: [], tasks: [], chapters: [], processing: {}, bookmarks: {}, exports: [],
      selectedBookId: null, selectedAudioId: null,
    });
  });
  it("ne conserve pas les URI blob temporaires ni leurs tâches après rechargement web", () => {
    const temporary: Book = {
      ...book,
      id: "temp",
      uri: "blob:temporary",
      storage: "session",
    };
    const data: AppData = {
      ...INITIAL_DATA,
      books: [book, temporary],
      tasks: [createBlockedTask(book), createBlockedTask(temporary)],
      audio: [
        {
          id: "audio",
          title: "Piste",
          fileName: "piste.mp3",
          uri: "blob:audio",
          size: 12,
          createdAt: "2026-12-10",
          storage: "session",
        },
      ],
    };
    const result = decodeData(encodeData(data, true));
    expect(result.books).toEqual([book]);
    expect(result.audio).toEqual([]);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].bookId).toBe(book.id);
  });
  it("rejette une sauvegarde incompatible au lieu de la vider silencieusement", () => {
    expect(() => decodeData('{"version":2,"data":{}}')).toThrow();
  });
  it("rejette une progression impossible", () => {
    const data = {
      ...INITIAL_DATA,
      tasks: [{ ...createBlockedTask(book), progress: 120 }],
    };
    expect(() => decodeData(JSON.stringify({ version: 1, data }))).toThrow();
  });
  it("borne les réglages récupérés", () => {
    const data = {
      ...INITIAL_DATA,
      settings: { voiceId: "unknown", rate: 8, pitch: 9, pauseMs: -1 },
    };
    expect(decodeData(JSON.stringify({ version: 1, data })).settings).toEqual({
      voiceId: "celeste",
      rate: 2,
      pitch: 1.5,
      pauseMs: 0,
    });
  });
  it("charge la vraie valeur renvoyée par le stockage", async () => {
    storage.getItem.mockResolvedValue(encodeData(INITIAL_DATA, false));
    expect(await repository.load()).toEqual(INITIAL_DATA);
  });
  it("sérialise les écritures pour éviter une ancienne sauvegarde tardive", async () => {
    const second = {
      ...INITIAL_DATA,
      settings: { ...INITIAL_DATA.settings, rate: 1.5 },
    };
    await Promise.all([repository.save(INITIAL_DATA), repository.save(second)]);
    expect(storage.setItem).toHaveBeenCalledTimes(2);
    expect(decodeData(storage.setItem.mock.calls[1][1]).settings.rate).toBe(
      1.5,
    );
  });
});
