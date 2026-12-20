package app.vdvoem.widget

import android.content.Context
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Тихие push от сервера (Firebase Cloud Messaging): партнёр сменил статус — виджет обновляется
 * сразу, даже если приложение закрыто. Без google-services.json Firebase не настроен,
 * сюда ничего не приходит, и виджет живёт на фоновом обновлении раз в 15 минут.
 */
class WidgetPushService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val context = applicationContext
    when (message.data["type"]) {
      "status" -> {
        val raw = message.data["status"] ?: return
        val applied = runCatching { applyStatus(context, JSONObject(raw)) }.getOrDefault(false)
        // Статус не подошёл к сохранённой паре (например, пара сменилась): забрать всё с сервера.
        if (applied) WidgetRenderer.updateAll(context) else WidgetSync.refreshNow(context, force = false)
      }
      "refresh" -> WidgetSync.refreshNow(context, force = false)
    }
  }

  override fun onNewToken(token: String) {
    // Приложение тоже отправит токен при следующем запуске; здесь — на случай, если оно закрыто.
    WidgetStore.session(applicationContext)?.let { sendToken(it, token) }
  }

  companion object {
    private const val TAG = "VdvoemWidgetPush"

    /** Кладёт статус из push в данные виджета. false — статус не относится к текущей паре. */
    internal fun applyStatus(context: Context, status: JSONObject): Boolean = synchronized(WidgetStore.lock) {
      val session = WidgetStore.session(context) ?: return@synchronized true
      val stored = WidgetStore.data(context)
      if (!stored.signedIn || !stored.paired) return@synchronized false
      val userId = status.optString("userId")
      val mood = status.stringOrNull("mood")
      val text = status.stringOrNull("text")
      val updatedAt = status.stringOrNull("updatedAt")
      val next = when (userId) {
        stored.partnerId ->
          if ((updatedAt ?: "") >= (stored.partnerUpdatedAt ?: "")) {
            stored.copy(partnerMood = mood, partnerText = text, partnerUpdatedAt = updatedAt)
          } else stored
        session.meId ->
          if ((updatedAt ?: "") >= (stored.myUpdatedAt ?: "")) {
            stored.copy(myMood = mood, myText = text, myUpdatedAt = updatedAt)
          } else stored
        else -> return@synchronized false
      }
      WidgetStore.saveData(context, next)
      true
    }

    /** Токен устройства FCM или null, если Firebase в этой сборке не настроен. Не с главного потока. */
    fun token(context: Context): String? {
      if (FirebaseApp.getApps(context).isEmpty()) return null
      return runCatching { Tasks.await(FirebaseMessaging.getInstance().token, 20, TimeUnit.SECONDS) }
        .onFailure { Log.w(TAG, "Нет токена FCM", it) }
        .getOrNull()
    }

    /** PUT /me/push-token от имени сохранённой сессии. */
    fun sendToken(session: WidgetStore.Session, token: String) {
      runCatching {
        val connection = URL(session.apiUrl + "/me/push-token").openConnection() as HttpURLConnection
        try {
          connection.requestMethod = "PUT"
          connection.connectTimeout = 30_000
          connection.readTimeout = 60_000
          connection.doOutput = true
          connection.setRequestProperty("Authorization", "Bearer ${session.token}")
          connection.setRequestProperty("Content-Type", "application/json")
          connection.outputStream.use { it.write(JSONObject().put("token", token).toString().toByteArray()) }
          connection.responseCode
        } finally {
          connection.disconnect()
        }
      }.onFailure { Log.w(TAG, "Токен FCM не отправлен", it) }
    }
  }
}
