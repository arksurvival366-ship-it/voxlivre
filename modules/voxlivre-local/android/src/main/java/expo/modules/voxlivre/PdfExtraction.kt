package expo.modules.voxlivre

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.io.MemoryUsageSetting
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import java.io.File
import java.io.Writer
import java.util.UUID
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

internal object PdfExtraction {
  private const val MAX_PAGES = 500
  private const val MAX_TEXT_CHARS = 2_000_000
  private const val MIN_TEXT_CHARACTERS = 20
  private const val MAX_RENDER_SIDE = 1600
  private const val MAX_RENDER_PIXELS = 4_000_000L
  private var initialized = false

  @Synchronized
  private fun initialize(context: Context) {
    if (!initialized) {
      PDFBoxResourceLoader.init(context.applicationContext)
      initialized = true
    }
  }

  fun extract(context: Context, uri: String, operation: LocalOperation, ocrEnabled: Boolean): Map<String, Any> {
    initialize(context)
    operation.progress("reading", 0, "Lecture du fichier PDF local.")
    val source = LocalFiles.importFile(context, uri, operation, LocalFiles.MAX_PDF_INPUT, ".input.pdf")
    val scratch = operation.track(File(LocalFiles.directory(context), "${UUID.randomUUID()}.scratch"))
    if (!scratch.mkdirs()) throw LocalFailure("E_STORAGE", "Impossible de créer le cache PDF privé.")
    val memory = MemoryUsageSetting.setupMixed(16L * 1024 * 1024, 250L * 1024 * 1024).setTempDir(scratch)
    val document = try {
      PDDocument.load(source, memory)
    } catch (error: InvalidPasswordException) {
      throw LocalFailure("E_PDF_ENCRYPTED", "PDF chiffré ou protégé par mot de passe : import non pris en charge.", error)
    }
    var renderer: PdfRenderer? = null
    var recognizer: TextRecognizer? = null
    try {
      operation.check()
      if (document.isEncrypted) throw LocalFailure("E_PDF_ENCRYPTED", "Les PDF chiffrés ne sont pas pris en charge, même avec mot de passe vide.")
      val count = document.numberOfPages
      if (count !in 1..MAX_PAGES) throw LocalFailure("E_PDF_PAGE_LIMIT", "Le PDF doit contenir entre 1 et $MAX_PAGES pages.")
      val stripper = PDFTextStripper().apply { sortByPosition = true }
      val pages = ArrayList<Map<String, Any>>(count)
      val warnings = mutableListOf<String>()
      var totalChars = 0
      var ocrPages = 0
      for (index in 0 until count) {
        operation.check()
        val number = index + 1
        stripper.startPage = number
        stripper.endPage = number
        val writer = LimitedTextWriter(MAX_TEXT_CHARS - totalChars, operation)
        stripper.writeText(document, writer)
        var text = writer.text().trim()
        var method = "text"
        val nativeMeaningful = meaningful(text)
        if (nativeMeaningful < MIN_TEXT_CHARACTERS) {
          if (ocrEnabled) {
            operation.progress("recognizing", index * 100 / count, "OCR latin local de la page $number/$count.")
            if (renderer == null) {
              val descriptor = ParcelFileDescriptor.open(source, ParcelFileDescriptor.MODE_READ_ONLY)
              renderer = try {
                PdfRenderer(descriptor)
              } catch (error: Throwable) {
                descriptor.close()
                throw LocalFailure("E_PDF_RENDER", "Impossible de rasteriser le PDF pour l'OCR.", error)
              }
              if (renderer.pageCount != count) throw LocalFailure("E_PDF_RENDER", "Nombre de pages incohérent entre PDFBox et PdfRenderer.")
            }
            if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            val recognized = recognize(renderer, recognizer, index, operation).trim()
            ocrPages++
            if (meaningful(recognized) >= nativeMeaningful) {
              text = recognized
              method = "ocr"
            }
            if (text.isBlank()) warnings.add("Page $number : aucun texte détecté, même après OCR.")
            else if (meaningful(text) < MIN_TEXT_CHARACTERS) warnings.add("Page $number : texte très court après OCR.")
          } else {
            warnings.add("Page $number : texte insuffisant ; OCR désactivé.")
          }
        }
        operation.check()
        if (text.length > MAX_TEXT_CHARS - totalChars) throw LocalFailure("E_PDF_TEXT_LIMIT", "Le texte du PDF dépasse 2 000 000 caractères.")
        totalChars += text.length
        pages.add(mapOf("number" to number, "text" to text, "method" to method))
        operation.progress("reading", number * 100 / count, "Page $number/$count extraite.")
      }
      return mapOf("pages" to pages, "warnings" to warnings, "ocrPages" to ocrPages)
    } finally {
      // Chaque fermeture est tentée même si une autre échoue.
      try {
        recognizer?.close()
      } finally {
        try {
          renderer?.close() // PdfRenderer est propriétaire de son ParcelFileDescriptor.
        } finally {
          document.close()
        }
      }
    }
  }

  private fun recognize(renderer: PdfRenderer, recognizer: TextRecognizer, index: Int, operation: LocalOperation): String {
    operation.check()
    val page = renderer.openPage(index)
    val bitmap = try {
      if (page.width <= 0 || page.height <= 0) throw LocalFailure("E_PDF_RENDER", "Dimensions de page PDF invalides.")
      val scale = min(
        MAX_RENDER_SIDE.toDouble() / max(page.width, page.height),
        sqrt(MAX_RENDER_PIXELS.toDouble() / (page.width.toDouble() * page.height))
      )
      val width = max(1, floor(page.width * scale).toInt())
      val height = max(1, floor(page.height * scale).toInt())
      Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { image ->
        try {
          image.eraseColor(Color.WHITE)
          page.render(image, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        } catch (error: Throwable) {
          image.recycle()
          throw error
        }
      }
    } finally {
      page.close()
    }
    var task: Task<Text>? = null
    try {
      operation.check()
      task = recognizer.process(InputImage.fromBitmap(bitmap, 0))
      val text = Tasks.await(task, 30, TimeUnit.SECONDS).text
      operation.check()
      return text
    } catch (error: TimeoutException) {
      throw LocalFailure("E_OCR_TIMEOUT", "L'OCR local de la page ${index + 1} n'a pas terminé en 30 secondes.", error)
    } finally {
      val pending = task
      // Après timeout/interruption, ML Kit peut encore lire le bitmap : ne pas le recycler prématurément.
      if (pending == null || pending.isComplete) bitmap.recycle()
      else pending.addOnCompleteListener(Executor { command -> command.run() }) { bitmap.recycle() }
    }
  }

  private fun meaningful(text: String): Int = text.count { it.isLetterOrDigit() }

  /** Limite également pendant l'extraction, sans getText() non borné par page. */
  private class LimitedTextWriter(private val limit: Int, private val operation: LocalOperation) : Writer() {
    private val buffer = StringBuilder()
    override fun write(chars: CharArray, offset: Int, length: Int) {
      operation.check()
      if (length > limit - buffer.length) throw LocalFailure("E_PDF_TEXT_LIMIT", "Le texte du PDF dépasse 2 000 000 caractères.")
      buffer.append(chars, offset, length)
    }
    override fun flush() = Unit
    override fun close() = Unit
    fun text(): String = buffer.toString()
  }
}
