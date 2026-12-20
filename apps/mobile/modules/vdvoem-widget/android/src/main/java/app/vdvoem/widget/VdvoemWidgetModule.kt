package app.vdvoem.widget

import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

/** Мост из JS: приложение передаёт сессию и свежие данные, виджет перерисовывается сразу. */
class VdvoemWidgetModule : Module() {
  private val context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("VdvoemWidget")

    /**
     * token/apiUrl/meId — null, если пользователь не вошёл.
     * coupleJson — JSON CoupleDto или "null"; statusesJson — JSON StatusDto[].
     */
    AsyncFunction("setState") { token: String?, apiUrl: String?, meId: String?, coupleJson: String?, statusesJson: String? ->
      val ctx = context
      val newSession = if (token != null && apiUrl != null && meId != null) WidgetStore.Session(token, apiUrl.trimEnd('/'), meId) else null
      val changed = synchronized(WidgetStore.lock) {
        val sessionChanged = WidgetStore.session(ctx) != newSession
        if (sessionChanged) WidgetStore.saveSession(ctx, newSession)
        val data = if (newSession == null) {
          WidgetData.SIGNED_OUT
        } else {
          val couple = coupleJson?.takeIf { it != "null" }?.let { runCatching { JSONObject(it) }.getOrNull() }
          val statuses = statusesJson?.let { runCatching { JSONArray(it) }.getOrNull() }
          WidgetData.fromServer(newSession.meId, couple, statuses).keepingNewerStatuses(WidgetStore.data(ctx))
        }
        WidgetStore.saveData(ctx, data) || sessionChanged
      }
      // Приложение зовёт это на каждое изменение кэша запросов: без изменений ничего не делаем.
      if (changed) {
        if (newSession == null) WidgetSync.cancel(ctx) else WidgetSync.schedule(ctx)
        WidgetRenderer.updateAll(ctx)
      }
    }

    /**
     * Токен FCM для PUT /me/push-token; null — Firebase в этой сборке не настроен, ошибка — токен
     * получить не удалось (нет сети или Google Play). Без блокировки: очередь AsyncFunction общая
     * для всех модулей Expo.
     */
    AsyncFunction("getPushToken") { promise: Promise ->
      if (!WidgetPushService.firebaseConfigured(context)) {
        promise.resolve(null)
      } else {
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
          if (task.isSuccessful) promise.resolve(task.result as Any?)
          else promise.reject("E_FCM_TOKEN", task.exception?.message ?: "Нет токена FCM", task.exception)
        }
      }
      Unit
    }
  }
}
