package expo.modules.vgtabmuscriptor

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log

/**
 * Foreground Service keeping on-device MuScriptor transcription alive when
 * the screen dims or the user briefly switches apps on Android 12–15+.
 */
class MuscriptorForegroundService : Service() {
  companion object {
    private const val TAG = "VgTabMuscriptorSvc"
    private const val CHANNEL_ID = "vgtab_muscriptor_tx"
    private const val NOTIFICATION_ID = 4208
    private const val ACTION_START = "expo.modules.vgtabmuscriptor.ACTION_START"
    private const val ACTION_UPDATE = "expo.modules.vgtabmuscriptor.ACTION_UPDATE"
    private const val ACTION_STOP = "expo.modules.vgtabmuscriptor.ACTION_STOP"
    private const val EXTRA_MESSAGE = "message"
    private const val EXTRA_PROGRESS = "progress"

    fun start(context: Context, message: String) {
      try {
        val intent = Intent(context, MuscriptorForegroundService::class.java).apply {
          action = ACTION_START
          putExtra(EXTRA_MESSAGE, message)
          putExtra(EXTRA_PROGRESS, 0)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
      } catch (t: Throwable) {
        Log.w(TAG, "Unable to start foreground service: ${t.message}")
      }
    }

    fun update(context: Context, message: String, progressPct: Int) {
      try {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        nm.notify(NOTIFICATION_ID, buildNotification(context, message, progressPct.coerceIn(0, 100)))
      } catch (_: Throwable) {
      }
    }

    fun stop(context: Context) {
      try {
        context.stopService(Intent(context, MuscriptorForegroundService::class.java))
      } catch (_: Throwable) {
      }
    }

    private fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
          val ch = NotificationChannel(
            CHANNEL_ID,
            "Offline Audio Transcription",
            NotificationManager.IMPORTANCE_LOW,
          )
          ch.setShowBadge(false)
          nm.createNotificationChannel(ch)
        }
      }
    }

    private fun buildNotification(context: Context, message: String, progressPct: Int): Notification {
      ensureChannel(context)
      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(context, CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(context)
      }
      return builder
        .setContentTitle("VGTab Offline AI")
        .setContentText(message)
        .setSmallIcon(android.R.drawable.ic_media_play)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setProgress(100, progressPct, progressPct <= 0)
        .build()
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopForegroundCompat()
        stopSelf()
      }
      ACTION_UPDATE -> {
        val msg = intent.getStringExtra(EXTRA_MESSAGE) ?: "Transcribing audio…"
        val pct = intent.getIntExtra(EXTRA_PROGRESS, 0)
        update(this, msg, pct)
      }
      else -> {
        val msg = intent?.getStringExtra(EXTRA_MESSAGE) ?: "Transcribing audio…"
        val pct = intent?.getIntExtra(EXTRA_PROGRESS, 0) ?: 0
        try {
          val notif = buildNotification(this, msg, pct)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val type = if (Build.VERSION.SDK_INT >= 35) {
              ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC or
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING
            } else {
              ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            }
            startForeground(NOTIFICATION_ID, notif, type)
          } else {
            startForeground(NOTIFICATION_ID, notif)
          }
        } catch (t: Throwable) {
          Log.w(TAG, "startForeground failed: ${t.message}")
        }
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    stopForegroundCompat()
    super.onDestroy()
  }

  private fun stopForegroundCompat() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        stopForeground(STOP_FOREGROUND_REMOVE)
      } else {
        @Suppress("DEPRECATION")
        stopForeground(true)
      }
    } catch (_: Throwable) {
    }
  }
}
