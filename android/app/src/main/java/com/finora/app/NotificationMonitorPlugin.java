package com.finora.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Settings;
import android.text.TextUtils;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "NotificationMonitor")
public class NotificationMonitorPlugin extends Plugin {

    @Override
    public void load() {
        super.load();
        FinoraNotificationListenerService.setActiveListener(item -> {
            try {
                JSObject jsItem = JSObject.fromJSONObject(item);
                notifyListeners("financialNotificationCaptured", jsItem);
            } catch (Exception ignored) {
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        FinoraNotificationListenerService.setActiveListener(null);
        super.handleOnDestroy();
    }

    @PluginMethod
    public void isPermissionGranted(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", isNotificationServiceEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        SharedPreferences prefs = getContext().getSharedPreferences(
            FinoraNotificationListenerService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        prefs.edit().putBoolean(FinoraNotificationListenerService.KEY_ENABLED, enabled).apply();

        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void isEnabled(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(
            FinoraNotificationListenerService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        boolean enabled = prefs.getBoolean(FinoraNotificationListenerService.KEY_ENABLED, false);
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingNotifications(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(
            FinoraNotificationListenerService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        String raw = prefs.getString(FinoraNotificationListenerService.KEY_QUEUE, "[]");
        prefs.edit().putString(FinoraNotificationListenerService.KEY_QUEUE, "[]").apply();

        JSArray items = new JSArray();
        try {
            JSONArray jsonArray = new JSONArray(raw);
            for (int i = 0; i < jsonArray.length(); i++) {
                JSONObject obj = jsonArray.getJSONObject(i);
                items.put(JSObject.fromJSONObject(obj));
            }
        } catch (Exception ignored) {
        }

        JSObject ret = new JSObject();
        ret.put("notifications", items);
        call.resolve(ret);
    }

    private boolean isNotificationServiceEnabled() {
        Context context = getContext();
        String pkgName = context.getPackageName();
        final String flat = Settings.Secure.getString(
            context.getContentResolver(),
            "enabled_notification_listeners"
        );
        if (!TextUtils.isEmpty(flat)) {
            final String[] names = flat.split(":");
            for (String name : names) {
                final ComponentName cn = ComponentName.unflattenFromString(name);
                if (cn != null && TextUtils.equals(pkgName, cn.getPackageName())) {
                    return true;
                }
            }
        }
        return false;
    }
}
