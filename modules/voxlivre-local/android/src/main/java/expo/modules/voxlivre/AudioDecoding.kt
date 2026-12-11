package expo.modules.voxlivre

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import java.io.File
import java.io.RandomAccessFile
import java.util.concurrent.TimeUnit
import kotlin.math.min

internal object AudioDecoding {
  data class Decoded(val file: File, val info: WavTools.Info)
  private data class PcmFormat(val rate: Int, val channels: Int)

  fun decode(context: Context, uri: String, operation: LocalOperation): Decoded {
    operation.progress("reading", 0, "Lecture de la piste audio locale.")
    val source = LocalFiles.importFile(context, uri, operation, LocalFiles.MAX_AUDIO_INPUT, ".input.audio")
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    var started = false
    try {
      extractor.setDataSource(source.absolutePath)
      operation.check()
      var selected = -1
      var inputFormat: MediaFormat? = null
      for (index in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(index)
        if (format.getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true) {
          selected = index
          inputFormat = format
          break
        }
      }
      val format = inputFormat ?: throw LocalFailure("E_AUDIO_TRACK", "Aucune piste audio décodable dans ce fichier.")
      val mime = format.getString(MediaFormat.KEY_MIME) ?: throw LocalFailure("E_AUDIO_FORMAT", "Type de piste audio absent.")
      extractor.selectTrack(selected)
      val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
      // Demande explicite PCM16 ; le format de sortie est à nouveau vérifié, jamais supposé convertible.
      format.setInteger(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      val decoder = MediaCodec.createDecoderByType(mime)
      codec = decoder
      decoder.configure(format, null, null, 0)
      decoder.start()
      started = true
      val destination = LocalFiles.newFile(context, operation, ".wav")
      var pcmFormat: PcmFormat? = null
      var dataBytes = 0L
      var inputEnded = false
      var outputEnded = false
      var lastActivity = System.nanoTime()
      var lastPercent = -1
      var largestTimestampUs = 0L
      val info = MediaCodec.BufferInfo()
      val copyBuffer = ByteArray(64 * 1024)
      RandomAccessFile(destination, "rw").use { output ->
        output.setLength(0)
        output.write(ByteArray(WavTools.HEADER_BYTES.toInt()))
        while (!outputEnded) {
          operation.check()
          var advanced = false
          if (!inputEnded) {
            val index = decoder.dequeueInputBuffer(10_000)
            if (index >= 0) {
              val input = decoder.getInputBuffer(index) ?: throw LocalFailure("E_AUDIO_CODEC", "Buffer d'entrée du décodeur absent.")
              input.clear()
              if ((extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_ENCRYPTED) != 0) {
                throw LocalFailure("E_AUDIO_ENCRYPTED", "La piste audio chiffrée/DRM n'est pas prise en charge.")
              }
              val size = extractor.readSampleData(input, 0)
              if (size < 0) {
                decoder.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                inputEnded = true
              } else {
                val timestamp = extractor.sampleTime.coerceAtLeast(0)
                decoder.queueInputBuffer(index, 0, size, timestamp, 0)
                extractor.advance()
              }
              advanced = true
            }
          }
          val index = decoder.dequeueOutputBuffer(info, 10_000)
          when {
            index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
              val next = checkedFormat(decoder.outputFormat)
              if (dataBytes > 0 && pcmFormat != next) throw LocalFailure("E_AUDIO_FORMAT_CHANGE", "Le format PCM change pendant le décodage.")
              pcmFormat = next
              advanced = true
            }
            index >= 0 -> {
              try {
                val isConfig = (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0
                if (info.size > 0 && !isConfig) {
                  val next = checkedFormat(decoder.getOutputFormat(index))
                  if (dataBytes > 0 && pcmFormat != next) throw LocalFailure("E_AUDIO_FORMAT_CHANGE", "Le format PCM change pendant le décodage.")
                  pcmFormat = next
                  if (info.size % (next.channels * 2) != 0) throw LocalFailure("E_AUDIO_ALIGNMENT", "Buffer PCM16 mal aligné.")
                  if (dataBytes + info.size > WavTools.MAX_PCM_BYTES) throw LocalFailure("E_AUDIO_SIZE", "La sortie PCM dépasse 250 Mio.")
                  val buffer = decoder.getOutputBuffer(index) ?: throw LocalFailure("E_AUDIO_CODEC", "Buffer PCM de sortie absent.")
                  if (info.offset < 0 || info.size < 0 || info.offset.toLong() + info.size > buffer.capacity()) {
                    throw LocalFailure("E_AUDIO_CODEC", "Limites de buffer PCM invalides.")
                  }
                  buffer.position(info.offset)
                  buffer.limit(info.offset + info.size)
                  while (buffer.hasRemaining()) {
                    operation.check()
                    val bytes = min(copyBuffer.size, buffer.remaining())
                    buffer.get(copyBuffer, 0, bytes)
                    output.write(copyBuffer, 0, bytes)
                  }
                  dataBytes += info.size
                  largestTimestampUs = maxOf(largestTimestampUs, info.presentationTimeUs.coerceAtLeast(0))
                  if (durationUs > 0) {
                    val percent = (largestTimestampUs.toDouble() / durationUs * 100).toInt().coerceIn(0, 99)
                    if (percent != lastPercent) {
                      lastPercent = percent
                      operation.progress("reading", percent, "Décodage PCM : $dataBytes octets écrits.")
                    }
                  }
                }
                if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputEnded = true
              } finally {
                decoder.releaseOutputBuffer(index, false)
              }
              advanced = true
            }
            index == MediaCodec.INFO_TRY_AGAIN_LATER || index == MediaCodec.INFO_OUTPUT_BUFFERS_CHANGED -> Unit
            else -> throw LocalFailure("E_AUDIO_CODEC", "État de décodeur inattendu : $index.")
          }
          if (advanced) lastActivity = System.nanoTime()
          else if (System.nanoTime() - lastActivity > TimeUnit.SECONDS.toNanos(30)) {
            throw LocalFailure("E_AUDIO_TIMEOUT", "Le décodeur n'a produit aucun nouvel état pendant 30 secondes.")
          }
        }
        operation.check()
        if (!inputEnded || !outputEnded || dataBytes == 0L) throw LocalFailure("E_AUDIO_INCOMPLETE", "Le flux audio n'a pas atteint une fin PCM valide.")
        val finalFormat = pcmFormat ?: throw LocalFailure("E_AUDIO_FORMAT", "Format PCM de sortie absent.")
        operation.progress("writing", 0, "Finalisation de l'en-tête WAV ($dataBytes octets PCM).")
        WavTools.writeHeader(output, finalFormat.rate, finalFormat.channels, dataBytes)
        output.setLength(WavTools.HEADER_BYTES + dataBytes)
        output.fd.sync()
      }
      operation.check()
      val verified = WavTools.inspect(destination)
      operation.progress("reading", 100, "Fin de piste audio reçue et décodée.")
      operation.progress("writing", 100, "WAV PCM16 vérifié.")
      return Decoded(destination, verified)
    } finally {
      try {
        if (started) {
          try { codec?.stop() } catch (_: Exception) { /* release reste impératif. */ }
        }
        codec?.release()
      } finally {
        extractor.release()
      }
    }
  }

  private fun checkedFormat(format: MediaFormat): PcmFormat {
    if (format.getString(MediaFormat.KEY_MIME) != "audio/raw") throw LocalFailure("E_PCM_UNSUPPORTED", "Le décodeur n'a pas fourni du PCM audio/raw.")
    val encoding = if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
      format.getInteger(MediaFormat.KEY_PCM_ENCODING)
    } else {
      // Android MediaCodec : sans KEY_PCM_ENCODING, la sortie audio/raw par défaut est PCM16.
      AudioFormat.ENCODING_PCM_16BIT
    }
    if (encoding != AudioFormat.ENCODING_PCM_16BIT) throw LocalFailure("E_PCM_UNSUPPORTED", "Encodage PCM non pris en charge : $encoding (PCM16 requis).")
    if (!format.containsKey(MediaFormat.KEY_SAMPLE_RATE) || !format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
      throw LocalFailure("E_AUDIO_FORMAT", "Fréquence ou nombre de canaux PCM absent.")
    }
    val rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
    val channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    if (rate !in 1..384000 || channels !in 1..2) throw LocalFailure("E_PCM_UNSUPPORTED", "Seuls mono/stéréo PCM16 à fréquence valide sont pris en charge.")
    return PcmFormat(rate, channels)
  }
}
