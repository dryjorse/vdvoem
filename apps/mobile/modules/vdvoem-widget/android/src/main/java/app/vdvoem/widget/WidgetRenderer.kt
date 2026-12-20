package app.vdvoem.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.roundToLong

/** Рисует виджет из сохранённых данных. Вызывается из приложения, воркера и самого провайдера. */
internal object WidgetRenderer {
  /** Ширина (dp), меньше которой правая колонка не помещается: остаётся только карточка партнёра. */
  private const val WIDE_MIN_WIDTH = 220f
  /** Высота (dp), с которой берётся просторный вариант. */
  private const val TALL_MIN_HEIGHT = 150f
  /** Через сколько считать, что «обновление» зависло (нет сети), и вернуть обычную иконку. */
  private const val REFRESH_STALE_MS = 2 * 60 * 1000L

  // Подписи и цвета настроений — копия MOOD_META из packages/shared/src/moods.ts.
  private val MOOD_LABEL = mapOf(
    "miss" to "Скучаю",
    "love" to "Люблю",
    "home" to "Еду домой",
    "work" to "На работе",
    "think" to "Думаю о тебе",
    "sleep" to "Сплю",
    "hungry" to "Голодный",
    "busy" to "Занят",
    "custom" to "Свой статус"
  )
  private val MOOD_COLOR = mapOf(
    "miss" to "#FF6F91",
    "love" to "#D63A62",
    "home" to "#FF7A59",
    "work" to "#FFB547",
    "think" to "#C9A7FF",
    "sleep" to "#7B6CD9",
    "hungry" to "#E0892B",
    "busy" to "#3BB273",
    "custom" to "#FF7A59"
  )
  private val MOOD_IMAGE = mapOf(
    "miss" to R.drawable.vdvoem_mood_miss,
    "love" to R.drawable.vdvoem_mood_love,
    "home" to R.drawable.vdvoem_mood_home,
    "work" to R.drawable.vdvoem_mood_work,
    "think" to R.drawable.vdvoem_mood_think,
    "sleep" to R.drawable.vdvoem_mood_sleep,
    "hungry" to R.drawable.vdvoem_mood_hungry,
    "busy" to R.drawable.vdvoem_mood_busy,
    "custom" to R.drawable.vdvoem_mood_custom
  )

  fun componentName(context: Context) = ComponentName(context, VdvoemWidgetProvider::class.java)

  fun widgetIds(context: Context): IntArray =
    AppWidgetManager.getInstance(context).getAppWidgetIds(componentName(context))

  fun hasWidgets(context: Context) = widgetIds(context).isNotEmpty()

  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    for (id in widgetIds(context)) update(context, manager, id)
  }

  fun update(context: Context, manager: AppWidgetManager, widgetId: Int) {
    runCatching { manager.updateAppWidget(widgetId, build(context, manager.getAppWidgetOptions(widgetId))) }
  }

  private fun build(context: Context, options: Bundle?): RemoteViews {
    val data = WidgetStore.data(context)
    val refreshing = WidgetStore.refreshingSince(context).let { it > 0 && System.currentTimeMillis() - it < REFRESH_STALE_MS }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      // Android 12+: система сама выбирает вариант под текущий размер, в том числе при растягивании.
      return RemoteViews(
        mapOf(
          SizeF(110f, 100f) to fill(context, R.layout.vdvoem_widget_medium, false, data, refreshing),
          SizeF(WIDE_MIN_WIDTH, 100f) to fill(context, R.layout.vdvoem_widget_medium, true, data, refreshing),
          SizeF(110f, TALL_MIN_HEIGHT) to fill(context, R.layout.vdvoem_widget_large, false, data, refreshing),
          SizeF(WIDE_MIN_WIDTH, TALL_MIN_HEIGHT) to fill(context, R.layout.vdvoem_widget_large, true, data, refreshing)
        )
      )
    }
    // До Android 12 размер узнаём из options: в портрете ширина = MIN_WIDTH, высота = MAX_HEIGHT.
    val width = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) ?: 0
    val height = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) ?: 0
    val wide = width == 0 || width >= WIDE_MIN_WIDTH
    val layout = if (height >= TALL_MIN_HEIGHT) R.layout.vdvoem_widget_large else R.layout.vdvoem_widget_medium
    return fill(context, layout, wide, data, refreshing)
  }

  private fun fill(context: Context, layout: Int, wide: Boolean, data: WidgetData, refreshing: Boolean): RemoteViews {
    val views = RemoteViews(context.packageName, layout)

    when {
      !data.signedIn -> {
        views.setViewVisibility(R.id.vw_partner_image, View.INVISIBLE)
        views.setViewVisibility(R.id.vw_partner_dot, View.GONE)
        views.setTextViewText(R.id.vw_partner_status, "Войдите в приложение")
        views.setTextViewText(R.id.vw_partner_meta, "Вдвоём")
      }
      !data.paired -> {
        views.setViewVisibility(R.id.vw_partner_image, View.INVISIBLE)
        views.setViewVisibility(R.id.vw_partner_dot, View.GONE)
        views.setTextViewText(R.id.vw_partner_status, "Пригласите партнёра в приложении")
        views.setTextViewText(R.id.vw_partner_meta, "Вдвоём")
      }
      else -> {
        val mood = data.partnerMood
        if (mood != null) {
          views.setViewVisibility(R.id.vw_partner_image, View.VISIBLE)
          views.setImageViewResource(R.id.vw_partner_image, MOOD_IMAGE[mood] ?: R.drawable.vdvoem_mood_custom)
          views.setViewVisibility(R.id.vw_partner_dot, View.VISIBLE)
          views.setInt(R.id.vw_partner_dot, "setColorFilter", Color.parseColor(MOOD_COLOR[mood] ?: "#FF7A59"))
        } else {
          views.setViewVisibility(R.id.vw_partner_image, View.INVISIBLE)
          views.setViewVisibility(R.id.vw_partner_dot, View.GONE)
        }
        views.setTextViewText(R.id.vw_partner_status, statusText(mood, data.partnerText) ?: "Ещё не выбрал(а) статус")
        val time = data.partnerUpdatedAt?.let(::timeLabel)
        views.setTextViewText(R.id.vw_partner_meta, if (time != null) "${data.partnerName} · $time" else data.partnerName)
      }
    }

    val showSide = wide && data.signedIn && data.paired
    views.setViewVisibility(R.id.vw_side, if (showSide) View.VISIBLE else View.GONE)
    if (showSide) {
      val days = data.startedOn?.let(::daysTogether)
      views.setTextViewText(R.id.vw_days, days?.let { NumberFormat.getIntegerInstance(Locale("ru")).format(it) } ?: "—")
      views.setTextViewText(R.id.vw_days_label, days?.let(::daysWord)?.let { "$it вместе" } ?: "дата не указана")
      val myMood = data.myMood
      if (myMood != null) {
        views.setViewVisibility(R.id.vw_my_image, View.VISIBLE)
        views.setImageViewResource(R.id.vw_my_image, MOOD_IMAGE[myMood] ?: R.drawable.vdvoem_mood_custom)
      } else {
        views.setViewVisibility(R.id.vw_my_image, View.GONE)
      }
      views.setTextViewText(R.id.vw_my_status, statusText(myMood, data.myText) ?: "Не выбран")
    }

    views.setInt(R.id.vw_refresh, "setImageAlpha", if (refreshing) 90 else 255)
    views.setOnClickPendingIntent(R.id.vw_refresh, refreshIntent(context))
    views.setOnClickPendingIntent(android.R.id.background, openAppIntent(context, if (data.paired) "vdvoem://status" else "vdvoem://home"))
    return views
  }

  private fun statusText(mood: String?, text: String?): String? =
    text?.takeIf { it.isNotBlank() } ?: mood?.let { MOOD_LABEL[it] ?: MOOD_LABEL["custom"] }

  /** Как daysTogether из packages/shared/src/days.ts: дата начала против сегодняшней локальной даты. */
  internal fun daysTogether(startedOn: String, now: Date = Date()): Long? {
    val parts = startedOn.split("-").mapNotNull { it.toIntOrNull() }
    if (parts.size != 3) return null
    val utc = TimeZone.getTimeZone("UTC")
    val start = Calendar.getInstance(utc).apply { clear(); set(parts[0], parts[1] - 1, parts[2]) }.timeInMillis
    val local = Calendar.getInstance().apply { time = now }
    val today = Calendar.getInstance(utc).apply {
      clear()
      set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH))
    }.timeInMillis
    return max(0L, ((today - start) / 86_400_000.0).roundToLong())
  }

  /** «день», «дня», «дней». */
  internal fun daysWord(n: Long): String {
    val m10 = n % 10
    val m100 = n % 100
    return when {
      m10 == 1L && m100 != 11L -> "день"
      m10 in 2L..4L && m100 !in 12L..14L -> "дня"
      else -> "дней"
    }
  }

  /** «в 14:05» сегодня, иначе «19.12 в 14:05». */
  internal fun timeLabel(iso: String, now: Date = Date()): String? {
    val date = parseIso(iso) ?: return null
    val d = Calendar.getInstance().apply { time = date }
    val n = Calendar.getInstance().apply { time = now }
    val sameDay = d.get(Calendar.YEAR) == n.get(Calendar.YEAR) && d.get(Calendar.DAY_OF_YEAR) == n.get(Calendar.DAY_OF_YEAR)
    val time = SimpleDateFormat("HH:mm", Locale.US).format(date)
    return if (sameDay) "в $time" else "${SimpleDateFormat("d.MM", Locale.US).format(date)} в $time"
  }

  private fun parseIso(iso: String): Date? {
    for (pattern in arrayOf("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", "yyyy-MM-dd'T'HH:mm:ssXXX")) {
      val parsed = runCatching {
        SimpleDateFormat(pattern, Locale.US).apply { isLenient = false }.parse(iso)
      }.getOrNull()
      if (parsed != null) return parsed
    }
    return null
  }

  private fun openAppIntent(context: Context, url: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun refreshIntent(context: Context): PendingIntent {
    val intent = Intent(context, VdvoemWidgetProvider::class.java).setAction(VdvoemWidgetProvider.ACTION_REFRESH)
    return PendingIntent.getBroadcast(
      context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }
}
