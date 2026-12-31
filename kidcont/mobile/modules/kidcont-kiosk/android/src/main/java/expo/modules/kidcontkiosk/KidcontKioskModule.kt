package expo.modules.kidcontkiosk

import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KidcontKioskModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("KidcontKiosk")

    // Cihaz sahibi (device owner) ise tam kilit; değilse Android "ekran sabitleme" onayı ister
    AsyncFunction("startKiosk") {
      val activity = appContext.currentActivity ?: return@AsyncFunction null
      try {
        val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        if (dpm.isDeviceOwnerApp(context.packageName)) {
          val admin = ComponentName(context, KidcontAdminReceiver::class.java)
          dpm.setLockTaskPackages(admin, arrayOf(context.packageName))
        }
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        if (am.lockTaskModeState == ActivityManager.LOCK_TASK_MODE_NONE) activity.startLockTask()
      } catch (_: Exception) {}
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopKiosk") {
      val activity = appContext.currentActivity ?: return@AsyncFunction null
      try {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        if (am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE) activity.stopLockTask()
      } catch (_: Exception) {}
    }.runOnQueue(Queues.MAIN)

    Function("updateWidget") { json: String ->
      context.getSharedPreferences("kidcont", Context.MODE_PRIVATE).edit().putString("contacts", json).apply()
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, KidcontWidget::class.java))
      if (ids.isNotEmpty()) KidcontWidget.render(context, manager, ids)
    }
  }
}
