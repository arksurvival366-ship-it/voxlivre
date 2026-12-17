import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import {
  EngineCancelledError,
  EngineUnavailableError,
  type TtsEngine,
  type TtsCapabilities,
  type TtsRequest,
  type EngineOperationOptions,
  type AudioArtifact,
} from './engines';
import type { NeuralVoicePack } from '../modules/voxlivre-local';

interface NativeVoice {
  id: string;
  name: string;
  language: string;
  installed: boolean;
  networkRequired: boolean;
  gender: 'female' | 'male' | 'unknown';
  engine?: 'android' | 'sherpa-onnx' | 'qwen3';
}
interface NativeAudio {
  uri: string;
  size: number;
  durationMs: number;
  sampleRate: number;
  channels: number;
}
interface NativeTts {
  listOfflineVoices(): Promise<{ voices: NativeVoice[]; engine: string; maxInputLength: number }>;
  getQwenModelStatus(): Promise<{ installed: boolean; downloadedBytes: number; totalBytes: number; modelName: string }>;
  listQwenVoices(): Promise<NativeVoice[]>;
  downloadQwenModel(operationId: string): Promise<{ installed: boolean; downloadedBytes: number; totalBytes: number; modelName: string }>;
  createQwenVoice(sourceUri: string, name: string, operationId: string): Promise<NativeVoice>;
  deleteQwenVoice(voiceId: string): Promise<{ id: string; deleted: boolean }>;
  synthesizeQwen(options: { operationId: string; text: string; voiceId: string }): Promise<NativeAudio>;
  listNeuralVoicePacks(): Promise<NeuralVoicePack[]>;
  listNeuralVoices(): Promise<NativeVoice[]>;
  downloadVoicePack(packId: string): Promise<{ id: string; installed: boolean }>;
  deleteVoicePack(packId: string): Promise<{ id: string; installed: boolean }>;
  synthesizeNeural(options: { operationId: string; text: string; voiceId: string; rate: number; pitch: number }): Promise<NativeAudio>;
  synthesize(options: { operationId: string; text: string; voiceId: string; rate: number; pitch: number }): Promise<NativeAudio>;
  cancel(id: string): Promise<void>;
  startConversionForeground(taskId: string, title: string): void;
  updateConversionForeground(taskId: string, title: string, percent: number, message: string): void;
  finishConversionForeground(taskId: string, title: string, completed: boolean, message: string): void;
  addListener(event: string, listener: (event: { operationId: string; percent: number; message: string; stage?: string }) => void): { remove(): void };
}

export class AndroidTtsEngine implements TtsEngine {
  readonly id = 'android-local';
  available = false;
  maxInputLength = 1800;
  capabilities: TtsCapabilities = {
    languages: [],
    voices: [],
    outputMimeTypes: [],
    supportsProgress: true,
    supportsCancellation: true,
  };

  private get module() {
    return Platform.OS === 'android'
      ? requireOptionalNativeModule<NativeTts>('VoxlivreLocal')
      : null;
  }

  async discover() {
    const module = this.module;
    let reason = 'La synthèse locale nécessite une build Android personnalisée avec le module VOXLIVRE. Elle n’est pas disponible dans Expo Go ni dans l’aperçu web.';
    const voices: NativeVoice[] = [];
    if (module) {
      try {
        const result = await module.listOfflineVoices();
        voices.push(...result.voices
          .filter((voice) => voice.installed && !voice.networkRequired && /^fr(?:-|_)?/i.test(voice.language))
          .map((voice) => ({ ...voice, id: `android:${voice.id}`, engine: 'android' as const })));
        this.maxInputLength = Math.max(100, Math.min(1800, result.maxInputLength));
      } catch (error) {
        reason = error instanceof Error ? error.message : 'Le moteur Android ne répond pas.';
      }
      try {
        const neural = await module.listNeuralVoices();
        voices.push(...neural.filter((voice) => voice.installed && !voice.networkRequired));
      } catch {
        // A missing/uninstalled sherpa pack must not hide working Android system voices.
      }
      try {
        const custom = await module.listQwenVoices();
        voices.push(...custom.filter((voice) => voice.installed && !voice.networkRequired));
      } catch {
        // Profiles are optional until the local Qwen model has been installed.
      }
    }
    const unique = [...new Map(voices.map((voice) => [voice.id, voice])).values()];
    this.capabilities = {
      languages: unique.length ? ['fr-FR'] : [],
      voices: unique.map(({ id, name, language }) => ({ id, name, language })),
      outputMimeTypes: unique.length ? ['audio/wav'] : [],
      supportsProgress: true,
      supportsCancellation: true,
    };
    this.available = unique.length > 0;
    if (!this.available && module) {
      reason = 'Aucune voix française hors connexion disponible. Installez un pack neuronal VOXLIVRE ou les données vocales françaises dans Android.';
    }
    return {
      id: this.id,
      name: 'Synthèse vocale locale Android',
      kind: 'tts' as const,
      available: this.available,
      capabilities: this.capabilities,
      ...(!this.available ? { unavailableReason: reason } : {}),
    };
  }

  async getQwenModelStatus() {
    if (!this.module) return { installed: false, downloadedBytes: 0, totalBytes: 0, modelName: 'Qwen3-TTS 0.6B Base Q4_K_M' };
    return this.module.getQwenModelStatus();
  }

  async downloadQwenModel(operationId: string, onProgress?: (percent: number, message: string) => void) {
    if (!this.module) throw new Error('Le moteur Qwen3 nécessite une build Android personnalisée de VOXLIVRE.');
    const module = this.module;
    const listener = module.addListener('onNativeProgress', (event) => {
      if (event.operationId === operationId) onProgress?.(event.percent, event.message);
    });
    try {
      return await module.downloadQwenModel(operationId);
    } finally {
      listener.remove();
    }
  }

  async createQwenVoice(sourceUri: string, name: string, operationId: string) {
    if (!this.module) throw new Error('Les voix personnelles nécessitent une build Android personnalisée de VOXLIVRE.');
    return this.module.createQwenVoice(sourceUri, name, operationId);
  }

  async deleteQwenVoice(voiceId: string) {
    if (!this.module) throw new Error('Les voix personnelles nécessitent une build Android personnalisée de VOXLIVRE.');
    return this.module.deleteQwenVoice(voiceId);
  }

  async listVoicePacks(): Promise<NeuralVoicePack[]> {

    if (!this.module) return [];
    return this.module.listNeuralVoicePacks();
  }

  async downloadVoicePack(packId: string): Promise<void> {
    if (!this.module) throw new Error('Les packs vocaux nécessitent une build Android personnalisée de VOXLIVRE AI.');
    await this.module.downloadVoicePack(packId);
  }

  async deleteVoicePack(packId: string): Promise<void> {
    if (!this.module) throw new Error('Les packs vocaux nécessitent une build Android personnalisée de VOXLIVRE AI.');
    await this.module.deleteVoicePack(packId);
  }

  async synthesize(request: TtsRequest, options?: EngineOperationOptions): Promise<AudioArtifact> {
    const discovery = await this.discover();
    const module = this.module;
    if (!discovery.available || !module) {
      throw new EngineUnavailableError(this.id, 'tts', discovery.unavailableReason ?? 'Moteur indisponible.');
    }
    if (options?.signal?.aborted) throw new EngineCancelledError(request.operationId);
    if (request.outputMimeType !== 'audio/wav') {
      throw new Error('Le moteur local produit des WAV ; la conversion MP3 est une étape distincte.');
    }
    const voice = discovery.capabilities.voices.find((candidate) => candidate.id === request.settings.voiceId);
    if (!voice) throw new Error('Choisissez une voix française locale installée avant de lancer la conversion.');

    const listener = module.addListener('onNativeProgress', (event) => {
      if (event.operationId === request.operationId) {
        options?.onProgress?.({
          operationId: request.operationId,
          stage: 'synthesizing',
          percent: event.percent,
          message: event.message,
        });
      }
    });
    const abort = () => { void module.cancel(request.operationId).catch(() => {}); };
    options?.signal?.addEventListener('abort', abort);
    try {
      const args = {
        operationId: request.operationId,
        text: request.text,
        voiceId: voice.id.startsWith('neural:') ? voice.id : voice.id.slice(8),
        rate: request.settings.rate,
        pitch: request.settings.pitch,
      };
      const result = voice.id.startsWith('qwen:')
        ? await module.synthesizeQwen({
            operationId: request.operationId,
            text: request.text,
            voiceId: voice.id,
          })
        : voice.id.startsWith('neural:')
          ? await module.synthesizeNeural(args)
          : await module.synthesize(args);
      if (options?.signal?.aborted) throw new EngineCancelledError(request.operationId);
      if (result.size <= 44 || result.durationMs <= 0) throw new Error('Le moteur n’a pas produit un fichier WAV valide.');
      return {
        uri: result.uri,
        size: result.size,
        fileName: `${request.operationId}.wav`,
        mimeType: 'audio/wav',
        durationMs: result.durationMs,
        storage: 'persistent',
        createdAt: new Date().toISOString(),
      };
    } finally {
      listener.remove();
      options?.signal?.removeEventListener('abort', abort);
    }
  }

  startConversionForeground(taskId: string, title: string) {
    this.module?.startConversionForeground(taskId, title);
  }

  updateConversionForeground(taskId: string, title: string, percent: number, message: string) {
    this.module?.updateConversionForeground(taskId, title, percent, message);
  }

  finishConversionForeground(taskId: string, title: string, completed: boolean, message: string) {
    this.module?.finishConversionForeground(taskId, title, completed, message);
  }

  async cancel(operationId: string) {
    await this.module?.cancel(operationId);
  }
}

export const androidTtsEngine = new AndroidTtsEngine();
