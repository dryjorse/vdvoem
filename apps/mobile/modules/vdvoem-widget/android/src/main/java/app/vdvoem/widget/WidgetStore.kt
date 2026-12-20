package app.vdvoem.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Что показывает виджет. Всё, что зависит от текущего времени (дни, «в 10:42»), считается при отрисовке. */
internal data class WidgetData(
  val signedIn: Boolean,
  val paired: Boolean,
  val partnerId: String? = null,
  val partnerName: String = "",
  val partnerMood: String? = null,
  val partnerText: String? = null,
  val partnerUpdatedAt: String? = null,
  val myMood: String? = null,
  val myText: String? = null,
  val myUpdatedAt: String? = null,
  val startedOn: String? = null
) {
  /**
   * Приложение после возвращения из фона сначала отдаёт закэшированные данные, а воркер мог
   * уже забрать более свежий статус. Статус из этих данных берём, только если он не старее.
   * Время сравниваем строками: сервер всегда отдаёт ISO в UTC (toISOString).
   */
  fun keepingNewerStatuses(stored: WidgetData): WidgetData {
    if (!paired || !stored.paired || partnerId == null || partnerId != stored.partnerId) return this
    var result = this
    if ((stored.partnerUpdatedAt ?: "") > (partnerUpdatedAt ?: "")) {
      result = result.copy(partnerMood = stored.partnerMood, partnerText = stored.partnerText, partnerUpdatedAt = stored.partnerUpdatedAt)
    }
    if ((stored.myUpdatedAt ?: "") > (myUpdatedAt ?: "")) {
      result = result.copy(myMood = stored.myMood, myText = stored.myText, myUpdatedAt = stored.myUpdatedAt)
    }
    return result
  }

  fun toJson(): String = JSONObject()
    .put("signedIn", signedIn)
    .put("paired", paired)
    .put("partnerId", partnerId ?: JSONObject.NULL)
    .put("partnerName", partnerName)
    .put("partnerMood", partnerMood ?: JSONObject.NULL)
    .put("partnerText", partnerText ?: JSONObject.NULL)
    .put("partnerUpdatedAt", partnerUpdatedAt ?: JSONObject.NULL)
    .put("myMood", myMood ?: JSONObject.NULL)
    .put("myText", myText ?: JSONObject.NULL)
    .put("myUpdatedAt", myUpdatedAt ?: JSONObject.NULL)
    .put("startedOn", startedOn ?: JSONObject.NULL)
    .toString()

  companion object {
    /** Входа нет: приложение ещё не передало сессию или пользователь вышел. */
    val SIGNED_OUT = WidgetData(signedIn = false, paired = false)

    fun fromJson(raw: String): WidgetData {
      val o = JSONObject(raw)
      return WidgetData(
        signedIn = o.optBoolean("signedIn"),
        paired = o.optBoolean("paired"),
        partnerId = o.stringOrNull("partnerId"),
        partnerName = o.optString("partnerName"),
        partnerMood = o.stringOrNull("partnerMood"),
        partnerText = o.stringOrNull("partnerText"),
        partnerUpdatedAt = o.stringOrNull("partnerUpdatedAt"),
        myMood = o.stringOrNull("myMood"),
        myText = o.stringOrNull("myText"),
        myUpdatedAt = o.stringOrNull("myUpdatedAt"),
        startedOn = o.stringOrNull("startedOn")
      )
    }

    /**
     * Собирает данные из ответов сервера: GET /couple (CoupleDto или пусто) и GET /status (StatusDto[]).
     * Тот же формат приходит из приложения, так что разбор один.
     */
    fun fromServer(meId: String, couple: JSONObject?, statuses: JSONArray?): WidgetData {
      val partner = couple?.optJSONObject("partner") ?: return WidgetData(signedIn = true, paired = false)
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
        partnerId = partnerId,
        partnerName = partner.optString("name"),
        partnerMood = partnerStatus?.stringOrNull("mood"),
        partnerText = partnerStatus?.stringOrNull("text"),
        partnerUpdatedAt = partnerStatus?.stringOrNull("updatedAt"),
        myMood = myStatus?.stringOrNull("mood"),
        myText = myStatus?.stringOrNull("text"),
        myUpdatedAt = myStatus?.stringOrNull("updatedAt"),
        startedOn = couple.stringOrNull("startedOn")
      )
    }
  }
}

internal fun JSONObject.stringOrNull(key: String): String? =
  if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

/** Состояние виджета: данные — в SharedPreferences, токен — в noBackupFilesDir. */
internal object WidgetStore {
  private const val PREFS = "app.vdvoem.widget"
  private const val SESSION_FILE = "vdvoem-widget-session.json"
  private const val KEY_DATA = "data"
  private const val KEY_SAVED_AT = "dataSavedAt"
  private const val KEY_REFRESHING = "refreshingSince"

  /** Общий замок для «проверить сессию + записать данные» из приложения и воркера. */
  val lock = Any()

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  data class Session(val token: String, val apiUrl: String, val meId: String)

  /** Токен не попадает в резервную копию Android (Auto Backup) — там же, где SecureStore его не хранит. */
  private fun sessionFile(context: Context) = File(context.applicationContext.noBackupFilesDir, SESSION_FILE)

  fun session(context: Context): Session? = synchronized(lock) {
    runCatching {
      val file = sessionFile(context)
      if (!file.exists()) return@runCatching null
      val o = JSONObject(file.readText())
      Session(o.getString("token"), o.getString("apiUrl"), o.getString("meId"))
    }.getOrNull()
  }

  fun saveSession(context: Context, session: Session?) = synchronized(lock) {
    // Ранние тестовые сборки клали токен в prefs (они попадают в резервную копию): убираем.
    prefs(context).edit().remove("token").remove("apiUrl").remove("meId").apply()
    val file = sessionFile(context)
    if (session == null) {
      file.delete()
    } else {
      val json = JSONObject()
        .put("token", session.token)
        .put("apiUrl", session.apiUrl.trimEnd('/'))
        .put("meId", session.meId)
        .toString()
      // Через временный файл, чтобы воркер не прочитал наполовину записанный.
      val tmp = File(file.parentFile, "$SESSION_FILE.tmp")
      tmp.writeText(json)
      if (!tmp.renameTo(file)) {
        file.writeText(json)
        tmp.delete()
      }
    }
    Unit
  }

  fun data(context: Context): WidgetData {
    val raw = prefs(context).getString(KEY_DATA, null) ?: return WidgetData.SIGNED_OUT
    return runCatching { WidgetData.fromJson(raw) }.getOrDefault(WidgetData.SIGNED_OUT)
  }

  /** false, если записывать нечего: данные те же. */
  fun saveData(context: Context, data: WidgetData): Boolean {
    val json = data.toJson()
    val p = prefs(context)
    if (p.getString(KEY_DATA, null) == json) return false
    p.edit()
      .putString(KEY_DATA, json)
      .putLong(KEY_SAVED_AT, System.currentTimeMillis())
      .commit()
    return true
  }

  /** Когда данные менялись в последний раз: ответ воркера, начатый раньше, не нужен. */
  fun dataSavedAt(context: Context): Long = prefs(context).getLong(KEY_SAVED_AT, 0L)

  /** Время нажатия «обновить» (0 — не обновляется). */
  fun refreshingSince(context: Context): Long = prefs(context).getLong(KEY_REFRESHING, 0L)

  fun setRefreshing(context: Context, refreshing: Boolean) {
    prefs(context).edit().putLong(KEY_REFRESHING, if (refreshing) System.currentTimeMillis() else 0L).commit()
  }
}
