package app.vdvoem.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Что показывает виджет. Всё, что зависит от текущего времени (дни, «в 10:42»), считается при отрисовке. */
internal data class WidgetData(
  val signedIn: Boolean,
  val paired: Boolean,
  val partnerName: String,
  val partnerMood: String?,
  val partnerText: String?,
  val partnerUpdatedAt: String?,
  val myMood: String?,
  val myText: String?,
  val startedOn: String?
) {
  companion object {
    val SIGNED_OUT = WidgetData(false, false, "", null, null, null, null, null, null)

    /**
     * Собирает данные из ответов сервера: GET /couple (CoupleDto или пусто) и GET /status (StatusDto[]).
     * Тот же формат приходит из приложения, так что разбор один.
     */
    fun fromServer(meId: String, couple: JSONObject?, statuses: JSONArray?): WidgetData {
      val partner = couple?.optJSONObject("partner")
        ?: return WidgetData(true, false, "", null, null, null, null, null, null)
      val partnerId = partner.optString("id")
      var partnerStatus: JSONObject? = null
      var myStatus: JSONObject? = null
      if (statuses != null) {
        for (i in 0 until statuses.length()) {
          val s = statuses.optJSONObject(i) ?: continue
          when (s.optString("userId")) {
            partnerId -> partnerStatus = s
            meId -> myStatus = s
          }
        }
      }
      return WidgetData(
        signedIn = true,
        paired = true,
        partnerName = partner.optString("name"),
        partnerMood = partnerStatus?.stringOrNull("mood"),
        partnerText = partnerStatus?.stringOrNull("text"),
        partnerUpdatedAt = partnerStatus?.stringOrNull("updatedAt"),
        myMood = myStatus?.stringOrNull("mood"),
        myText = myStatus?.stringOrNull("text"),
        startedOn = couple.stringOrNull("startedOn")
      )
    }
  }
}

internal fun JSONObject.stringOrNull(key: String): String? =
  if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

/** Состояние виджета в SharedPreferences приложения (доступно и без запущенного JS). */
internal object WidgetStore {
  private const val PREFS = "app.vdvoem.widget"
  private const val KEY_TOKEN = "token"
  private const val KEY_API = "apiUrl"
  private const val KEY_ME = "meId"
  private const val KEY_DATA = "data"
  private const val KEY_REFRESHING = "refreshingSince"
  private const val KEY_SAVED_AT = "dataSavedAt"

  /** Общий замок для «проверить сессию + записать данные» из приложения и воркера. */
  val lock = Any()

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  data class Session(val token: String, val apiUrl: String, val meId: String)

  fun session(context: Context): Session? {
    val p = prefs(context)
    val token = p.getString(KEY_TOKEN, null) ?: return null
    val api = p.getString(KEY_API, null) ?: return null
    val me = p.getString(KEY_ME, null) ?: return null
    return Session(token, api, me)
  }

  fun saveSession(context: Context, session: Session?) {
    prefs(context).edit().apply {
      if (session == null) {
        remove(KEY_TOKEN); remove(KEY_API); remove(KEY_ME)
      } else {
        putString(KEY_TOKEN, session.token)
        putString(KEY_API, session.apiUrl.trimEnd('/'))
        putString(KEY_ME, session.meId)
      }
    }.commit()
  }

  fun data(context: Context): WidgetData {
    val raw = prefs(context).getString(KEY_DATA, null) ?: return WidgetData.SIGNED_OUT
    return runCatching {
      val o = JSONObject(raw)
      WidgetData(
        signedIn = o.optBoolean("signedIn"),
        paired = o.optBoolean("paired"),
        partnerName = o.optString("partnerName"),
        partnerMood = o.stringOrNull("partnerMood"),
        partnerText = o.stringOrNull("partnerText"),
        partnerUpdatedAt = o.stringOrNull("partnerUpdatedAt"),
        myMood = o.stringOrNull("myMood"),
        myText = o.stringOrNull("myText"),
        startedOn = o.stringOrNull("startedOn")
      )
    }.getOrDefault(WidgetData.SIGNED_OUT)
  }

  fun saveData(context: Context, data: WidgetData) {
    val o = JSONObject()
      .put("signedIn", data.signedIn)
      .put("paired", data.paired)
      .put("partnerName", data.partnerName)
      .put("partnerMood", data.partnerMood ?: JSONObject.NULL)
      .put("partnerText", data.partnerText ?: JSONObject.NULL)
      .put("partnerUpdatedAt", data.partnerUpdatedAt ?: JSONObject.NULL)
      .put("myMood", data.myMood ?: JSONObject.NULL)
      .put("myText", data.myText ?: JSONObject.NULL)
      .put("startedOn", data.startedOn ?: JSONObject.NULL)
    prefs(context).edit()
      .putString(KEY_DATA, o.toString())
      .putLong(KEY_SAVED_AT, System.currentTimeMillis())
      .commit()
  }

  /** Когда данные записаны в последний раз: ответ воркера старее этого момента не нужен. */
  fun dataSavedAt(context: Context): Long = prefs(context).getLong(KEY_SAVED_AT, 0L)

  /** Время нажатия «обновить» (0 — не обновляется). */
  fun refreshingSince(context: Context): Long = prefs(context).getLong(KEY_REFRESHING, 0L)

  fun setRefreshing(context: Context, refreshing: Boolean) {
    prefs(context).edit().putLong(KEY_REFRESHING, if (refreshing) System.currentTimeMillis() else 0L).commit()
  }
}
