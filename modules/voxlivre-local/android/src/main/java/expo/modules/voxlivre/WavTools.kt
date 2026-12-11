package expo.modules.voxlivre

import android.net.Uri
import java.io.File
import java.io.RandomAccessFile

internal class LocalFailure(val errorCode: String, message: String, cause: Throwable? = null) :
  Exception(message, cause)

/** Un seul contrat audio : RIFF/WAVE PCM signé 16 bits, little-endian, mono/stéréo. */
internal object WavTools {
  const val MAX_PCM_BYTES = 250L * 1024 * 1024
  const val HEADER_BYTES = 44L

  data class Info(
    val sampleRate: Int,
    val channels: Int,
    val dataBytes: Long,
    val durationMs: Long
  ) {
    fun result(file: File): Map<String, Any> = mapOf(
      "uri" to Uri.fromFile(file).toString(),
      "size" to file.length(),
      "durationMs" to durationMs,
      "sampleRate" to sampleRate,
      "channels" to channels
    )
  }

  fun writeHeader(file: RandomAccessFile, sampleRate: Int, channels: Int, dataBytes: Long) {
    checkFormat(sampleRate, channels)
    if (dataBytes !in 0..MAX_PCM_BYTES || dataBytes % (channels * 2) != 0L) {
      throw LocalFailure("E_WAV_SIZE", "Taille PCM invalide ou supérieure à 250 Mio.")
    }
    file.seek(0)
    file.writeBytes("RIFF")
    write32(file, 36 + dataBytes)
    file.writeBytes("WAVEfmt ")
    write32(file, 16)
    write16(file, 1)
    write16(file, channels)
    write32(file, sampleRate.toLong())
    write32(file, sampleRate.toLong() * channels * 2)
    write16(file, channels * 2)
    write16(file, 16)
    file.writeBytes("data")
    write32(file, dataBytes)
  }

  fun inspect(file: File): Info {
    if (!file.isFile || file.length() < HEADER_BYTES || file.length() > MAX_PCM_BYTES + 1024 * 1024) {
      throw LocalFailure("E_WAV_INVALID", "Fichier WAV absent, vide ou trop volumineux.")
    }
    RandomAccessFile(file, "r").use { input ->
      if (tag(input) != "RIFF") invalid("En-tête RIFF attendu.")
      val riffBytes = read32(input)
      if (tag(input) != "WAVE" || riffBytes + 8 != input.length()) {
        invalid("RIFF/WAVE tronqué ou taille déclarée incorrecte.")
      }
      var rate = 0
      var channels = 0
      var byteRate = 0L
      var blockAlign = 0
      var hasFormat = false
      var dataBytes: Long? = null
      while (input.filePointer < input.length()) {
        if (input.length() - input.filePointer < 8) invalid("Chunk WAV tronqué.")
        val chunk = tag(input)
        val size = read32(input)
        val start = input.filePointer
        val next = start + size + (size and 1)
        if (next > input.length()) invalid("Chunk WAV hors du fichier.")
        when (chunk) {
          "fmt " -> {
            if (hasFormat || size < 16) invalid("Chunk fmt invalide.")
            val encoding = read16(input)
            channels = read16(input)
            val unsignedRate = read32(input)
            if (unsignedRate > Int.MAX_VALUE) invalid("Fréquence WAV invalide.")
            rate = unsignedRate.toInt()
            byteRate = read32(input)
            blockAlign = read16(input)
            val bits = read16(input)
            if (encoding != 1 || bits != 16) {
              throw LocalFailure("E_PCM_UNSUPPORTED", "Seul le WAV PCM signé 16 bits est accepté (format=$encoding, bits=$bits).")
            }
            checkFormat(rate, channels)
            hasFormat = true
          }
          "data" -> {
            if (dataBytes != null) invalid("Plusieurs chunks data ne sont pas pris en charge.")
            dataBytes = size
          }
        }
        input.seek(next)
      }
      val bytes = dataBytes ?: invalid("Chunk data manquant.")
      if (!hasFormat || byteRate != rate.toLong() * channels * 2 || blockAlign != channels * 2) {
        invalid("Description PCM incohérente.")
      }
      if (bytes <= 0 || bytes > MAX_PCM_BYTES || bytes % blockAlign != 0L) {
        invalid("Données PCM vides, mal alignées ou supérieures à 250 Mio.")
      }
      return Info(rate, channels, bytes, bytes * 1000 / byteRate)
    }
  }

  private fun checkFormat(rate: Int, channels: Int) {
    if (rate !in 1..384000 || channels !in 1..2) {
      throw LocalFailure("E_PCM_UNSUPPORTED", "PCM requis : 1 ou 2 canaux, fréquence entre 1 et 384000 Hz.")
    }
  }

  private fun tag(input: RandomAccessFile): String {
    val bytes = ByteArray(4)
    input.readFully(bytes)
    return String(bytes, Charsets.US_ASCII)
  }

  private fun read16(input: RandomAccessFile): Int = input.readUnsignedByte() or (input.readUnsignedByte() shl 8)
  private fun read32(input: RandomAccessFile): Long =
    read16(input).toLong() or (read16(input).toLong() shl 16)

  private fun write16(output: RandomAccessFile, value: Int) {
    output.write(value and 255)
    output.write((value ushr 8) and 255)
  }

  private fun write32(output: RandomAccessFile, value: Long) {
    write16(output, (value and 65535).toInt())
    write16(output, ((value ushr 16) and 65535).toInt())
  }

  private fun invalid(message: String): Nothing = throw LocalFailure("E_WAV_INVALID", message)
}
