package expo.modules.voxlivre

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import java.util.concurrent.ConcurrentHashMap

/**
 * Keeps the application process important while the JS conversion pipeline
 * synthesizes and persists chapters. The actual conversion remains resumable
 * chapter-by-chapter in the existing application layer.
 */
class ConversionForegroundService : Service() {
  companion object {
    const val ACTION_START = "expo.modules.voxlivre.action.START_CONVERSION"
    const val ACTION_UPDATE = "expo.modules.voxlivre.action.UPDATE_CONVERSION"
    const val ACTION_STOP = "expo.modules.voxlivre.action.STOP_CONVERSION"
    const val EXTRA_TASK_ID = "task_id"
    const val EXTRA_TITLE = "task_title"
    const val EXTRA_PERCENT = "task_percent"
    const val EXTRA_MESSAGE = "task_message"
    const val EXTRA_COMPLETED = "task_completed"
    private const val CHANNEL_ID = "voxlivre_conversions"
    private const val NOTIFICATION_ID = 4817
    private val activeTasks = ConcurrentHashMap<String, TaskState>()

    private data class TaskState(val title: String, val percent: Int, val message: String)
  }

  private var wakeLock: PowerManager.WakeLock? = null

  override fun onCreate() {
    super.onCreate()
    createChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action ?: return START_NOT_STICKY
    val taskId = intent.getStringExtra(EXTRA_TASK_ID).orEmpty()
    if (taskId.isBlank()) return START_NOT_STICKY

    when (action) {
      ACTION_START -> {
        activeTasks[taskId] = TaskState(
          intent.getStringExtra(EXTRA_TITLE) ?: "Conversion en cours",
          0,
          "Préparation de la conversion locale…"
        )
        acquireWakeLock()
        showForegroundNotification()
      }
      ACTION_UPDATE -> {
        val previous = activeTasks[taskId] ?: TaskState("Conversion en cours", 0, "")
        activeTasks[taskId] = previous.copy(
          title = intent.getStringExtra(EXTRA_TITLE) ?: previous.title,
          percent = intent.getIntExtra(EXTRA_PERCENT, previous.percent).coerceIn(0, 100),
          message = intent.getStringExtra(EXTRA_MESSAGE) ?: previous.message
        )
        if (activeTasks.isNotEmpty()) showForegroundNotification()
      }
      ACTION_STOP -> {
        val finished = activeTasks.remove(taskId)
        val completed = intent.getBooleanExtra(EXTRA_COMPLETED, false)
        val message = intent.getStringExtra(EXTRA_MESSAGE)
          ?: if (completed) "Votre livre audio est prêt." else "La conversion a été interrompue."
        if (finished != null) postCompletionNotification(
          finished.title,
          completed,
          message,
          taskId
        )
        if (activeTasks.isEmpty()) {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
          } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
          }
          releaseWakeLock()
          stopSelf()
        } else {
          showForegroundNotification()
        }
      }
    }
    return START_NOT_STICKY
  }

  private fun acquireWakeLock() {
    if (wakeLock?.isHeld == true) return
    val power = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VOXLIVRE:Conversion").apply {
      setReferenceCounted(false)
      acquire(6L * 60L * 60L * 1000L)
    }
  }

  private fun releaseWakeLock() {
    runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
    wakeLock = null
  }

  private fun showForegroundNotification() {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val first = activeTasks.values.firstOrNull() ?: return
    val count = activeTasks.size
    val title = if (count == 1) first.title else "$count conversions VOXLIVRE"
    val body = if (count == 1) first.message else "Traitement local de $count livres en cours."
    val percent = if (count == 1) first.percent else activeTasks.values.map { it.percent }.average().toInt()
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(
        this, 4817, it,
        PendingIntent.FLAG_UPDATE_CURRENT or
          (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
      )
    }

    val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setContentIntent(contentIntent)
      .setCategory(Notification.CATEGORY_PROGRESS)
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .setProgress(100, percent, false)
      .build()

    if (Build.VERSION.SDK_INT >= 35) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING
      )
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    manager.notify(NOTIFICATION_ID, notification)
  }

  private fun postCompletionNotification(title: String, completed: Boolean, message: String, taskId: String) {
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val notification = builder
      .setSmallIcon(if (completed) android.R.drawable.stat_sys_download_done else android.R.drawable.ic_dialog_info)
      .setContentTitle(if (completed) "Livre audio terminé · $title" else "Conversion arrêtée · $title")
      .setContentText(message)
      .setStyle(Notification.BigTextStyle().bigText(message))
      .setAutoCancel(true)
      .setOnlyAlertOnce(true)
      .build()
    val notificationId = NOTIFICATION_ID + 1 + (taskId.hashCode().toLong().and(0x7fffffffL) % 10000L).toInt()
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(notificationId, notification)
  }

  private fun createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Conversions VOXLIVRE",
      NotificationManager.IMPORTANCE_LOW
    ).apply {
      description = "Progression des conversions de livres audio."
      setShowBadge(false)
    }
    manager.createNotificationChannel(channel)
  }

  override fun onTimeout(startId: Int, fgsType: Int) {
    // Android 15 requires a mediaProcessing service to stop promptly on timeout.
    releaseWakeLock()
    activeTasks.clear()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf(startId)
  }

  override fun onDestroy() {
    releaseWakeLock()
    activeTasks.clear()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
