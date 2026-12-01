package com.quickshare.app.background

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import java.net.ServerSocket
import java.util.concurrent.Executors

/**
 * QuickShareBackgroundReceiver
 *
 * Keeps local Wi-Fi transfer discovery and incoming file socket acceptance active
 * while QuickShare is minimized or running in the background on Android.
 *
 * Manifest requirements:
 * - FOREGROUND_SERVICE
 * - FOREGROUND_SERVICE_DATA_SYNC
 * - POST_NOTIFICATIONS (Android 13+)
 * - REQUEST_IGNORE_BATTERY_OPTIMIZATIONS (optional user-approved exemption)
 */
class QuickShareBackgroundReceiver : Service() {

    companion object {
        const val CHANNEL_BACKGROUND = "quickshare_background_service"
        const val CHANNEL_RECEIVED = "quickshare_received_files"
        const val FOREGROUND_NOTIFICATION_ID = 4101
        const val EXTRA_TRANSFER_ID = "transferId"
        const val LOCAL_TRANSFER_PORT = 43210

        fun isBatteryOptimizationIgnored(context: Context): Boolean {
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            return pm.isIgnoringBatteryOptimizations(context.packageName)
        }

        fun buildBatteryOptimizationIntent(context: Context): Intent {
            return Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }
    }

    private val executor = Executors.newSingleThreadExecutor()
    private var serverSocket: ServerSocket? = null
    @Volatile
    private var running = false

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val foregroundNotification = buildForegroundNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                FOREGROUND_NOTIFICATION_ID,
                foregroundNotification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(FOREGROUND_NOTIFICATION_ID, foregroundNotification)
        }

        startLocalListener()
        return START_STICKY
    }

    private fun startLocalListener() {
        if (running) return
        running = true
        executor.execute {
            try {
                serverSocket = ServerSocket(LOCAL_TRANSFER_PORT)
                while (running) {
                    val client = serverSocket?.accept() ?: break
                    // Dispatch incoming local-network QuickShare stream to transfer session handler.
                    // Apply user receivingMode ('ask', 'trusted-auto', 'trusted-only') before writing bytes.
                    client.close()
                }
            } catch (_: Exception) {
                // Socket closed during service shutdown
            }
        }
    }

    /**
     * Trigger genuine OS notification ONLY AFTER the file is 100% written & verified on storage.
     */
    fun notifyFileReceived(
        transferId: String,
        senderDeviceName: String,
        fileName: String,
        formattedSize: String
    ) {
        val deepLinkIntent = Intent(Intent.ACTION_VIEW).apply {
            data = Uri.parse("quickshare://received/$transferId")
            putExtra(EXTRA_TRANSFER_ID, transferId)
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        val pendingIntent = PendingIntent.getActivity(
            this,
            transferId.hashCode(),
            deepLinkIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(this, CHANNEL_RECEIVED)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("QuickShare — File received")
            .setContentText("From: $senderDeviceName · $fileName ($formattedSize)")
            .setStyle(
                NotificationCompat.BigTextStyle().bigText(
                    "From: $senderDeviceName\nFile: $fileName\nSize: $formattedSize\n\nTap to view or save."
                )
            )
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()

        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(transferId.hashCode(), notification)
    }

    private fun buildForegroundNotification(): Notification {
        return NotificationCompat.Builder(this, CHANNEL_BACKGROUND)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("QuickShare background receiving active")
            .setContentText("Ready for nearby Wi-Fi transfers according to your privacy rules.")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun createNotificationChannels() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val bgChannel = NotificationChannel(
            CHANNEL_BACKGROUND,
            "QuickShare Background Receiving",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps local Wi-Fi transfer listening active while QuickShare is minimized."
        }

        val receivedChannel = NotificationChannel(
            CHANNEL_RECEIVED,
            "Received Files",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Alerts when a file from another QuickShare device is received and saved."
        }

        manager.createNotificationChannel(bgChannel)
        manager.createNotificationChannel(receivedChannel)
    }

    override fun onDestroy() {
        running = false
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
