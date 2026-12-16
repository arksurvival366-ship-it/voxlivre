import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { AudioAsset, Book } from "../domain/models";
import { titleFromFile, validateBookFile } from "../domain/library";

const id = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
async function preserve(
  asset: DocumentPicker.DocumentPickerAsset,
  key: string,
) {
  if (Platform.OS === "web") {
    return {
      uri: asset.file ? URL.createObjectURL(asset.file) : asset.uri,
      storage: "session" as const,
    };
  }
  const directory = new Directory(Paths.document, "voxlivre");
  directory.create({ idempotent: true, intermediates: true });
  const destination = new File(
    directory,
    `${key}.${asset.name.split(".").pop()?.toLowerCase() ?? "bin"}`,
  );
  new File(asset.uri).copy(destination);
  if (!destination.exists)
    throw new Error("Le fichier n’a pas pu être conservé sur cet appareil.");
  return { uri: destination.uri, storage: "persistent" as const };
}
function sizeOf(asset: DocumentPicker.DocumentPickerAsset) {
  if (asset.file) return asset.file.size;
  if (asset.size !== undefined) return asset.size;
  return Platform.OS === "web" ? 0 : new File(asset.uri).size;
}
export async function pickBook(): Promise<Book | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type:
      Platform.OS === "web"
        ? ["application/pdf", "application/epub+zip", ".epub", ".pdf"]
        : "*/*",
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const size = sizeOf(asset);
  const validation = validateBookFile(asset.name, size);
  if (!validation.valid || !validation.format)
    throw new Error(validation.error ?? "Fichier non pris en charge.");
  const key = id();
  const local = await preserve(asset, key);
  return {
    id: key,
    title: titleFromFile(asset.name),
    fileName: asset.name,
    size,
    format: validation.format,
    createdAt: new Date().toISOString(),
    status: "imported",
    ...local,
  };
}
export interface VoiceSampleAsset {
  uri: string;
  title: string;
  fileName: string;
  size: number;
}

export async function pickVoiceSample(): Promise<VoiceSampleAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === "web" ? ["audio/mpeg", ".mp3"] : ["audio/mpeg", "audio/*"],
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!/\.mp3$/i.test(asset.name)) {
    throw new Error("Choisissez un échantillon MP3. Il doit durer entre 3 et 30 secondes.");
  }
  const size = sizeOf(asset);
  if (size <= 0 || size > 10 * 1024 * 1024) {
    throw new Error("Le MP3 doit contenir des données et ne pas dépasser 10 Mo. Un échantillon de 3 à 30 secondes suffit.");
  }
  return {
    // DocumentPicker copies this sample to its temporary cache; the native
    // voice-profile manager keeps only its normalized reference WAV and embedding.
    uri: asset.uri,
    title: titleFromFile(asset.name),
    fileName: asset.name,
    size,
  };
}

export async function pickAudio(): Promise<AudioAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type:
      Platform.OS === "web"
        ? ["audio/*", ".mp3", ".m4a", ".wav", ".ogg", ".aac", ".flac"]
        : "*/*",
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!/\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(asset.name))
    throw new Error("Choisissez un fichier MP3, M4A, WAV, OGG, AAC ou FLAC.");
  const size = sizeOf(asset);
  if (size <= 0 || size > 250 * 1024 * 1024)
    throw new Error(
      "Le fichier audio doit contenir des données et ne pas dépasser 250 Mo.",
    );
  const key = id();
  const local = await preserve(asset, key);
  return {
    id: key,
    title: titleFromFile(asset.name),
    fileName: asset.name,
    size,
    createdAt: new Date().toISOString(),
    ...local,
  };
}
export async function exportAudio(audio: AudioAsset) {
  if (Platform.OS === "web") {
    const anchor = document.createElement("a");
    anchor.href = audio.uri;
    anchor.download = audio.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return;
  }
  if (!(await Sharing.isAvailableAsync()))
    throw new Error(
      "Le partage de fichiers n’est pas disponible sur cet appareil.",
    );
  await Sharing.shareAsync(audio.uri, {
    dialogTitle: "Exporter le fichier audio",
  });
}
