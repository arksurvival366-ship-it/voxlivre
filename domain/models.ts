export type BookFormat = "epub" | "pdf";
export type StorageMode = "persistent" | "session";
export interface Book {
  id: string;
  title: string;
  fileName: string;
  uri: string;
  format: BookFormat;
  size: number;
  createdAt: string;
  status: "imported";
  storage: StorageMode;
}
export interface Chapter {
  id: string;
  bookId: string;
  index: number;
  title: string;
  text: string;
  paragraphs: string[];
  sourcePages?: number[];
}
export interface BookProcessing {
  status: "idle" | "extracting" | "ready" | "failed";
  progress: number;
  method: "epub" | "pdf-text" | "ocr" | "mixed";
  chapterCount: number;
  message: string;
  updatedAt: string;
}
export interface AudioAsset {
  id: string;
  title: string;
  fileName: string;
  uri: string;
  size: number;
  createdAt: string;
  storage: StorageMode;
  bookId?: string;
  chapterId?: string;
  chapterIndex?: number;
  durationSeconds?: number;
  origin?: "imported" | "generated";
}
export interface NarrationSettings {
  voiceId: string;
  rate: number;
  pitch: number;
  pauseMs: number;
}
export interface ConversionTask {
  id: string;
  bookId: string;
  bookTitle: string;
  status:
    | "blocked"
    | "queued"
    | "running"
    | "completed"
    | "failed"
    | "cancelled";
  progress: number;
  createdAt: string;
  message: string;
  audioId?: string;
  audioIds?: string[];
  completedChapterIds?: string[];
  settings?: NarrationSettings;
}
export interface PlaybackBookmark {
  position: number;
  duration: number;
  rate: number;
  updatedAt: string;
}
export interface ExportArtifact {
  id: string;
  title: string;
  fileName: string;
  uri: string;
  size: number;
  createdAt: string;
  storage: StorageMode;
  format: "wav" | "mp3" | "zip";
  sourceAudioIds: string[];
}
export interface AppData {
  books: Book[];
  audio: AudioAsset[];
  tasks: ConversionTask[];
  settings: NarrationSettings;
  selectedBookId: string | null;
  selectedAudioId: string | null;
  chapters: Chapter[];
  processing: Record<string, BookProcessing>;
  bookmarks: Record<string, PlaybackBookmark>;
  exports: ExportArtifact[];
}
export const DEFAULT_SETTINGS: NarrationSettings = {
  voiceId: "celeste",
  rate: 1,
  pitch: 1,
  pauseMs: 500,
};
export const INITIAL_DATA: AppData = {
  books: [],
  audio: [],
  tasks: [],
  settings: { ...DEFAULT_SETTINGS },
  selectedBookId: null,
  selectedAudioId: null,
  chapters: [],
  processing: {},
  bookmarks: {},
  exports: [],
};
