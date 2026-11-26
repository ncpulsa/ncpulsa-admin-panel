package id.ncpulsa.member

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class NcPulsaMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        getSharedPreferences("ncpulsa_member", Context.MODE_PRIVATE)
            .edit().putString("fcm_token", token).apply()
        val session = getSharedPreferences("ncpulsa_member", Context.MODE_PRIVATE)
            .getString("session_token", null)
        if (!session.isNullOrBlank() && token.isNotBlank()) {
            CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                try { NcPulsaApi.registerFcmToken(token, session) }
                catch (error: Exception) { android.util.Log.w("NcPulsaFCM", "Token registration failed", error) }
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val title = message.notification?.title
            ?: message.data["title"] ?: "Status transaksi NcPulsa"
        val body = message.notification?.body
            ?: message.data["body"] ?: "Ada pembaruan transaksi Anda."
        showNotification(this, title, body, message.data["transaction_id"], message.data["ticket_id"])
    }

    companion object {
        const val CHANNEL_ID = "ncpulsa_transaction_updates"

        fun showNotification(context: Context, title: String, body: String, transactionId: String?, supportTicketId: String? = null) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                manager.createNotificationChannel(
                    NotificationChannel(CHANNEL_ID, "Status Transaksi", NotificationManager.IMPORTANCE_HIGH)
                        .apply {
                            description = "Pemberitahuan chat dan transaksi NcPulsa"
                            enableVibration(true)
                        }
                )
            }
            val openApp = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                if (!transactionId.isNullOrBlank()) putExtra("transaction_id", transactionId)
                if (!supportTicketId.isNullOrBlank()) putExtra("support_ticket_id", supportTicketId)
                if (!supportTicketId.isNullOrBlank()) putExtra("open_support_chat", true)
            }
            val requestCode = (supportTicketId ?: transactionId)?.hashCode() ?: (System.currentTimeMillis() % Int.MAX_VALUE).toInt()
            val pending = PendingIntent.getActivity(
                context, requestCode, openApp,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_ncpulsa)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setColor(android.graphics.Color.rgb(13, 72, 165))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setAutoCancel(true)
                .setContentIntent(pending)
                .build()
            try {
                NotificationManagerCompat.from(context).notify(requestCode, notification)
            } catch (_: SecurityException) {
                android.util.Log.w("NcPulsaFCM", "Notification permission is not granted")
            }
        }
    }
}
