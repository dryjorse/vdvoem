package app.vdvoem.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Typeface
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import androidx.core.content.res.ResourcesCompat
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max

/**
 * Текст виджета рисуется в картинку шрифтами приложения. Лаунчер раздувает RemoteViews
 * с ограниченным контекстом, и TextView там не загружает android:fontFamily="@font/...":
 * получился бы системный Roboto. Картинка в ImageView выглядит одинаково на всех лаунчерах.
 */
internal object WidgetText {
  enum class Font(val res: Int) {
    UNBOUNDED_BOLD(R.font.vdvoem_unbounded_bold),
    MANROPE_BOLD(R.font.vdvoem_manrope_bold),
    MANROPE_EXTRABOLD(R.font.vdvoem_manrope_extrabold)
  }

  private val cache = HashMap<Font, Typeface>()

  private fun typeface(context: Context, font: Font): Typeface = synchronized(cache) {
    cache[font] ?: runCatching { ResourcesCompat.getFont(context, font.res) }.getOrNull()
      ?.also { cache[font] = it }
      // Запасной не кэшируем: в следующий раз шрифт может загрузиться.
      ?: Typeface.DEFAULT_BOLD
  }

  private fun paint(context: Context, font: Font, sizeDp: Float, color: Int) = TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply {
    typeface = typeface(context, font)
    textSize = sizeDp * context.resources.displayMetrics.density
    this.color = color
  }

  /** Высота одной строки в dp: по ней виджет решает, сколько строк влезет. */
  fun lineHeightDp(context: Context, font: Font, sizeDp: Float): Float {
    val p = paint(context, font, sizeDp, 0)
    // +2dp: поле по 1dp сверху и снизу у каждой картинки с текстом (см. render).
    return (p.fontMetrics.descent - p.fontMetrics.ascent) / context.resources.displayMetrics.density + 2f
  }

  /**
   * Картинка с текстом не шире widthDp, не больше maxLines строк, с «…» в конце.
   * Ширина картинки — по самой длинной строке, чтобы ImageView не растягивал её.
   */
  fun render(context: Context, text: String, font: Font, sizeDp: Float, color: Int, widthDp: Float, maxLines: Int): Bitmap {
    val density = context.resources.displayMetrics.density
    val p = paint(context, font, sizeDp, color)
    // Запас 3dp: лаунчеры сообщают размер с погрешностью, а картинка шире места сжимается и мылится.
    val maxWidth = max(1, floor((widthDp - 3f) * density).toInt())
    val builder = StaticLayout.Builder.obtain(text, 0, text.length, p, maxWidth)
      .setAlignment(Layout.Alignment.ALIGN_NORMAL)
      .setIncludePad(false)
      .setMaxLines(max(1, maxLines))
      .setEllipsize(TextUtils.TruncateAt.END)
      .setEllipsizedWidth(maxWidth)
    // Эмодзи из запасного шрифта выше Manrope: без этого их срезает по краям картинки.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) builder.setUseLineSpacingFromFallbacks(true)
    val layout = builder.build()
    var lineWidth = 0f
    for (i in 0 until layout.lineCount) lineWidth = max(lineWidth, layout.getLineWidth(i))
    // 1dp поля по краям — под выступающие части букв и эмодзи.
    val pad = ceil(density).toInt()
    val width = ceil(lineWidth).toInt().coerceIn(1, maxWidth) + 2 * pad
    val height = max(1, layout.height) + 2 * pad
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.translate(pad.toFloat(), pad.toFloat())
    layout.draw(canvas)
    return bitmap
  }
}
