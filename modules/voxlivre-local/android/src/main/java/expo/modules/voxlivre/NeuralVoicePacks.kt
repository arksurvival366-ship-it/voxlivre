package expo.modules.voxlivre

import android.content.Context
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * Initial French voice packs distributed as sherpa-onnx Piper-compatible archives.
 * Only verified feminine speakers are exposed to VOXLIVRE's female-voice catalogue.
 */
internal object NeuralVoicePacks {
  data class Speaker(val id: Int, val name: String, val gender: String = "female")
  data class Pack(
    val id: String,
    val name: String,
    val language: String,
    val modelDirectory: String,
    val archiveUrl: String,
    val speakers: List<Speaker>,
    val description: String
  )
  data class Fileset(val model: File, val tokens: File, val espeakData: File)

  val catalogue = listOf(
    Pack(
      id = "fr-siwis-medium",
      name = "Siwis",
      language = "fr-FR",
      modelDirectory = "vits-piper-fr_FR-siwis-medium",
      archiveUrl = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-fr_FR-siwis-medium.tar.bz2",
      speakers = listOf(Speaker(0, "Siwis")),
      description = "Voix féminine française · modèle ONNX ~63 Mo · qualité medium · 22,05 kHz"
    ),
    Pack(
      id = "fr-upmc-medium",
      name = "UPMC",
      language = "fr-FR",
      modelDirectory = "vits-piper-fr_FR-upmc-medium",
      archiveUrl = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-fr_FR-upmc-medium.tar.bz2",
      // Piper's speaker_id_map identifies Jessica as sid 0 and Pierre as sid 1.
      // The app intentionally exposes only Jessica in its feminine voice catalogue.
      speakers = listOf(Speaker(0, "Jessica")),
      description = "Voix féminine française · modèle ONNX ~77 Mo · qualité medium · 22,05 kHz"
    )
  )

  private const val MAX_ARCHIVE_BYTES = 220L * 1024 * 1024
  private const val MAX_EXTRACTED_BYTES = 500L * 1024 * 1024

  fun root(context: Context): File = File(context.filesDir, "voxlivre-voices").also {
    if (!it.exists() && !it.mkdirs()) throw LocalFailure("E_VOICE_STORAGE", "Impossible de créer le dossier des voix.")
  }

  fun isInstalled(context: Context, pack: Pack): Boolean = runCatching {
    files(File(root(context), pack.id)) != null
  }.getOrDefault(false)

  fun list(context: Context): List<Map<String, Any>> = catalogue.map { pack ->
    val installed = isInstalled(context, pack)
    mapOf(
      "id" to pack.id,
      "name" to pack.name,
      "language" to pack.language,
      "description" to pack.description,
      "installed" to installed,
      "downloadUrl" to pack.archiveUrl,
      "voices" to pack.speakers.map { speaker -> mapOf("id" to speaker.id, "name" to speaker.name, "gender" to speaker.gender) }
    )
  }

  fun voices(context: Context): List<Map<String, Any>> = catalogue
    .filter { isInstalled(context, it) }
    .flatMap { pack -> pack.speakers.map { speaker ->
      mapOf(
        "id" to "neural:${pack.id}:${speaker.id}",
        "name" to speaker.name,
        "language" to pack.language,
        "networkRequired" to false,
        "installed" to true,
        "gender" to speaker.gender,
        "engine" to "sherpa-onnx"
      )
    } }

  fun install(context: Context, packId: String, progress: (Int, String) -> Unit): Map<String, Any> {
    val pack = catalogue.firstOrNull { it.id == packId }
      ?: throw LocalFailure("E_VOICE_PACK", "Pack vocal inconnu.")
    val root = root(context)
    val destination = File(root, pack.id)
    if (files(destination) != null) return mapOf("id" to pack.id, "installed" to true)

    val archive = File(root, "${pack.id}.download")
    val extraction = File(root, "${pack.id}.extract")
    archive.delete()
    extraction.deleteRecursively()
    if (!extraction.mkdirs()) throw LocalFailure("E_VOICE_STORAGE", "Impossible de préparer l'installation du pack.")

    try {
      val connection = (URL(pack.archiveUrl).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = true
        connectTimeout = 20000
        readTimeout = 60000
        requestMethod = "GET"
        setRequestProperty("User-Agent", "VOXLIVRE-AI/1.0 Android")
      }
      connection.connect()
      try {
        if (connection.responseCode !in 200..299) {
          throw LocalFailure("E_VOICE_DOWNLOAD", "Téléchargement refusé par le serveur (${connection.responseCode}).")
        }
        val expected = connection.contentLengthLong
        if (expected > MAX_ARCHIVE_BYTES) throw LocalFailure("E_VOICE_SIZE", "Archive vocale trop volumineuse.")
        connection.inputStream.use { input ->
          FileOutputStream(archive).use { output ->
            val buffer = ByteArray(64 * 1024)
            var total = 0L
            while (true) {
              val count = input.read(buffer)
              if (count < 0) break
              if (count == 0) continue
              total += count
              if (total > MAX_ARCHIVE_BYTES) throw LocalFailure("E_VOICE_SIZE", "Archive vocale dépassant la limite autorisée.")
              output.write(buffer, 0, count)
              val percent = if (expected > 0) ((total * 75L) / expected).toInt().coerceIn(1, 75) else 1
              progress(percent, "Téléchargement du pack ${pack.name}…")
            }
            output.fd.sync()
          }
        }
      } finally {
        connection.disconnect()
      }
      if (!archive.isFile || archive.length() < 1024 * 1024) {
        throw LocalFailure("E_VOICE_DOWNLOAD", "Archive vocale incomplète ou invalide.")
      }

      progress(78, "Installation des fichiers vocaux…")
      extractTarBz2(archive, extraction, progress)
      val extractedModel = findFiles(extraction).firstOrNull()
        ?: throw LocalFailure("E_VOICE_MODEL", "Le modèle ONNX est absent de l'archive.")
      val extractedTokens = File(extractedModel.parentFile, "tokens.txt")
      val extractedEspeak = File(extractedModel.parentFile, "espeak-ng-data")
      if (!extractedTokens.isFile || !extractedEspeak.isDirectory) {
        throw LocalFailure("E_VOICE_MODEL", "Le pack ne contient pas les fichiers tokens.txt et espeak-ng-data requis.")
      }
      val top = File(extraction, pack.modelDirectory)
      val sourceRoot = if (top.isDirectory) top else extractedModel.parentFile
      val marker = File(sourceRoot, ".voxlivre-installed")
      marker.writeText("${pack.id}\n${System.currentTimeMillis()}\n")
      destination.deleteRecursively()
      if (!sourceRoot.renameTo(destination)) {
        sourceRoot.copyRecursively(destination, overwrite = true)
        sourceRoot.deleteRecursively()
      }
      if (files(destination) == null) throw LocalFailure("E_VOICE_INSTALL", "Vérification finale du pack vocal échouée.")
      progress(100, "Pack ${pack.name} installé et vérifié.")
      return mapOf("id" to pack.id, "installed" to true)
    } finally {
      archive.delete()
      extraction.deleteRecursively()
    }
  }

  fun delete(context: Context, packId: String): Map<String, Any> {
    val pack = catalogue.firstOrNull { it.id == packId }
      ?: throw LocalFailure("E_VOICE_PACK", "Pack vocal inconnu.")
    val target = File(root(context), pack.id)
    val deleted = !target.exists() || target.deleteRecursively()
    if (!deleted) throw LocalFailure("E_VOICE_DELETE", "Impossible de supprimer le pack vocal.")
    return mapOf("id" to pack.id, "installed" to false)
  }

  fun files(directory: File): Fileset? {
    if (!directory.isDirectory) return null
    val model = directory.walkTopDown().firstOrNull { it.isFile && it.extension.equals("onnx", true) && !it.name.contains("tokens", true) }
      ?: return null
    val tokens = File(model.parentFile, "tokens.txt")
    val espeak = File(model.parentFile, "espeak-ng-data")
    if (!tokens.isFile || !espeak.isDirectory || model.length() < 1024 * 1024) return null
    return Fileset(model, tokens, espeak)
  }

  private fun findFiles(directory: File): List<File> = directory.walkTopDown()
    .filter { it.isFile && it.name.endsWith(".onnx") && it.name.startsWith("fr_FR-") }
    .toList()

  private fun extractTarBz2(archive: File, destination: File, progress: (Int, String) -> Unit) {
    val canonicalRoot = destination.canonicalFile
    var expanded = 0L
    TarArchiveInputStream(BZip2CompressorInputStream(BufferedInputStream(FileInputStream(archive)))).use { tar ->
      while (true) {
        val entry = tar.nextTarEntry ?: break
        val output = File(canonicalRoot, entry.name).canonicalFile
        if (output.path != canonicalRoot.path && !output.path.startsWith(canonicalRoot.path + File.separator)) {
          throw LocalFailure("E_VOICE_ARCHIVE", "Chemin dangereux détecté dans l'archive vocale.")
        }
        if (entry.isDirectory) {
          if (!output.exists() && !output.mkdirs()) throw LocalFailure("E_VOICE_STORAGE", "Impossible de créer un dossier du modèle.")
        } else if (entry.isFile) {
          if (entry.size < 0 || entry.size > MAX_EXTRACTED_BYTES) throw LocalFailure("E_VOICE_SIZE", "Fichier du modèle trop volumineux.")
          expanded += entry.size
          if (expanded > MAX_EXTRACTED_BYTES) throw LocalFailure("E_VOICE_SIZE", "Contenu extrait dépassant 500 Mio.")
          output.parentFile?.let { if (!it.exists() && !it.mkdirs()) throw LocalFailure("E_VOICE_STORAGE", "Impossible de créer le dossier du modèle.") }
          FileOutputStream(output).use { stream ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
              val count = tar.read(buffer)
              if (count < 0) break
              stream.write(buffer, 0, count)
            }
          }
        }
      }
    }
    progress(95, "Vérification des fichiers du modèle…")
  }
}
