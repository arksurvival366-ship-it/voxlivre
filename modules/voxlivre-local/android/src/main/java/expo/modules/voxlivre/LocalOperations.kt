package expo.modules.voxlivre

import android.content.Context
import android.net.Uri
import expo.modules.kotlin.Promise
import java.io.File
import java.io.FileInputStream
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

internal class LocalOperation(
  val id: String,
  private val promise: Promise,
  private val destroyed: () -> Boolean,
  private val emit: (String, String, Int, String) -> Unit
) {
  val cancelled = AtomicBoolean(false)
  private val settled = AtomicBoolean(false)
  private val files = mutableListOf<File>()
  private var retained: File? = null

  fun check() {
    if (cancelled.get() || destroyed() || Thread.currentThread().isInterrupted) {
      throw LocalFailure("E_CANCELLED", "Opération annulée : $id.")
    }
  }

  fun progress(stage: String, percent: Int, message: String) {
    check()
    emit(id, stage, percent.coerceIn(0, 100), message)
  }

  fun track(file: File): File {
    synchronized(files) { files.add(file) }
    return file
  }

  @Synchronized
  fun succeed(result: Map<String, Any>, output: File? = null) {
    check()
    if (settled.compareAndSet(false, true)) {
      retained = output
      promise.resolve(result)
    }
  }

  @Synchronized
  fun fail(error: Throwable) {
    if (settled.compareAndSet(false, true)) {
      val local = error as? LocalFailure
      promise.reject(local?.errorCode ?: "E_LOCAL_OPERATION", error.message ?: "Échec natif local.", error)
    }
  }

  @Synchronized
  fun cancel(): Boolean {
    if (settled.get()) return false
    cancelled.set(true)
    fail(LocalFailure("E_CANCELLED", "Opération annulée : $id."))
    return true
  }

  /** Appelé par le worker APRÈS fermeture des ressources, jamais pendant une écriture. */
  fun cleanup() {
    synchronized(files) {
      files.filter { it != retained }.forEach { file ->
        if (file.isDirectory) file.deleteRecursively() else file.delete()
      }
      files.clear()
    }
  }
}

internal object LocalFiles {
  const val MAX_PDF_INPUT = 100L * 1024 * 1024
  const val MAX_AUDIO_INPUT = 250L * 1024 * 1024

  fun directory(context: Context): File = File(context.filesDir, "voxlivre-local").also {
    if (!it.isDirectory && !it.mkdirs()) throw LocalFailure("E_STORAGE", "Impossible de créer le dossier privé voxlivre-local.")
  }

  fun newFile(context: Context, operation: LocalOperation, suffix: String): File =
    operation.track(File(directory(context), "${UUID.randomUUID()}$suffix"))

  /** Copie flux -> disque pour disposer d'une source seekable, même pour content://. */
  fun importFile(context: Context, value: String, operation: LocalOperation, maxBytes: Long, suffix: String): File {
    operation.check()
    val uri = Uri.parse(value)
    val source = when (uri.scheme) {
      "content" -> context.contentResolver.openInputStream(uri)
        ?: throw LocalFailure("E_URI", "Le fournisseur de contenu ne permet pas de lire ce fichier.")
      "file" -> {
        if (!uri.authority.isNullOrEmpty()) throw LocalFailure("E_URI", "URI file distante refusée.")
        FileInputStream(File(uri.path ?: throw LocalFailure("E_URI", "Chemin file manquant.")))
      }
      else -> throw LocalFailure("E_URI", "Seules les URI locales file:// et content:// sont acceptées.")
    }
    source.use { input ->
      val destination = newFile(context, operation, suffix)
      destination.outputStream().buffered().use { output ->
        val buffer = ByteArray(64 * 1024)
        var total = 0L
        while (true) {
          operation.check()
          val read = input.read(buffer)
          if (read < 0) break
          if (read == 0) continue
          total += read
          if (total > maxBytes) throw LocalFailure("E_INPUT_TOO_LARGE", "Fichier source trop volumineux (limite ${maxBytes / 1024 / 1024} Mio).")
          output.write(buffer, 0, read)
        }
        if (total == 0L) throw LocalFailure("E_INPUT_EMPTY", "Fichier source vide.")
      }
      return destination
    }
  }
}
