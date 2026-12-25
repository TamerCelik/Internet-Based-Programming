package expo.modules.kidcontkiosk

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray

class KidcontWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = render(context, manager, ids)

  companion object {
    fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
      val json = context.getSharedPreferences("kidcont", Context.MODE_PRIVATE).getString("contacts", "[]")
      val contacts = try { JSONArray(json) } catch (_: Exception) { JSONArray() }
      val slots = intArrayOf(R.id.slot0, R.id.slot1, R.id.slot2, R.id.slot3)
      for (widgetId in ids) {
        val views = RemoteViews(context.packageName, R.layout.kidcont_widget)
        slots.forEachIndexed { i, slot ->
          if (i >= contacts.length()) {
            views.setViewVisibility(slot, View.GONE)
          } else {
            val c = contacts.getJSONObject(i)
            val id = c.getInt("id")
            views.setViewVisibility(slot, View.VISIBLE)
            views.setTextViewText(slot, "${c.getString("avatar")}\n${c.getString("name")}")
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("kidcont://call/$id")).setPackage(context.packageName)
            views.setOnClickPendingIntent(
              slot,
              PendingIntent.getActivity(context, id, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            )
          }
        }
        manager.updateAppWidget(widgetId, views)
      }
    }
  }
}
