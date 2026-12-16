import { requireOptionalNativeModule } from 'expo';

export interface OfflineVoice {
  /** Identifiant Android brut (voice.name), sans préfixe android:. */
  id: string;
  name: string;
  language: string;
  networkRequired: boolean;
  installed: boolean;
  gender: 'female' | 'male' | 'unknown';
  engine?: 'android' | 'sherpa-onnx' | 'qwen3';
}

export interface OfflineVoicesResult {
  voices: OfflineVoice[];
  engine: string;
  maxInputLength: number;
}

export interface NeuralVoicePack {
  id: string;
  name: string;
  language: string;
  description: string;
  installed: boolean;
  downloadUrl: string;
  voices: { id: number; name: string; gender: 'female' | 'male' }[];
}

export interface QwenModelStatus {
  installed: boolean;
  downloadedBytes: number;
  totalBytes: number;
  modelName: string;
}

export interface SynthesizeRequest {
  operationId: string;
  text: string;
  voiceId: string;
  rate: number;
  pitch: number;
}

export interface AudioResult {
  uri: string;
  size: number;
  durationMs: number;
  sampleRate: number;
  channels: number;
}

export interface PdfPage {
  number: number;
  text: string;
  method: 'text' | 'ocr';
}

export interface PdfResult {
  pages: PdfPage[];
  warnings: string[];
  ocrPages: number;
}

export interface NativeProgress {
  operationId: string;
  stage: 'synthesizing' | 'recognizing' | 'reading' | 'writing' | 'downloading';
  /** 0–100, d'après caractères/pages/horodatages réels, jamais un minuteur. */
  percent: number;
  message: string;
}

export interface VoxlivreLocalModule {
  listOfflineVoices(): Promise<OfflineVoicesResult>;
  getQwenModelStatus(): Promise<QwenModelStatus>;
  listQwenVoices(): Promise<OfflineVoice[]>;
  downloadQwenModel(operationId: string): Promise<QwenModelStatus>;
  createQwenVoice(sourceUri: string, name: string, operationId: string): Promise<OfflineVoice>;
  deleteQwenVoice(voiceId: string): Promise<{ id: string; deleted: boolean }>;
  synthesizeQwen(request: { operationId: string; text: string; voiceId: string }): Promise<AudioResult>;
  listNeuralVoicePacks(): Promise<NeuralVoicePack[]>;
  listNeuralVoices(): Promise<OfflineVoice[]>;
  downloadVoicePack(packId: string): Promise<{ id: string; installed: boolean }>;
  deleteVoicePack(packId: string): Promise<{ id: string; installed: boolean }>;
  synthesizeNeural(request: SynthesizeRequest): Promise<AudioResult>;
  synthesize(request: SynthesizeRequest): Promise<AudioResult>;
  extractPdf(uri: string, operationId: string, ocrEnabled: boolean): Promise<PdfResult>;
  decodeAudio(uri: string, operationId: string): Promise<AudioResult>;
  cancel(operationId: string): Promise<void>;
  addListener(
    eventName: 'onNativeProgress',
    listener: (event: NativeProgress) => void,
  ): { remove(): void };
}

/** null dans Expo Go, sur le web/iOS et si le module n'est pas lié au binaire. */
const VoxlivreLocal =
  requireOptionalNativeModule<VoxlivreLocalModule>('VoxlivreLocal');

export default VoxlivreLocal;
