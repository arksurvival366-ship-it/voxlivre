import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import * as Notifications from "expo-notifications";
import { Modal, ActivityIndicator, Platform, View } from "react-native";
import {
  useAudioPlayer,
  useAudioPlayerStatus,
  setAudioModeAsync,
} from "expo-audio";
import type {
  AppData,
  AudioAsset,
  Book,
  NarrationSettings,
} from "../domain/models";
import { INITIAL_DATA } from "../domain/models";
import { validateSettings } from "../domain/library";
import type { ConversionTask } from "../domain/models";
import { repository } from "../services/repository";
import { pickAudio, pickBook, pickVoiceSample, exportAudio } from "../services/files";
import { extractBook } from "../services/book-extraction";
import { runConversion } from "../services/conversion";
import { createAudioExports, createZip } from "../services/audio-exports";
import { androidTtsEngine } from "../services/android-tts";
import type { NeuralVoicePack } from "../modules/voxlivre-local";
import { Button, C, F, Icon, Txt } from "../components/vox/ui";

function useAppController() {
  const [data, setData] = useState<AppData>(INITIAL_DATA);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nativeVoices, setNativeVoices] = useState<{ id: string; name: string; language: string }[]>([]);
  const [voicePacks, setVoicePacks] = useState<NeuralVoicePack[]>([]);
  const [voicePackBusy, setVoicePackBusy] = useState<string | null>(null);
  const [qwenModelStatus, setQwenModelStatus] = useState({ installed: false, downloadedBytes: 0, totalBytes: 883879808, modelName: "Qwen3-TTS 0.6B Base Q4_K_M" });
  const [qwenModelProgress, setQwenModelProgress] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const selectedAudioId = data.selectedAudioId;
  const selectedAudio =
    data.audio.find((a) => a.id === selectedAudioId) ?? null;
  const operations = useRef(new Map<string, AbortController>());
  const restoredBookmark = useRef<string | null>(null);
  const lastSavedSecond = useRef(-1);
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const notify = (title: string, message: string) =>
    setFeedback({ title, message });
  async function refreshVoices() {
    const result = await androidTtsEngine.discover();
    setNativeVoices([...result.capabilities.voices]);
    return result;
  }
  async function refreshVoicePacks() {
    const packs = await androidTtsEngine.listVoicePacks();
    setVoicePacks(packs);
    return packs;
  }
  async function refreshQwenModel() {
    const status = await androidTtsEngine.getQwenModelStatus();
    setQwenModelStatus(status);
    return status;
  }
  async function downloadQwenModel() {
    if (voicePackBusy) return;
    setVoicePackBusy("qwen-model");
    try {
      const operationId = `qwen-model-${Date.now().toString(36)}`;
      setQwenModelProgress(0);
      const status = await androidTtsEngine.downloadQwenModel(operationId, (percent) => setQwenModelProgress(percent));
      setQwenModelStatus(status);
      setQwenModelProgress(100);
      await refreshVoices();
      notify("Modèle vocal installé", "Qwen3-TTS est installé. Tu peux maintenant créer des voix personnelles et les utiliser hors connexion.");
    } catch (error) {
      notify("Téléchargement impossible", error instanceof Error ? error.message : "Le modèle Qwen3-TTS n'a pas pu être téléchargé.");
    } finally {
      setVoicePackBusy(null);
      setQwenModelProgress(null);
      void refreshQwenModel().catch(() => {});
    }
  }
  async function importCustomVoice() {
    if (voicePackBusy) return;
    if (!qwenModelStatus.installed) {
      notify("Modèle nécessaire", "Télécharge d'abord le modèle Qwen3-TTS pour créer une voix personnelle.");
      return;
    }
    try {
      const sample = await pickVoiceSample();
      if (!sample) return;
      setVoicePackBusy("qwen-create");
      const operationId = `qwen-voice-${Date.now().toString(36)}`;
      await androidTtsEngine.createQwenVoice(sample.uri, sample.title, operationId);
      await refreshVoices();
      notify("Voix personnelle créée", `« ${sample.title} » est prête. L'échantillon et son profil sont conservés localement.`);
    } catch (error) {
      notify("Import de voix impossible", error instanceof Error ? error.message : "Le MP3 n'a pas pu être transformé en profil vocal.");
    } finally {
      setVoicePackBusy(null);
    }
  }
  async function deleteCustomVoice(voiceId: string) {
    if (voicePackBusy) return;
    setVoicePackBusy(voiceId);
    try {
      await androidTtsEngine.deleteQwenVoice(voiceId);
      const refreshed = await refreshVoices();
      if (data.settings.voiceId === voiceId) {
        const remaining = refreshed.capabilities.voices.find((voice) => voice.id !== voiceId);
        saveSettings({ ...data.settings, voiceId: remaining?.id ?? "celeste" }, false);
      }
      notify("Voix supprimée", "Le profil vocal et ses fichiers ont été supprimés du stockage local.");
    } catch (error) {
      notify("Suppression impossible", error instanceof Error ? error.message : "Le profil vocal n'a pas pu être supprimé.");
    } finally {
      setVoicePackBusy(null);
    }
  }
  async function downloadVoicePack(packId: string) {
    if (voicePackBusy) return;
    setVoicePackBusy(packId);
    try {
      await androidTtsEngine.downloadVoicePack(packId);
      await refreshVoicePacks();
      await refreshVoices();
      notify("Voix installée", "Le pack neuronal est installé. Il peut maintenant être sélectionné dans le Studio, même en mode avion.");
    } catch (error) {
      notify("Téléchargement impossible", error instanceof Error ? error.message : "Le pack vocal n'a pas pu être installé.");
    } finally {
      setVoicePackBusy(null);
    }
  }
  async function deleteVoicePack(packId: string) {
    if (voicePackBusy) return;
    setVoicePackBusy(packId);
    try {
      await androidTtsEngine.deleteVoicePack(packId);
      await refreshVoicePacks();
      const refreshed = await refreshVoices();
      if (data.settings.voiceId.startsWith(`neural:${packId}:`)) {
        saveSettings({ ...data.settings, voiceId: refreshed.capabilities.voices[0]?.id ?? "celeste" }, false);
      }
      notify("Pack supprimé", "Le modèle vocal a été supprimé du stockage local.");
    } catch (error) {
      notify("Suppression impossible", error instanceof Error ? error.message : "Le pack vocal n'a pas pu être supprimé.");
    } finally {
      setVoicePackBusy(null);
    }
  }
  useEffect(() => {
    repository
      .load()
      .then(setData)
      .catch(() => {
        setLoadFailed(true);
        notify(
          "Sauvegarde non chargée",
          "Vos données enregistrées n’ont pas pu être lues. Elles ne seront pas écrasées. Rechargez l’application pour réessayer.",
        );
      })
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (!ready) return;
    void refreshVoices().catch(() => setNativeVoices([]));
    void refreshVoicePacks().catch(() => setVoicePacks([]));
    void refreshQwenModel().catch(() => setQwenModelStatus((status) => ({ ...status, installed: false })));
  }, [ready]);
  useEffect(() => {
    if (!ready || loadFailed) return;
    repository
      .save(data)
      .catch(() =>
        notify(
          "Enregistrement impossible",
          "Les changements restent disponibles dans cette session, mais n’ont pas pu être sauvegardés.",
        ),
      );
  }, [data, ready, loadFailed]);
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" }).catch(() => {});
  }, []);
  useEffect(() => {
    try {
      player.pause();
      player.replace(selectedAudio ? { uri: selectedAudio.uri } : null);
    } catch {
      notify(
        "Lecture impossible",
        "Ce fichier ne peut pas être ouvert. Importez un autre fichier MP3 ou WAV.",
      );
    }
  }, [selectedAudio?.uri, player]);
  useEffect(() => {
    restoredBookmark.current = null;
    lastSavedSecond.current = -1;
    if (selectedAudio && Platform.OS !== "web") {
      player.setActiveForLockScreen(true, { title: selectedAudio.title, artist: "VOXLIVRE AI" }, { showSeekBackward: true, showSeekForward: true, seekBackwardIntervalSeconds: 15, seekForwardIntervalSeconds: 15 });
    } else {
      player.clearLockScreenControls();
    }
    return () => { if (Platform.OS !== "web") player.clearLockScreenControls(); };
  }, [selectedAudio?.id, player]);
  useEffect(() => {
    if (!selectedAudio || !status.isLoaded || restoredBookmark.current === selectedAudio.id) return;
    restoredBookmark.current = selectedAudio.id;
    const bookmark = data.bookmarks[selectedAudio.id];
    if (bookmark && bookmark.position > 0 && status.duration > 0) {
      player.setPlaybackRate(bookmark.rate);
      void player.seekTo(Math.min(bookmark.position, status.duration)).catch(() => {});
    }
  }, [selectedAudio?.id, status.isLoaded, status.duration, data.bookmarks, player]);
  useEffect(() => {
    if (!selectedAudio || !status.isLoaded) return;
    const second = Math.floor(status.currentTime || 0);
    if (second === lastSavedSecond.current || second < 0) return;
    lastSavedSecond.current = second;
    setData((d) => ({ ...d, bookmarks: { ...d.bookmarks, [selectedAudio.id]: { position: status.currentTime || 0, duration: status.duration || 0, rate: status.playbackRate || 1, updatedAt: new Date().toISOString() } } }));
  }, [selectedAudio?.id, status.currentTime, status.duration, status.playbackRate, status.isLoaded]);
  useEffect(() => {
    if (selectedAudio && status.error)
      notify(
        "Fichier audio illisible",
        "Le chargement a échoué. Le fichier est peut-être corrompu ou son format n’est pas pris en charge. Vous pouvez importer un autre fichier audio.",
      );
  }, [selectedAudio?.id, status.error]);
  async function importBook(): Promise<Book | null> {
    if (busy || !ready || loadFailed) return null;
    setBusy(true);
    try {
      const book = await pickBook();
      if (book) setData((d) => ({ ...d, books: [book, ...d.books], selectedBookId: book.id }));
      return book;
    } catch (error) {
      notify(
        "Import impossible",
        error instanceof Error
          ? error.message
          : "Le fichier n’a pas pu être importé.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function importAudio(): Promise<AudioAsset | null> {
    if (busy || !ready || loadFailed) return null;
    setBusy(true);
    try {
      const audio = await pickAudio();
      if (audio) {
        setData((d) => ({ ...d, audio: [audio, ...d.audio], selectedAudioId: audio.id }));
      }
      return audio;
    } catch (error) {
      notify(
        "Import impossible",
        error instanceof Error
          ? error.message
          : "Le fichier audio n’a pas pu être importé.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  }
  function saveSettings(settings: NarrationSettings, showNotice = true) {
    if (loadFailed) return;
    setData((d) => ({ ...d, settings: validateSettings(settings) }));
    if (showNotice) notify(
      "Réglages enregistrés",
      "Votre profil de narration est conservé sur cet appareil et s’applique à la prochaine conversion disponible.",
    );
  }
  async function prepare(book: Book, settings: NarrationSettings = data.settings) {
    if (loadFailed || !ready) return;
    if (Platform.OS === "android") {
      try {
        let permission = await Notifications.getPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) {
          permission = await Notifications.requestPermissionsAsync();
        }
        if (!permission.granted) {
          notify("Notifications désactivées", "La conversion peut continuer, mais Android n’affichera pas les notifications de progression. Autorisez les notifications de VOXLIVRE dans les réglages du téléphone.");
        }
      } catch {
        notify("Notifications indisponibles", "La conversion reste possible, mais vérifiez l’autorisation des notifications Android.");
      }
    }
    const id = `conversion-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    const task: ConversionTask = { id, bookId: book.id, bookTitle: book.title, status: "running", progress: 0, createdAt: new Date().toISOString(), message: "Extraction locale du texte en cours.", settings: validateSettings(settings), audioIds: [], completedChapterIds: [] };
    const controller = new AbortController();
    operations.current.set(id, controller);
    setData((d) => ({ ...d, selectedBookId: book.id, tasks: [task, ...d.tasks], processing: { ...d.processing, [book.id]: { status: "extracting", progress: 0, method: book.format === "epub" ? "epub" : "pdf-text", chapterCount: 0, message: "Analyse locale du livre…", updatedAt: new Date().toISOString() } } }));
    let conversionCompleted = false;
    let conversionMessage = "La conversion a été interrompue.";
    try { androidTtsEngine.startConversionForeground(id, book.title); } catch { /* Foreground notification is Android-only; keep the normal conversion path usable. */ }
    try {
      const extraction = await extractBook(book, { operationId: id, signal: controller.signal, onProgress: (progress, message) => { try { androidTtsEngine.updateConversionForeground(id, book.title, Math.round(progress * 0.25), message); } catch {} setData((d) => ({ ...d, processing: { ...d.processing, [book.id]: { status: "extracting", progress, method: book.format === "epub" ? "epub" : "pdf-text", chapterCount: 0, message, updatedAt: new Date().toISOString() } } })); } });
      setData((d) => ({ ...d, chapters: [...d.chapters.filter((chapter) => chapter.bookId !== book.id), ...extraction.chapters], processing: { ...d.processing, [book.id]: extraction.processing } }));
      const readyTask: ConversionTask = { ...task, status: "queued", message: `Texte extrait · ${extraction.chapters.length} chapitre(s). Vérification du moteur vocal local…` };
      setData((d) => ({ ...d, tasks: d.tasks.map((item) => item.id === id ? readyTask : item) }));
      const result = await runConversion({ book, chapters: extraction.chapters, task: readyTask, settings: validateSettings(settings), existingAudio: data.audio, signal: controller.signal,
        onTask: async (next) => { try { androidTtsEngine.updateConversionForeground(id, book.title, Math.round(25 + next.progress * 0.75), next.message); } catch {} setData((d) => ({ ...d, tasks: d.tasks.map((item) => item.id === id ? next : item) })); },
        onAudio: async (audio) => setData((d) => ({ ...d, audio: [audio, ...d.audio.filter((item) => item.id !== audio.id)], selectedAudioId: audio.id })),
      });
      conversionCompleted = result.status === "completed";
      conversionMessage = result.message;
      if (extraction.warnings.length) notify("Analyse terminée avec des limites", extraction.warnings.join("\n"));
      else if (result.status === "blocked") notify("Livre prêt · moteur indisponible", `${extraction.chapters.length} chapitre(s) extraits et enregistrés. ${result.message}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "L’analyse du livre a échoué.";
      conversionMessage = message;
      setData((d) => ({ ...d, processing: { ...d.processing, [book.id]: { status: "failed", progress: 0, method: book.format === "epub" ? "epub" : "pdf-text", chapterCount: 0, message, updatedAt: new Date().toISOString() } }, tasks: d.tasks.map((item) => item.id === id ? { ...item, status: controller.signal.aborted ? "cancelled" : "failed", message } : item) }));
      notify("Analyse impossible", message);
    } finally { try { androidTtsEngine.finishConversionForeground(id, book.title, conversionCompleted, conversionMessage); } catch {} operations.current.delete(id); }
  }
  function cancelTask(id: string) {
    operations.current.get(id)?.abort();
    setData((d) => ({
      ...d,
      tasks: d.tasks.map((t) =>
        t.id === id
          ? { ...t, status: "cancelled", message: "Préparation annulée." }
          : t,
      ),
    }));
  }
  async function share(audio: AudioAsset) {
    try {
      await exportAudio(audio);
    } catch (error) {
      notify(
        "Export impossible",
        error instanceof Error
          ? error.message
          : "Le fichier n’a pas pu être exporté.",
      );
    }
  }
  async function seek(seconds: number) {
    try {
      await player.seekTo(Math.max(0, Math.min(seconds, status.duration)));
    } catch {
      notify(
        "Lecture indisponible",
        "Impossible de déplacer la lecture de ce fichier.",
      );
    }
  }
  async function makeExport(audio: AudioAsset, format: "mp3" | "wav") {
    try {
      const artifacts = await createAudioExports(audio, { format });
      setData((d) => ({ ...d, exports: [...artifacts, ...d.exports] }));
      notify("Export créé", `${artifacts.length} fichier(s) ${format.toUpperCase()} enregistré(s).`);
    } catch (error) { notify("Export impossible", error instanceof Error ? error.message : "Le fichier n’a pas pu être encodé."); }
  }
  async function makeZip() {
    try {
      const artifact = await createZip(data.audio, data.exports);
      setData((d) => ({ ...d, exports: [artifact, ...d.exports] }));
      notify("Archive créée", `${artifact.fileName} · ${artifact.size} octets`);
    } catch (error) { notify("Archive impossible", error instanceof Error ? error.message : "Le ZIP n’a pas pu être créé."); }
  }
  async function shareExport(artifact: AppData["exports"][number]) {
    try { await exportAudio(artifact); }
    catch (error) { notify("Partage impossible", error instanceof Error ? error.message : "Le fichier n’a pas pu être partagé."); }
  }
  async function togglePlayback() {
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      if (status.didJustFinish) await player.seekTo(0);
      player.play();
    } catch {
      notify(
        "Lecture impossible",
        "Ce fichier audio ne peut pas être lu sur cet appareil. Essayez un fichier MP3 ou WAV.",
      );
    }
  }
  return {
    data,
    ready,
    busy,
    nativeVoices,
    voicePacks,
    voicePackBusy,
    qwenModelStatus,
    qwenModelProgress,
    refreshVoices,
    refreshQwenModel,
    downloadQwenModel,
    importCustomVoice,
    deleteCustomVoice,
    refreshVoicePacks,
    downloadVoicePack,
    deleteVoicePack,
    loadFailed,
    feedback,
    setFeedback,
    notify,
    importBook,
    importAudio,
    saveSettings,
    selectBook: (id: string) => setData((d) => ({ ...d, selectedBookId: id })),
    prepare,
    cancelTask,
    share,
    makeExport,
    makeZip,
    shareExport,
    selectedAudio,
    selectAudio: (id: string) => setData((d) => ({ ...d, selectedAudioId: id })),
    player,
    status,
    seek,
    togglePlayback,
  };
}
type AppContextType = ReturnType<typeof useAppController>;
const Context = createContext<AppContextType | null>(null);
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: C.bg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator color={C.purple} />
      </View>
    );
  return <MountedAppProvider>{children}</MountedAppProvider>;
}
function MountedAppProvider({ children }: { children: React.ReactNode }) {
  const value = useAppController();
  return (
    <Context.Provider value={value}>
      {children}
      <Modal
        transparent
        animationType="fade"
        visible={!!value.feedback}
        onRequestClose={() => value.setFeedback(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "#000000B8",
            alignItems: "center",
            justifyContent: "center",
            padding: 26,
          }}
        >
          <View
            style={{
              backgroundColor: C.panel,
              borderColor: C.border,
              borderWidth: 1,
              borderRadius: 24,
              padding: 24,
              width: "100%",
              maxWidth: 420,
            }}
          >
            <Icon
              name="information-circle-outline"
              color={C.purple}
              size={30}
            />
            <Txt style={{ fontFamily: F.bold, fontSize: 20, marginTop: 16 }}>
              {value.feedback?.title}
            </Txt>
            <Txt
              style={{
                fontSize: 14,
                lineHeight: 23,
                color: C.muted,
                marginTop: 12,
                marginBottom: 24,
              }}
            >
              {value.feedback?.message}
            </Txt>
            <Button label="Compris" onPress={() => value.setFeedback(null)} />
          </View>
        </View>
      </Modal>
    </Context.Provider>
  );
}
export function useApp() {
  const value = useContext(Context);
  if (!value) throw new Error("AppProvider manquant.");
  return value;
}
