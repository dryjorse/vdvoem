package app.vdvoem.widget

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/** Фоновое обновление виджета без запущенного приложения: WorkManager ходит на сервер сам. */
internal object WidgetSync {
  private const val PERIODIC = "app.vdvoem.widget.periodic"
  private const val ONCE = "app.vdvoem.widget.once"
  private const val RERENDER = "app.vdvoem.widget.rerender"

  private val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

  /** Раз в 15 минут (минимум WorkManager), пока есть виджет и пользователь вошёл. */
  fun schedule(context: Context) {
    if (WidgetStore.session(context) == null || !WidgetRenderer.hasWidgets(context)) return
    val request = PeriodicWorkRequestBuilder<WidgetRefreshWorker>(15, TimeUnit.MINUTES)
      .setConstraints(network)
      .build()
    WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
  }

  /** Обновить как можно скорее. force — по нажатию «обновить»: перезапускает уже стоящий запрос. */
  fun refreshNow(context: Context, force: Boolean) {
    if (WidgetStore.session(context) == null) {
      WidgetStore.setRefreshing(context, false)
      WidgetRenderer.updateAll(context)
      return
    }
    val request = OneTimeWorkRequestBuilder<WidgetRefreshWorker>().setConstraints(network).build()
    WorkManager.getInstance(context).enqueueUniqueWork(
      ONCE,
      if (force) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.KEEP,
      request
    )
  }

  /**
   * Перерисовать чуть позже без условий: если «обновить» нажали без сети, иконка не должна
   * остаться бледной до следующего удачного запроса.
   */
  fun rerenderLater(context: Context, delayMs: Long) {
    val request = OneTimeWorkRequestBuilder<WidgetRenderWorker>().setInitialDelay(delayMs, TimeUnit.MILLISECONDS).build()
    WorkManager.getInstance(context).enqueueUniqueWork(RERENDER, ExistingWorkPolicy.REPLACE, request)
  }

  fun cancel(context: Context) {
    val wm = WorkManager.getInstance(context)
    wm.cancelUniqueWork(PERIODIC)
    wm.cancelUniqueWork(ONCE)
  }
}

class WidgetRefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  private class Unauthorized : Exception()

  override suspend fun doWork(): Result {
    val context = applicationContext
    val session = WidgetStore.session(context)
    if (session == null || !WidgetRenderer.hasWidgets(context)) {
      WidgetStore.setRefreshing(context, false)
      WidgetRenderer.updateAll(context)
      return Result.success()
    }
    val startedAt = System.currentTimeMillis()
    return try {
      val (couple, statuses) = withContext(Dispatchers.IO) {
        val couple = get(session, "/couple")?.let { if (it == "null") null else JSONObject(it) }
        val statuses = if (couple?.optJSONObject("partner") != null) get(session, "/status")?.let(::JSONArray) else null
        couple to statuses
      }
      synchronized(WidgetStore.lock) {
        // Пока шёл запрос, пользователь мог выйти или войти под другим аккаунтом,
        // а приложение — передать данные свежее этого ответа.
        if (WidgetStore.session(context) == session && WidgetStore.dataSavedAt(context) < startedAt) {
          WidgetStore.saveData(context, WidgetData.fromServer(session.meId, couple, statuses))
        }
      }
      Result.success()
    } catch (e: CancellationException) {
      throw e
    } catch (_: Unauthorized) {
      // Токен истёк (живёт 30 дней): виджет просит войти, приложение при входе передаст новый.
      val signedOut = synchronized(WidgetStore.lock) {
        val same = WidgetStore.session(context) == session
        if (same) {
          WidgetStore.saveSession(context, null)
          WidgetStore.saveData(context, WidgetData.SIGNED_OUT)
        }
        same
      }
      // Перерисовать до cancel(): он может остановить этот же воркер, и finally ничего не сделает.
      WidgetStore.setRefreshing(context, false)
      WidgetRenderer.updateAll(context)
      if (signedOut) WidgetSync.cancel(context)
      Result.success()
    } catch (_: Exception) {
      // Нет сети или сервер просыпается (бесплатный Render засыпает): старые данные остаются.
      if (runAttemptCount < 2) Result.retry() else Result.failure()
    } finally {
      // Отменён новым нажатием «обновить» (REPLACE): иконка должна остаться бледной.
      if (!isStopped) {
        WidgetStore.setRefreshing(context, false)
        WidgetRenderer.updateAll(context)
      }
    }
  }

  /** Тело ответа или null для пустого ответа. */
  private fun get(session: WidgetStore.Session, path: String): String? {
    val connection = URL(session.apiUrl + path).openConnection() as HttpURLConnection
    try {
      connection.requestMethod = "GET"
      // Бесплатный сервер на Render просыпается до минуты.
      connection.connectTimeout = 30_000
      connection.readTimeout = 60_000
      connection.setRequestProperty("Authorization", "Bearer ${session.token}")
      connection.setRequestProperty("Accept", "application/json")
      val code = connection.responseCode
      if (code == 401) throw Unauthorized()
      if (code == 204) return null
      if (code !in 200..299) throw IOException("HTTP $code")
      val body = connection.inputStream.bufferedReader().use { it.readText() }
      return body.ifBlank { null }
    } finally {
      connection.disconnect()
    }
  }
}

/** Только перерисовка (без сети): снять «обновляю» и пересчитать дни. */
class WidgetRenderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  override suspend fun doWork(): Result {
    WidgetRenderer.updateAll(applicationContext)
    return Result.success()
  }
}
