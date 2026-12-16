package expo.modules.voxlivre

import android.content.Context
import expo.modules.voxlivre.engine.QwenEngine
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import kotlin.math.roundToInt

/** Local Qwen3-TTS 0.6B Base model and reusable speaker-embedding profiles. */
internal object Qwen3Tts {
  private const val MODEL_DIRECTORY = "qwen3-tts-models"
  private const val VOICE_DIRECTORY = "qwen3-voices"
  private const val TOKENIZER_FILE = "qwen-tokenizer-12hz-Q4_K_M.gguf"
  private const val TALKER_FILE = "qwen-talker-0.6b-base-Q4_K_M.gguf"
  private const val TOKENIZER_SIZE = 254_974_752L
  private const val TALKER_SIZE = 628_905_056L
  private const val MODEL_REPOSITORY = "https://huggingface.co/Serveurperso/Qwen3-TTS-GGUF/resolve/main"
  private const val MAX_REFERENCE_DURATION_MS = 30_000L
  private const val MIN_REFERENCE_DURATION_MS = 3_000L

  private val lock = Any()
  @Volatile private var engine: QwenEngine? = null

  data class VoiceProfile(
    val id: String,
    val name: String,
    val referenceWavPath: String,
    val speakerEmbeddingPath: String,
    val durationMs: Long
  ) {
    fun asMap(): Map<String, Any> = mapOf(
      "id" to "qwen:$id",
      "name" to name,
      "language" to "fr-FR",
      "networkRequired" to false,
      "installed" to true,
      "gender" to "unknown",
      "engine" to "qwen3",
      "durationMs" to durationMs
    )
  }

  fun modelStatus(context: Context): Map<String, Any> {
    val directory = modelDirectory(context)
    val tokenizer = File(directory, TOKENIZER_FILE)
    val talker = File(directory, TALKER_FILE)
    val ready = tokenizer.isFile && tokenizer.length() >= TOKENIZER_SIZE &&
      talker.isFile && talker.length() >= TALKER_SIZE
    return mapOf(
      "installed" to ready,
      "downloadedBytes" to (tokenizer.takeIf { it.isFile }?.length() ?: 0L) +
        (talker.takeIf { it.isFile }?.length() ?: 0L),
      "totalBytes" to TOKENIZER_SIZE + TALKER_SIZE,
      "modelName" to "Qwen3-TTS 0.6B Base Q4_K_M"
    )
  }

  fun downloadModel(
    context: Context,
    operation: LocalOperation
  ): Map<String, Any> {
    val directory = modelDirectory(context)
    if (!directory.exists() && !directory.mkdirs()) {
      throw LocalFailure("E_QWEN_STORAGE", "Impossible de créer le dossier du modèle vocal.")
    }
    val files = listOf(
      Triple(TOKENIZER_FILE, TOKENIZER_SIZE, "$MODEL_REPOSITORY/$TOKENIZER_FILE?download=true"),
      Triple(TALKER_FILE, TALKER_SIZE, "$MODEL_REPOSITORY/$TALKER_FILE?download=true")
    )
    var completed = 0L
    files.forEachIndexed { index, (name, expectedSize, url) ->
      operation.check()
      val target = File(directory, name)
      if (target.isFile && target.length() >= expectedSize) {
        completed += expectedSize
        return@forEachIndexed
      }
      val temporary = operation.track(File(directory, "$name.download"))
      temporary.delete()
      val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = true
        connectTimeout = 30_000
        readTimeout = 60_000
        requestMethod = "GET"
        setRequestProperty("User-Agent", "VOXLIVRE-AI/1.0 Android")
      }
      try {
        connection.connect()
        if (connection.responseCode !in 200..299) {
          throw LocalFailure("E_QWEN_DOWNLOAD", "Téléchargement du modèle refusé (${connection.responseCode}).")
        }
        val serverLength = connection.contentLengthLong
        if (serverLength > 0 && serverLength < expectedSize) {
          throw LocalFailure("E_QWEN_SIZE", "Le fichier $name semble incomplet sur le serveur.")
        }
        connection.inputStream.use { input ->
          FileOutputStream(temporary).use { output ->
            val buffer = ByteArray(128 * 1024)
            var current = 0L
            var lastUpdate = 0L
            while (true) {
              operation.check()
              val count = input.read(buffer)
              if (count < 0) break
              if (count == 0) continue
              current += count
              if (current > expectedSize + 16L * 1024 * 1024) {
                throw LocalFailure("E_QWEN_SIZE", "Le fichier $name dépasse la taille attendue.")
              }
              output.write(buffer, 0, count)
              val now = System.currentTimeMillis()
              if (now - lastUpdate >= 250L) {
                lastUpdate = now
                val percent = ((completed + current) * 100L / (TOKENIZER_SIZE + TALKER_SIZE))
                  .toInt().coerceIn(0, 99)
                operation.progress("downloading", percent, "Téléchargement du modèle ${index + 1}/2 : $name")
              }
            }
            output.fd.sync()
          }
        }
      } finally {
        connection.disconnect()
      }
      if (!temporary.isFile || temporary.length() < expectedSize) {
        temporary.delete()
        throw LocalFailure("E_QWEN_INCOMPLETE", "Téléchargement incomplet : $name.")
      }
      if (target.exists() && !target.delete()) {
        temporary.delete()
        throw LocalFailure("E_QWEN_STORAGE", "Impossible de remplacer $name.")
      }
      if (!temporary.renameTo(target)) {
        temporary.delete()
        throw LocalFailure("E_QWEN_STORAGE", "Impossible d'enregistrer $name.")
      }
      completed += expectedSize
      operation.progress("downloading", (completed * 100L / (TOKENIZER_SIZE + TALKER_SIZE)).toInt(), "Fichier $name vérifié.")
    }
    synchronized(lock) {
      engine?.close()
      engine = null
    }
    return modelStatus(context)
  }

  fun listVoices(context: Context): List<Map<String, Any>> =
    voiceDirectory(context).listFiles()?.filter { it.isDirectory }?.mapNotNull { directory ->
      runCatching { readProfile(directory).asMap() }.getOrNull()
    } ?: emptyList()

  fun createVoice(
    context: Context,
    sourceUri: String,
    requestedName: String,
    operation: LocalOperation
  ): Map<String, Any> {
    val name = requestedName.trim().take(48)
    if (name.isBlank()) throw LocalFailure("E_QWEN_VOICE_NAME", "Donnez un nom à cette voix.")
    val decoded = AudioDecoding.decode(context, sourceUri, operation)
    operation.check()
    if (decoded.info.durationMs !in MIN_REFERENCE_DURATION_MS..MAX_REFERENCE_DURATION_MS) {
      throw LocalFailure("E_QWEN_REFERENCE_DURATION", "L'échantillon doit durer entre 3 et 30 secondes. Découpez votre MP3 avant de l'importer.")
    }
    operation.progress("reading", 65, "Préparation du profil vocal…")
    val referencePcm = normalizeReference(context, decoded.file, decoded.info.sampleRate, decoded.info.channels, decoded.info.dataBytes, operation)
    val native = ensureLoaded(context)
    operation.check()
    val id = "voice-${UUID.randomUUID()}"
    val directory = File(voiceDirectory(context), id)
    if (!directory.mkdirs()) throw LocalFailure("E_QWEN_STORAGE", "Impossible de créer le profil vocal.")
    try {
      val reference = File(directory, "reference.wav")
      referencePcm.copyTo(reference, overwrite = true)
      val embedding = File(directory, "speaker.json")
      operation.progress("synthesizing", 75, "Analyse locale de la voix…")
      if (!native.extractSpeakerEmbedding(reference.absolutePath, embedding.absolutePath)) {
        throw LocalFailure("E_QWEN_EMBEDDING", native.getLastError() ?: "L'extraction de la voix a échoué.")
      }
      operation.check()
      val profile = VoiceProfile(id, uniqueName(context, name), reference.absolutePath, embedding.absolutePath, decoded.info.durationMs)
      File(directory, "profile.json").writeText(JSONObject().apply {
        put("id", profile.id)
        put("name", profile.name)
        put("referenceWavPath", profile.referenceWavPath)
        put("speakerEmbeddingPath", profile.speakerEmbeddingPath)
        put("durationMs", profile.durationMs)
      }.toString())
      operation.progress("writing", 100, "Voix personnelle créée et conservée sur l'appareil.")
      return profile.asMap()
    } catch (error: Throwable) {
      directory.deleteRecursively()
      throw error
    }
  }

  fun deleteVoice(context: Context, voiceId: String): Map<String, Any> {
    val id = voiceId.removePrefix("qwen:")
    if (!id.matches(Regex("voice-[a-f0-9-]{36}"))) {
      throw LocalFailure("E_QWEN_VOICE_ID", "Identifiant de voix invalide.")
    }
    val directory = File(voiceDirectory(context), id)
    if (directory.exists() && !directory.deleteRecursively()) {
      throw LocalFailure("E_QWEN_DELETE", "Impossible de supprimer cette voix.")
    }
    return mapOf("id" to "qwen:$id", "deleted" to true)
  }

  private fun normalizeReference(
    context: Context,
    source: File,
    sampleRate: Int,
    channels: Int,
    dataBytes: Long,
    operation: LocalOperation
  ): File {
    val frameCountLong = dataBytes / (channels * 2L)
    if (frameCountLong !in 1L..5_760_000L) {
      throw LocalFailure("E_QWEN_REFERENCE_SIZE", "L'échantillon audio est trop volumineux pour créer un profil.")
    }
    val frameCount = frameCountLong.toInt()
    val mono = FloatArray(frameCount)
    RandomAccessFile(source, "r").use { input ->
      input.seek(WavTools.HEADER_BYTES)
      for (frame in 0 until frameCount) {
        if (frame % 8192 == 0) operation.check()
        var sum = 0f
        repeat(channels) {
          val raw = input.readUnsignedByte() or (input.readUnsignedByte() shl 8)
          val signed = if (raw >= 32768) raw - 65536 else raw
          sum += signed / 32768f
        }
        mono[frame] = sum / channels
      }
    }
    val targetRate = 24_000
    val targetFrames = (frameCount.toDouble() * targetRate / sampleRate).roundToInt().coerceAtLeast(1)
    val normalized = LocalFiles.newFile(context, operation, ".qwen-reference.wav")
    val dataSize = targetFrames.toLong() * 2L
    if (dataSize > WavTools.MAX_PCM_BYTES) throw LocalFailure("E_QWEN_REFERENCE_SIZE", "L'échantillon converti dépasse la limite WAV.")
    RandomAccessFile(normalized, "rw").use { output ->
      output.setLength(0)
      output.write(ByteArray(WavTools.HEADER_BYTES.toInt()))
      for (index in 0 until targetFrames) {
        if (index % 8192 == 0) operation.check()
        val sourcePosition = index.toDouble() * sampleRate / targetRate
        val left = sourcePosition.toInt().coerceIn(0, frameCount - 1)
        val right = (left + 1).coerceAtMost(frameCount - 1)
        val fraction = (sourcePosition - left).toFloat().coerceIn(0f, 1f)
        val sample = mono[left] + (mono[right] - mono[left]) * fraction
        val value = (sample.coerceIn(-1f, 1f) * 32767f).toInt()
        output.write(value and 0xff)
        output.write((value shr 8) and 0xff)
      }
      WavTools.writeHeader(output, targetRate, 1, dataSize)
      output.setLength(WavTools.HEADER_BYTES + dataSize)
      output.fd.sync()
    }
    WavTools.inspect(normalized)
    return normalized
  }

  fun synthesize(
    context: Context,
    text: String,
    voiceId: String,
    operation: LocalOperation,
    output: File
  ): Map<String, Any> {
    if (text.isBlank() || text.length > 1800) {
      throw LocalFailure("E_QWEN_TEXT", "Le texte doit contenir entre 1 et 1800 caractères.")
    }
    val profile = findProfile(context, voiceId)
      ?: throw LocalFailure("E_QWEN_VOICE", "Cette voix personnelle n'existe plus sur l'appareil.")
    operation.progress("synthesizing", 1, "Chargement du moteur Qwen3-TTS local…")
    val native = ensureLoaded(context)
    operation.check()
    native.setCpuThreads(Runtime.getRuntime().availableProcessors().coerceIn(2, 6))
    native.setProgressCallback { generated, maximum ->
      val percent = if (maximum > 0) (generated * 90 / maximum).coerceIn(1, 90) else 1
      runCatching { operation.progress("synthesizing", percent, "Génération vocale locale : $generated/$maximum unités.") }
    }
    val result = try {
      native.synthesize(
        text = text,
        speakerEmbeddingPath = profile.speakerEmbeddingPath,
        params = QwenEngine.NativeParams(languageId = 2061, maxAudioTokens = 1024)
      )
    } finally {
      native.setProgressCallback(null)
    }
    operation.check()
    if (!result.success || result.audio == null || result.audio.isEmpty()) {
      throw LocalFailure("E_QWEN_SYNTHESIS", result.errorMsg ?: native.getLastError() ?: "La synthèse Qwen3-TTS a échoué.")
    }
    val sampleRate = result.sampleRate.takeIf { it > 0 } ?: 24_000
    if (result.audio.size.toLong() * 2L > WavTools.MAX_PCM_BYTES) {
      throw LocalFailure("E_QWEN_OUTPUT_SIZE", "Le WAV généré dépasse la limite de taille locale.")
    }
    output.parentFile?.let { if (!it.exists() && !it.mkdirs()) throw LocalFailure("E_QWEN_STORAGE", "Dossier de sortie inaccessible.") }
    val dataBytes = result.audio.size.toLong() * 2L
    java.io.RandomAccessFile(output, "rw").use { file ->
      file.setLength(0)
      file.write(ByteArray(WavTools.HEADER_BYTES.toInt()))
      result.audio.forEachIndexed { index, sample ->
        if (index % 8192 == 0) operation.check()
        val value = (sample.coerceIn(-1f, 1f) * 32767f).toInt()
        file.write(value and 0xff)
        file.write((value shr 8) and 0xff)
      }
      WavTools.writeHeader(file, sampleRate, 1, dataBytes)
      file.setLength(WavTools.HEADER_BYTES + dataBytes)
      file.fd.sync()
    }
    val info = WavTools.inspect(output)
    operation.progress("writing", 100, "Fichier WAV Qwen3-TTS vérifié.")
    return info.result(output)
  }

  fun close() {
    synchronized(lock) {
      engine?.close()
      engine = null
    }
  }

  private fun ensureLoaded(context: Context): QwenEngine = synchronized(lock) {
    engine?.let { return@synchronized it }
    if (modelStatus(context)["installed"] != true) {
      throw LocalFailure("E_QWEN_MODEL_MISSING", "Téléchargez d'abord le modèle Qwen3-TTS (environ 884 Mo).")
    }
    val native = try { QwenEngine() }
    catch (error: Throwable) { throw LocalFailure("E_QWEN_NATIVE", "Le moteur natif Qwen3-TTS n'est pas disponible dans cette build Android.", error) }
    native.setBackendPreference(QwenEngine.BACKEND_CPU)
    native.setCpuThreads(Runtime.getRuntime().availableProcessors().coerceIn(2, 6))
    if (!native.loadModels(modelDirectory(context).absolutePath, TALKER_FILE)) {
      val message = native.getLastError() ?: "Impossible de charger le modèle Qwen3-TTS."
      native.close()
      throw LocalFailure("E_QWEN_LOAD", message)
    }
    val capabilities = native.getModelCapabilities()
    if (capabilities?.supportsCloning == false) {
      native.close()
      throw LocalFailure("E_QWEN_CLONING", "Le modèle chargé ne prend pas en charge le clonage vocal.")
    }
    engine = native
    native
  }

  private fun modelDirectory(context: Context) = File(context.filesDir, MODEL_DIRECTORY)
  private fun voiceDirectory(context: Context) = File(context.filesDir, VOICE_DIRECTORY).also {
    if (!it.exists() && !it.mkdirs()) throw LocalFailure("E_QWEN_STORAGE", "Impossible de créer le dossier des voix personnelles.")
  }

  private fun readProfile(directory: File): VoiceProfile {
    val json = JSONObject(File(directory, "profile.json").readText())
    val profile = VoiceProfile(
      id = json.getString("id"),
      name = json.getString("name"),
      referenceWavPath = json.getString("referenceWavPath"),
      speakerEmbeddingPath = json.getString("speakerEmbeddingPath"),
      durationMs = json.getLong("durationMs")
    )
    if (!File(profile.referenceWavPath).isFile || !File(profile.speakerEmbeddingPath).isFile) {
      throw LocalFailure("E_QWEN_PROFILE", "Fichiers du profil vocal manquants.")
    }
    return profile
  }

  private fun findProfile(context: Context, id: String): VoiceProfile? =
    voiceDirectory(context).listFiles()?.firstNotNullOfOrNull { directory ->
      runCatching {
        val profile = readProfile(directory)
        profile.takeIf { it.id == id.removePrefix("qwen:") }
      }.getOrNull()
    }

  private fun uniqueName(context: Context, requested: String): String {
    val names = listVoices(context).mapNotNull { it["name"] as? String }.toSet()
    if (requested !in names) return requested
    var index = 2
    while ("$requested $index" in names) index++
    return "$requested $index"
  }
}
