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
import android.util.Log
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

/**
 * Рисует виджет из сохранённых данных. Вызывается из приложения, воркера и самого провайдера.
 * Варианты: компактный (высота до 150dp) и просторный; уже 220dp — только карточка партнёра.
 */
internal object WidgetRenderer {
  /** Ширина (dp), меньше которой правая колонка не помещается: остаётся только карточка партнёра. */
  private const val WIDE_MIN_WIDTH = 250f
  /** Уже этого (dp) текст «Мой статус» не помещается рядом с персонажем: персонаж скрывается. */
  private const val MY_TEXT_MIN_WIDTH = 72f
  /** Высота (dp), с которой берётся просторный вариант. */
  private const val TALL_MIN_HEIGHT = 150f
  /** Через сколько считать, что «обновление» зависло (нет сети), и вернуть обычную иконку. */
  const val REFRESH_STALE_MS = 2 * 60 * 1000L

  private val RU: Locale = Locale.forLanguageTag("ru")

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
    try {
      manager.updateAppWidget(widgetId, build(context, manager.getAppWidgetOptions(widgetId)))
    } catch (e: Exception) {
      Log.w("VdvoemWidget", "Не удалось обновить виджет $widgetId", e)
    }
  }

  /** Отступы (dp) — те же, что в layout/vdvoem_widget_*.xml. */
  private class Dims(
    val layout: Int,
    val rootPad: Float,
    val gap: Float,
    val cardPad: Float,
    val sidePadH: Float,
    val myImage: Float,
    val status: Float,
    val meta: Float,
    val days: Float,
    val daysLabel: Float,
    val myLabel: Float,
    val myStatus: Float
  )

  private val LARGE = Dims(R.layout.vdvoem_widget_large, 14f, 12f, 12f, 12f, 36f, 16f, 12f, 24f, 12f, 11f, 13f)
  private val COMPACT = Dims(R.layout.vdvoem_widget_medium, 10f, 10f, 10f, 10f, 28f, 14f, 11f, 17f, 11f, 10f, 12f)

  private const val INK = 0xFF3A1D3F.toInt()
  private const val MUTED = 0xFF7A4E5C.toInt()

  /**
   * Тексты-картинки рисуются ровно под ширину карточек, поэтому вариант строится под реальный размер.
   * Android 12+: лаунчер сообщает размеры для каждой ориентации (OPTION_APPWIDGET_SIZES),
   * для каждого рисуется свой вариант. Раньше: портрет — ширина MIN_WIDTH, высота MAX_HEIGHT;
   * высоту берём меньшую (MIN_HEIGHT), чтобы в альбомной ориентации ничего не обрезалось.
   * При растягивании система вызывает onAppWidgetOptionsChanged, и виджет перерисовывается.
   */
  private fun build(context: Context, options: Bundle?): RemoteViews {
    val data = WidgetStore.data(context)
    val refreshing = WidgetStore.refreshingSince(context).let { it > 0 && System.currentTimeMillis() - it < REFRESH_STALE_MS }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      @Suppress("DEPRECATION")
      val sizes = options?.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
        ?.filter { it.width > 0 && it.height > 0 }?.distinct()?.take(4)
      if (!sizes.isNullOrEmpty()) {
        if (sizes.size == 1) return fill(context, sizes[0].width, sizes[0].height, data, refreshing)
        return RemoteViews(sizes.associateWith { fill(context, it.width, it.height, data, refreshing) })
      }
    }
    val width = (options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) ?: 0).takeIf { it > 0 }?.toFloat() ?: 250f
    val height = (options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) ?: 0).takeIf { it > 0 }?.toFloat() ?: 150f
    return fill(context, width, height, data, refreshing)
  }

  private fun fill(context: Context, width: Float, height: Float, data: WidgetData, refreshing: Boolean): RemoteViews {
    val d = if (height >= TALL_MIN_HEIGHT) LARGE else COMPACT
    val wide = width >= WIDE_MIN_WIDTH && data.signedIn && data.paired
    val views = RemoteViews(context.packageName, d.layout)
    val cardWidth = if (wide) (width - 2 * d.rootPad - d.gap) / 2 else width - 2 * d.rootPad

    // Карточка партнёра
    val status: String
    val meta: String
    val mood = data.partnerMood
    when {
      !data.signedIn -> { status = "Откройте приложение"; meta = "Вдвоём" }
      !data.paired -> { status = "Пригласите партнёра в приложении"; meta = "Вдвоём" }
      else -> {
        status = statusText(mood, data.partnerText) ?: "Ещё не выбрал(а) статус"
        val time = data.partnerUpdatedAt?.let { timeLabel(it) }
        meta = if (time != null) "${data.partnerName} · $time" else data.partnerName
      }
    }
    val showMood = data.signedIn && data.paired && mood != null
    views.setViewVisibility(R.id.vw_partner_image, if (showMood) View.VISIBLE else View.INVISIBLE)
    views.setViewVisibility(R.id.vw_partner_dot, if (showMood) View.VISIBLE else View.GONE)
    if (showMood && mood != null) {
      views.setImageViewResource(R.id.vw_partner_image, MOOD_IMAGE[mood] ?: R.drawable.vdvoem_mood_custom)
      views.setInt(R.id.vw_partner_dot, "setColorFilter", Color.parseColor(MOOD_COLOR[mood] ?: "#FF7A59"))
    }
    val textWidth = cardWidth - 2 * d.cardPad
    // Две строки статуса, только если над ними остаётся место для персонажа (от 30dp).
    val cardInner = height - 2 * d.rootPad - 2 * d.cardPad
    val statusLine = WidgetText.lineHeightDp(context, WidgetText.Font.MANROPE_EXTRABOLD, d.status)
    val metaLine = WidgetText.lineHeightDp(context, WidgetText.Font.MANROPE_BOLD, d.meta)
    val statusLines = if (cardInner - metaLine - 2 * statusLine - 6 >= 30) 2 else 1
    text(context, views, R.id.vw_partner_status, status, WidgetText.Font.MANROPE_EXTRABOLD, d.status, INK, textWidth, statusLines)
    text(context, views, R.id.vw_partner_meta, meta, WidgetText.Font.MANROPE_BOLD, d.meta, MUTED, textWidth, 1)

    // Правая колонка
    views.setViewVisibility(R.id.vw_side, if (wide) View.VISIBLE else View.GONE)
    if (wide) {
      val sideWidth = cardWidth - 2 * d.sidePadH
      val days = data.startedOn?.let { daysTogether(it) }
      text(context, views, R.id.vw_days, days?.let { NumberFormat.getIntegerInstance(RU).format(it) } ?: "—",
        WidgetText.Font.UNBOUNDED_BOLD, d.days, INK, sideWidth, 1)
      text(context, views, R.id.vw_days_label, days?.let { "${daysWord(it)} вместе" } ?: "дата не указана",
        WidgetText.Font.MANROPE_BOLD, d.daysLabel, MUTED, sideWidth, 1)

      val myMood = data.myMood
      // Ширина текста в карточке «мой статус»: у неё paddingStart на 2dp меньше (sidePadH - 2).
      val myTextFull = sideWidth + 2
      val showMyImage = myMood != null && myTextFull - d.myImage - 6 >= MY_TEXT_MIN_WIDTH
      views.setViewVisibility(R.id.vw_my_image, if (showMyImage) View.VISIBLE else View.GONE)
      if (showMyImage && myMood != null) views.setImageViewResource(R.id.vw_my_image, MOOD_IMAGE[myMood] ?: R.drawable.vdvoem_mood_custom)
      val myWidth = myTextFull - (if (showMyImage) d.myImage + 6 else 0f)
      val sideCard = (height - 2 * d.rootPad - d.gap) / 2
      val myLabelLine = WidgetText.lineHeightDp(context, WidgetText.Font.MANROPE_BOLD, d.myLabel)
      val myLine = WidgetText.lineHeightDp(context, WidgetText.Font.MANROPE_EXTRABOLD, d.myStatus)
      val myLines = if (sideCard - myLabelLine - 2 * myLine - 1 >= 8) 2 else 1
      text(context, views, R.id.vw_my_label, "Мой статус", WidgetText.Font.MANROPE_BOLD, d.myLabel, MUTED, myWidth, 1)
      text(context, views, R.id.vw_my_status, statusText(myMood, data.myText) ?: "Не выбран",
        WidgetText.Font.MANROPE_EXTRABOLD, d.myStatus, INK, myWidth, myLines)
    }

    views.setInt(R.id.vw_refresh, "setImageAlpha", if (refreshing) 90 else 255)
    views.setOnClickPendingIntent(R.id.vw_refresh, refreshIntent(context))
    views.setOnClickPendingIntent(android.R.id.background, openAppIntent(context, if (data.paired) "vdvoem://status" else "vdvoem://home"))
    return views
  }

  private fun text(
    context: Context, views: RemoteViews, id: Int, value: String, font: WidgetText.Font,
    sizeDp: Float, color: Int, widthDp: Float, maxLines: Int
  ) {
    views.setImageViewBitmap(id, WidgetText.render(context, value, font, sizeDp, color, widthDp, maxLines))
    views.setContentDescription(id, value)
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
