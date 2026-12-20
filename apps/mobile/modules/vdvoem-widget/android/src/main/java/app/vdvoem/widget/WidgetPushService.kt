package app.vdvoem.widget

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Тихие push от сервера (Firebase Cloud Messaging): партнёр сменил статус — виджет обновляется
 * сразу, даже если приложение закрыто. Без google-services.json Firebase не настроен,
 * сюда ничего не приходит, и виджет живёт на фоновом обновлении раз в 15 минут.
 */
class WidgetPushService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val context = applicationContext
    // Виджета на рабочем столе нет: обновлять нечего (данные передаст приложение при запуске).
    if (!WidgetRenderer.hasWidgets(context)) return
    when (message.data["type"]) {
      "status" -> {
        val raw = message.data["status"] ?: return
        when (runCatching { applyStatus(context, JSONObject(raw)) }.getOrDefault(Applied.UNKNOWN)) {
          Applied.YES -> WidgetRenderer.updateAll(context)
          Applied.NO_SESSION -> Unit
          // Статус не подошёл к сохранённой паре (например, пара сменилась): забрать всё с сервера.
          Applied.UNKNOWN -> refreshFromPush(context)
        }
      }
      "refresh" -> refreshFromPush(context)
    }
  }

  /**
   * Забрать данные прямо сейчас: у обработчика push около 10 секунд и разрешение на сеть даже в Doze,
   * а WorkManager в Doze ждал бы окна обслуживания. Сервер только что прислал push — он не спит.
   * Не вышло — обычная фоновая задача.
   */
  private fun refreshFromPush(context: Context) {
    val session = WidgetStore.session(context) ?: return
    val startedAt = System.currentTimeMillis()
    try {
      val data = WidgetApi.fetch(session, connectTimeoutMs = 4_000, readTimeoutMs = 4_000)
      WidgetApi.save(context, session, data, startedAt)
      WidgetRenderer.updateAll(context)
    } catch (e: Exception) {
      Log.w(TAG, "Обновление по push не удалось, ставлю фоновую задачу", e)
      WidgetSync.refreshNow(context, force = false)
    }
  }

  override fun onNewToken(token: String) {
    // Приложение тоже отправит токен при следующем запуске; здесь — на случай, если оно закрыто.
    WidgetStore.session(applicationContext)?.let { sendToken(it, token) }
  }

  companion object {
    private const val TAG = "VdvoemWidgetPush"

    internal enum class Applied { YES, NO_SESSION, UNKNOWN }

    /** Кладёт статус из push в данные виджета. UNKNOWN — статус не относится к сохранённой паре. */
    internal fun applyStatus(context: Context, status: JSONObject): Applied = synchronized(WidgetStore.lock) {
      val session = WidgetStore.session(context) ?: return@synchronized Applied.NO_SESSION
      val stored = WidgetStore.data(context)
      if (!stored.signedIn || !stored.paired) return@synchronized Applied.UNKNOWN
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
        else -> return@synchronized Applied.UNKNOWN
      }
      WidgetStore.saveData(context, next)
      Applied.YES
    }

    /** Firebase настроен в этой сборке (есть google-services.json). */
    fun firebaseConfigured(context: Context) = FirebaseApp.getApps(context).isNotEmpty()

    /** PUT /me/push-token от имени сохранённой сессии. */
    private fun sendToken(session: WidgetStore.Session, token: String) {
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
