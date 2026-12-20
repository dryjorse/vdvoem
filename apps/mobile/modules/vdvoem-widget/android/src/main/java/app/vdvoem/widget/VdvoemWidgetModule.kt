package app.vdvoem.widget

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
    Function("setState") { token: String?, apiUrl: String?, meId: String?, coupleJson: String?, statusesJson: String? ->
      val ctx = context
      if (token == null || apiUrl == null || meId == null) {
        WidgetStore.saveSession(ctx, null)
        WidgetStore.saveData(ctx, WidgetData.SIGNED_OUT)
        WidgetSync.cancel(ctx)
      } else {
        WidgetStore.saveSession(ctx, WidgetStore.Session(token, apiUrl, meId))
        val couple = coupleJson?.takeIf { it != "null" }?.let { runCatching { JSONObject(it) }.getOrNull() }
        val statuses = statusesJson?.let { runCatching { JSONArray(it) }.getOrNull() }
        WidgetStore.saveData(ctx, WidgetData.fromServer(meId, couple, statuses))
        WidgetSync.schedule(ctx)
      }
      WidgetRenderer.updateAll(ctx)
    }

    /** Есть ли виджет на рабочем столе. */
    Function("hasWidgets") {
      WidgetRenderer.hasWidgets(context)
    }
  }
}
