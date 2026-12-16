package expo.modules.voxlivre

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class VoxlivreLocalModule : Module() {
  private val executor = Executors.newFixedThreadPool(2)
  // Android TextToSpeech is stateful; serialize voice/rate/pitch changes and utterances.
  private val ttsExecutor = Executors.newSingleThreadExecutor()
  private val neuralExecutor = Executors.newSingleThreadExecutor()
  private val qwenExecutor = Executors.newSingleThreadExecutor()
  private val neuralTts = ConcurrentHashMap<String, OfflineTts>()
  private val main = Handler(Looper.getMainLooper())
  private val destroyed = AtomicBoolean(false)
  private val operations = ConcurrentHashMap<String, LocalOperation>()
  private val pendingSpeech = ConcurrentHashMap<String, PendingSpeech>()
  @Volatile private var activeSpeechId: String? = null
  @Volatile private var tts: TextToSpeech? = null
  @Volatile private var ttsReady = false
  @Volatile private var ttsError: String? = null
  private val initLock = Any()

  override fun definition() = ModuleDefinition {
    Name("VoxlivreLocal")
    Events("onNativeProgress")

    AsyncFunction("getQwenModelStatus") { promise: Promise ->
      executor.execute {
        try { promise.resolve(Qwen3Tts.modelStatus(context())) }
        catch (error: Throwable) { promise.reject("E_QWEN_STATUS", error.message ?: "État du modèle Qwen indisponible.", error) }
      }
    }

    AsyncFunction("listQwenVoices") { promise: Promise ->
      executor.execute {
        try { promise.resolve(Qwen3Tts.listVoices(context())) }
        catch (error: Throwable) { promise.reject("E_QWEN_VOICE_LIST", error.message ?: "Voix personnelles indisponibles.", error) }
      }
    }

    AsyncFunction("downloadQwenModel") { operationId: String, promise: Promise ->
      executeOperation(operationId, promise, worker = qwenExecutor) { operation ->
        Qwen3Tts.downloadModel(context(), operation)
      }
    }

    AsyncFunction("createQwenVoice") { sourceUri: String, name: String, operationId: String, promise: Promise ->
      executeOperation(operationId, promise, worker = qwenExecutor) { operation ->
        Qwen3Tts.createVoice(context(), sourceUri, name, operation)
      }
    }

    AsyncFunction("deleteQwenVoice") { voiceId: String, promise: Promise ->
      qwenExecutor.execute {
        try { promise.resolve(Qwen3Tts.deleteVoice(context(), voiceId)) }
        catch (error: Throwable) { promise.reject((error as? LocalFailure)?.errorCode ?: "E_QWEN_DELETE", error.message ?: "Suppression de la voix impossible.", error) }
      }
    }

    AsyncFunction("synthesizeQwen") { request: Map<String, Any>, promise: Promise ->
      val id = request["operationId"] as? String ?: UUID.randomUUID().toString()
      val text = request["text"] as? String ?: ""
      val voiceId = request["voiceId"] as? String ?: ""
      executeOperation(id, promise, retainOutput = true, worker = qwenExecutor) { operation ->
        val output = LocalFiles.newFile(context(), operation, ".wav")
        Qwen3Tts.synthesize(context(), text, voiceId, operation, output)
      }
    }

    Function("startConversionForeground") { taskId: String, title: String ->
      val app = context()
      val intent = Intent(app, ConversionForegroundService::class.java).apply {
        action = ConversionForegroundService.ACTION_START
        putExtra(ConversionForegroundService.EXTRA_TASK_ID, taskId)
        putExtra(ConversionForegroundService.EXTRA_TITLE, title)
      }
      if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) app.startForegroundService(intent)
      else app.startService(intent)
    }

    Function("updateConversionForeground") { taskId: String, title: String, percent: Int, message: String ->
      val app = context()
      val intent = Intent(app, ConversionForegroundService::class.java).apply {
        action = ConversionForegroundService.ACTION_UPDATE
        putExtra(ConversionForegroundService.EXTRA_TASK_ID, taskId)
        putExtra(ConversionForegroundService.EXTRA_TITLE, title)
        putExtra(ConversionForegroundService.EXTRA_PERCENT, percent)
        putExtra(ConversionForegroundService.EXTRA_MESSAGE, message)
      }
      app.startService(intent)
    }

    Function("finishConversionForeground") { taskId: String, title: String, completed: Boolean, message: String ->
      val app = context()
      val intent = Intent(app, ConversionForegroundService::class.java).apply {
        action = ConversionForegroundService.ACTION_STOP
        putExtra(ConversionForegroundService.EXTRA_TASK_ID, taskId)
        putExtra(ConversionForegroundService.EXTRA_TITLE, title)
        putExtra(ConversionForegroundService.EXTRA_COMPLETED, completed)
        putExtra(ConversionForegroundService.EXTRA_MESSAGE, message)
      }
      app.startService(intent)
    }

    AsyncFunction("listOfflineVoices") { promise: Promise ->
      ttsExecutor.execute {
        try {
          val engine = obtainTts()
          val voices = engine.voices.orEmpty()
            .filter { it.locale.language.equals("fr", ignoreCase = true) && !it.isNetworkConnectionRequired }
            .sortedWith(compareBy<Voice>({ it.locale.toLanguageTag() }, { it.name }))
            .map { voice -> mapOf(
              "id" to voice.name,
              "name" to (voice.name.substringAfterLast('-').replace('_', ' ').ifBlank { voice.locale.displayName }),
              "language" to voice.locale.toLanguageTag(),
              "networkRequired" to voice.isNetworkConnectionRequired,
              "installed" to (
                engine.isLanguageAvailable(voice.locale) >= TextToSpeech.LANG_AVAILABLE &&
                  !voice.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
              ),
              "gender" to "unknown"
            ) }
          promise.resolve(mapOf(
            "voices" to voices,
            "engine" to (engine.defaultEngine ?: "Android TextToSpeech"),
            "maxInputLength" to TextToSpeech.getMaxSpeechInputLength()
          ))
        } catch (error: Throwable) {
          promise.reject("E_TTS_INIT", error.message ?: "Le moteur vocal Android n’a pas pu être initialisé.", error)
        }
      }
    }

    AsyncFunction("listNeuralVoicePacks") { promise: Promise ->
      executor.execute {
        try { promise.resolve(NeuralVoicePacks.list(context())) }
        catch (error: Throwable) { promise.reject("E_VOICE_LIST", error.message ?: "Catalogue vocal indisponible.", error) }
      }
    }

    AsyncFunction("listNeuralVoices") { promise: Promise ->
      executor.execute {
        try { promise.resolve(NeuralVoicePacks.voices(context())) }
        catch (error: Throwable) { promise.reject("E_VOICE_LIST", error.message ?: "Voix neuronales indisponibles.", error) }
      }
    }

    AsyncFunction("downloadVoicePack") { packId: String, promise: Promise ->
      executor.execute {
        try {
          val result = NeuralVoicePacks.install(context(), packId) { percent, message ->
            main.post { if (!destroyed.get()) sendEvent("onNativeProgress", mapOf(
              "operationId" to "voice-pack:$packId", "stage" to "downloading", "percent" to percent, "message" to message
            )) }
          }
          promise.resolve(result)
        } catch (error: Throwable) {
          promise.reject((error as? LocalFailure)?.errorCode ?: "E_VOICE_DOWNLOAD", error.message ?: "Téléchargement du pack vocal impossible.", error)
        }
      }
    }

    AsyncFunction("deleteVoicePack") { packId: String, promise: Promise ->
      neuralExecutor.execute {
        try {
          neuralTts.remove(packId)?.let { runCatching { it.release() } }
          promise.resolve(NeuralVoicePacks.delete(context(), packId))
        } catch (error: Throwable) {
          promise.reject((error as? LocalFailure)?.errorCode ?: "E_VOICE_DELETE", error.message ?: "Suppression du pack vocal impossible.", error)
        }
      }
    }

    AsyncFunction("synthesizeNeural") { request: Map<String, Any>, promise: Promise ->
      val id = request["operationId"] as? String ?: UUID.randomUUID().toString()
      val text = request["text"] as? String ?: ""
      val voiceId = request["voiceId"] as? String ?: ""
      val rate = (request["rate"] as? Number)?.toFloat() ?: 1f
      val parts = voiceId.removePrefix("neural:").split(":")
      val packId = parts.getOrNull(0).orEmpty()
      val speakerId = parts.getOrNull(1)?.toIntOrNull() ?: -1
      if (id.isBlank() || text.isBlank() || text.length > 1800 || packId.isBlank() || speakerId < 0) {
        promise.reject("E_NEURAL_INPUT", "Texte ou identifiant de voix neuronale invalide.", null)
        return@AsyncFunction
      }
      if (rate !in 0.5f..2f) {
        promise.reject("E_NEURAL_SETTINGS", "La vitesse doit être comprise entre 0,5 et 2,0.", null)
        return@AsyncFunction
      }
      val operation = newOperation(id, promise)
      neuralExecutor.execute {
        try {
          operation.check()
          val pack = NeuralVoicePacks.catalogue.firstOrNull { it.id == packId }
            ?: throw LocalFailure("E_VOICE_PACK", "Pack vocal inconnu.")
          if (pack.speakers.none { it.id == speakerId }) throw LocalFailure("E_NEURAL_SPEAKER", "Locuteur non disponible dans ce pack.")
          val engine = obtainNeuralTts(packId)
          if (speakerId >= engine.numSpeakers().coerceAtLeast(1)) throw LocalFailure("E_NEURAL_SPEAKER", "Identifiant de locuteur hors limites pour ce modèle.")
          operation.progress("synthesizing", 1, "Synthèse neuronale locale · ${pack.name}.")
          val generated = engine.generate(text, speakerId, rate)
          operation.check()
          val output = LocalFiles.newFile(context(), operation, ".wav")
          if (!generated.save(output.absolutePath)) throw LocalFailure("E_NEURAL_WAV", "Le moteur neuronal n'a pas pu enregistrer le WAV.")
          val info = WavTools.inspect(output)
          operation.progress("writing", 100, "WAV neuronal PCM vérifié.")
          operation.succeed(info.result(output), output)
        } catch (error: Throwable) {
          operation.fail(error)
        } finally {
          operation.cleanup()
          operations.remove(id)
        }
      }
    }

    AsyncFunction("synthesize") { request: Map<String, Any>, promise: Promise ->
      val id = request["operationId"] as? String ?: UUID.randomUUID().toString()
      val text = request["text"] as? String ?: ""
      val voiceId = request["voiceId"] as? String ?: ""
      val rate = (request["rate"] as? Number)?.toFloat() ?: 1f
      val pitch = (request["pitch"] as? Number)?.toFloat() ?: 1f
      if (id.isBlank() || text.isBlank() || text.length > TextToSpeech.getMaxSpeechInputLength()) {
        promise.reject("E_TTS_INPUT", "Texte vide ou supérieur à la limite Android de synthèse.", null)
        return@AsyncFunction
      }
      if (rate !in 0.5f..2f || pitch !in 0.5f..1.5f) {
        promise.reject("E_TTS_SETTINGS", "Vitesse ou hauteur de voix invalide.", null)
        return@AsyncFunction
      }
      val operation = newOperation(id, promise)
      ttsExecutor.execute {
        try {
          val engine = obtainTts()
          val voice = engine.voices.orEmpty().firstOrNull {
            it.name == voiceId &&
              it.locale.language.equals("fr", true) &&
              !it.isNetworkConnectionRequired &&
              !it.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
          } ?: throw LocalFailure("E_TTS_VOICE", "Cette voix française hors connexion n’est pas disponible ou installée.")
          operation.check()
          if (engine.setVoice(voice) != TextToSpeech.SUCCESS) throw LocalFailure("E_TTS_VOICE", "Android a refusé la voix sélectionnée.")
          if (engine.setSpeechRate(rate) != TextToSpeech.SUCCESS) throw LocalFailure("E_TTS_SETTINGS", "Android a refusé le débit demandé.")
          if (engine.setPitch(pitch) != TextToSpeech.SUCCESS) throw LocalFailure("E_TTS_SETTINGS", "Android a refusé la hauteur demandée.")
          val output = LocalFiles.newFile(context(), operation, ".wav")
          val speech = PendingSpeech(id, output)
          pendingSpeech[id] = speech
          activeSpeechId = id
          installProgressListener(engine)
          operation.progress("synthesizing", 0, "Synthèse Android hors connexion démarrée.")
          val status = engine.synthesizeToFile(text, Bundle(), output, id)
          if (status != TextToSpeech.SUCCESS) throw LocalFailure("E_TTS_START", "Android n’a pas démarré la synthèse vocale.")
          if (!speech.done.await(5, TimeUnit.MINUTES)) throw LocalFailure("E_TTS_TIMEOUT", "La synthèse vocale Android a dépassé cinq minutes.")
          operation.check()
          speech.failure?.let { throw LocalFailure("E_TTS_SYNTHESIS", it) }
          val info = WavTools.inspect(output)
          operation.progress("writing", 100, "Fichier WAV PCM local vérifié.")
          operation.succeed(info.result(output), output)
        } catch (error: Throwable) {
          pendingSpeech.remove(id)
          operation.fail(error)
        } finally {
          pendingSpeech.remove(id)
          if (activeSpeechId == id) activeSpeechId = null
          operation.cleanup()
          operations.remove(id)
        }
      }
    }

    AsyncFunction("extractPdf") { uri: String, id: String, ocrEnabled: Boolean, promise: Promise ->
      executeOperation(id, promise) { operation -> PdfExtraction.extract(context(), uri, operation, ocrEnabled) }
    }

    AsyncFunction("decodeAudio") { uri: String, id: String, promise: Promise ->
      executeOperation(id, promise, retainOutput = true) { operation ->
        val decoded = AudioDecoding.decode(context(), uri, operation)
        decoded.info.result(decoded.file)
      }
    }

    AsyncFunction("cancel") { id: String ->
      operations[id]?.cancel()
      pendingSpeech[id]?.let { speech ->
        speech.failure = "Synthèse annulée."
        speech.done.countDown()
        // TTS requests are serialized: stop() cannot cancel another chapter.
        if (activeSpeechId == id) runCatching { tts?.stop() }
      }
      null
    }

    OnDestroy {
      destroyed.set(true)
      operations.values.forEach { it.cancel() }
      pendingSpeech.values.forEach { it.done.countDown() }
      runCatching { tts?.stop() }
      runCatching { tts?.shutdown() }
      tts = null
      neuralTts.values.forEach { runCatching { it.release() } }
      neuralTts.clear()
      ttsExecutor.shutdownNow()
      neuralExecutor.shutdownNow()
      qwenExecutor.shutdownNow()
      Qwen3Tts.close()
      executor.shutdownNow()
    }
  }

  private fun executeOperation(
    id: String,
    promise: Promise,
    retainOutput: Boolean = false,
    worker: ExecutorService = executor,
    block: (LocalOperation) -> Map<String, Any>
  ) {
    if (id.isBlank()) {
      promise.reject("E_OPERATION_ID", "Identifiant d’opération absent.", null)
      return
    }
    val operation = newOperation(id, promise)
    worker.execute {
      try {
        val result = block(operation)
        operation.check()
        val output = if (retainOutput) (result["uri"] as? String)?.let { File(android.net.Uri.parse(it).path ?: "") } else null
        operation.succeed(result, output)
      } catch (error: Throwable) {
        operation.fail(error)
      } finally {
        operation.cleanup()
        operations.remove(id)
      }
    }
  }

  private fun newOperation(id: String, promise: Promise): LocalOperation {
    operations[id]?.cancel()
    return LocalOperation(
      id,
      promise,
      { destroyed.get() },
      { operationId, stage, percent, message ->
        main.post { if (!destroyed.get()) sendEvent("onNativeProgress", mapOf(
          "operationId" to operationId, "stage" to stage, "percent" to percent, "message" to message
        )) }
      }
    ).also { operations[id] = it }
  }

  private fun context(): Context = appContext.reactContext?.applicationContext
    ?: throw LocalFailure("E_CONTEXT", "Contexte Android indisponible.")


  private fun obtainNeuralTts(packId: String): OfflineTts {
    neuralTts[packId]?.let { return it }
    synchronized(neuralTts) {
      neuralTts[packId]?.let { return it }
      val pack = NeuralVoicePacks.catalogue.firstOrNull { it.id == packId }
        ?: throw LocalFailure("E_VOICE_PACK", "Pack vocal inconnu.")
      val installed = NeuralVoicePacks.files(File(NeuralVoicePacks.root(context()), packId))
        ?: throw LocalFailure("E_VOICE_NOT_INSTALLED", "Téléchargez ce pack vocal avant de l'utiliser.")
      // Keep only one ONNX model resident in memory; packs can be large on mobile devices.
      neuralTts.values.forEach { runCatching { it.release() } }
      neuralTts.clear()
      val vits = OfflineTtsVitsModelConfig(
        model = installed.model.absolutePath,
        tokens = installed.tokens.absolutePath,
        dataDir = installed.espeakData.absolutePath,
      )
      val model = OfflineTtsModelConfig(
        vits = vits,
        numThreads = 2,
        debug = false,
        provider = "cpu",
      )
      val config = OfflineTtsConfig(model = model, maxNumSentences = 1)
      val engine = try { OfflineTts(config = config) }
      catch (error: Throwable) { throw LocalFailure("E_NEURAL_INIT", "Impossible de charger le modèle neuronal ${pack.name}.", error) }
      if (engine.numSpeakers() < 1) {
        engine.release()
        throw LocalFailure("E_NEURAL_MODEL", "Le modèle ne contient aucun locuteur utilisable.")
      }
      neuralTts[packId] = engine
      return engine
    }
  }

  private fun obtainTts(): TextToSpeech {
    tts?.let { if (ttsReady) return it }
    synchronized(initLock) {
      tts?.let { if (ttsReady) return it }
      if (destroyed.get()) throw LocalFailure("E_MODULE_DESTROYED", "Module VOXLIVRE arrêté.")
      val latch = CountDownLatch(1)
      val created = TextToSpeech(context()) { status ->
        ttsReady = status == TextToSpeech.SUCCESS
        if (!ttsReady) ttsError = "Le moteur TTS Android n’a pas pu s’initialiser."
        latch.countDown()
      }
      tts = created
      if (!latch.await(30, TimeUnit.SECONDS)) {
        runCatching { created.shutdown() }
        if (tts === created) tts = null
        throw LocalFailure("E_TTS_TIMEOUT", "Initialisation Android TTS dépassant 30 secondes.")
      }
      if (!ttsReady) {
        runCatching { created.shutdown() }
        if (tts === created) tts = null
        throw LocalFailure("E_TTS_INIT", ttsError ?: "Initialisation Android TTS impossible.")
      }
      return created
    }
  }

  private fun installProgressListener(engine: TextToSpeech) {
    engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(utteranceId: String) {
        pendingSpeech[utteranceId]?.let { emit(utteranceId, "synthesizing", 5, "Lecture vocale locale en cours.") }
      }
      override fun onDone(utteranceId: String) {
        pendingSpeech.remove(utteranceId)?.done?.countDown()
        if (activeSpeechId == utteranceId) activeSpeechId = null
        emit(utteranceId, "synthesizing", 95, "Synthèse terminée ; vérification du WAV.")
      }
      override fun onStop(utteranceId: String, interrupted: Boolean) {
        failSpeech(utteranceId, if (interrupted) "Synthèse interrompue par Android." else "Synthèse arrêtée par Android.")
      }
      @Deprecated("Deprecated in Java")
      override fun onError(utteranceId: String) { failSpeech(utteranceId, "La synthèse vocale Android a échoué.") }
      override fun onError(utteranceId: String, errorCode: Int) { failSpeech(utteranceId, "Erreur de synthèse Android ($errorCode).") }
    })
  }

  private fun failSpeech(id: String, message: String) {
    pendingSpeech[id]?.let { it.failure = message; it.done.countDown() }
    if (activeSpeechId == id) activeSpeechId = null
  }

  private fun emit(id: String, stage: String, percent: Int, message: String) {
    main.post { if (!destroyed.get()) sendEvent("onNativeProgress", mapOf(
      "operationId" to id, "stage" to stage, "percent" to percent, "message" to message
    )) }
  }

  private data class PendingSpeech(val id: String, val file: File, val done: CountDownLatch = CountDownLatch(1), @Volatile var failure: String? = null)
}
