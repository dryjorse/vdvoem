package app.vdvoem.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle

/** Виджет «Вдвоём» на рабочем столе Android. */
class VdvoemWidgetProvider : AppWidgetProvider() {
  companion object {
    const val ACTION_REFRESH = "app.vdvoem.widget.ACTION_REFRESH"
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_REFRESH) {
      // Повторные нажатия, пока идёт обновление, ничего не добавляют.
      val since = WidgetStore.refreshingSince(context)
      if (since > 0 && System.currentTimeMillis() - since < 5_000) return
      WidgetStore.setRefreshing(context, true)
      WidgetRenderer.updateAll(context)
      WidgetSync.refreshNow(context, force = true)
      WidgetSync.rerenderLater(context, WidgetRenderer.REFRESH_STALE_MS + 1_000)
      return
    }
    super.onReceive(context, intent)
  }

  /**
   * Добавление виджета и системный будильник раз в 30 минут (updatePeriodMillis): перерисовка,
   * чтобы сменился счётчик дней. Сеть — в WorkManager (schedule ничего не меняет, если уже стоит).
   */
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    for (id in appWidgetIds) WidgetRenderer.update(context, appWidgetManager, id)
    WidgetSync.schedule(context)
  }

  override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
    WidgetRenderer.update(context, appWidgetManager, appWidgetId)
  }

  override fun onEnabled(context: Context) {
    WidgetSync.schedule(context)
  }

  /** Убран последний виджет: фоновые запросы больше не нужны. */
  override fun onDisabled(context: Context) {
    WidgetSync.cancel(context)
  }
}
