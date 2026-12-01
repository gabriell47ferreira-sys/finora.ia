package com.finora.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Serviço nativo Android que escuta notificações financeiras quando autorizado pelo usuário.
 * Filtra estritamente notificações com indícios financeiros e armazena em fila local limitada.
 */
public class FinoraNotificationListenerService extends NotificationListenerService {

    public static final String PREFS_NAME = "finora_notif_prefs";
    public static final String KEY_ENABLED = "monitor_enabled";
    public static final String KEY_QUEUE = "pending_notifications_queue";
    private static final int MAX_QUEUE_SIZE = 50;

    private static final Set<String> KNOWN_FINANCIAL_PACKAGES = new HashSet<>(Arrays.asList(
        "com.nu.production",
        "br.com.intermedium",
        "com.itau",
        "com.itau.pers",
        "com.bradesco",
        "com.santander.app",
        "br.com.bb.android",
        "br.gov.caixa.tem",
        "br.com.gabba.Caixa",
        "com.picpay",
        "com.mercadopago.wallet",
        "com.c6bank.app",
        "com.btg.pactual.digital.mobile",
        "br.com.neon",
        "br.com.bradesco.next",
        "br.com.uol.ps.myaccount",
        "com.portoseguro.app",
        "com.xpinc.platform"
    ));

    private static final String[] FINANCIAL_KEYWORDS = new String[] {
        "r$", "pix", "compra", "cartão", "cartao", "débito", "debito",
        "crédito", "credito", "transferência", "transferencia", "boleto",
        "pagamento", "salário", "salario", "depósito", "deposito",
        "saque", "estorno", "cashback", "tarifa", "fatura", "recebido", "enviado"
    };

    public interface OnNotificationCapturedListener {
        void onCaptured(JSONObject item);
    }

    private static volatile OnNotificationCapturedListener activeListener;

    public static void setActiveListener(OnNotificationCapturedListener listener) {
        activeListener = listener;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_ENABLED, false)) {
            return;
        }

        String packageName = sbn.getPackageName();
        if (packageName == null || packageName.equals(getPackageName())) {
            return;
        }

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) {
            return;
        }

        Bundle extras = notification.extras;
        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence bigTextCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

        String title = titleCs != null ? titleCs.toString().trim() : "";
        String body = bigTextCs != null && bigTextCs.length() > 0
            ? bigTextCs.toString().trim()
            : (textCs != null ? textCs.toString().trim() : "");

        if (title.isEmpty() && body.isEmpty()) {
            return;
        }

        if (!isLikelyFinancial(packageName, title, body)) {
            return;
        }

        try {
            JSONObject payload = new JSONObject();
            payload.put("id", sbn.getKey() + "_" + sbn.getPostTime());
            payload.put("packageName", packageName);
            payload.put("title", truncate(title, 120));
            payload.put("text", truncate(body, 280));
            payload.put("postTime", sbn.getPostTime());

            OnNotificationCapturedListener listener = activeListener;
            if (listener != null) {
                listener.onCaptured(payload);
            } else {
                enqueueNotification(prefs, payload);
            }
        } catch (Exception ignored) {
            // Ignora notificações malformadas sem interromper o serviço
        }
    }

    private boolean isLikelyFinancial(String packageName, String title, String body) {
        String combined = (title + " " + body).toLowerCase(Locale.ROOT);
        boolean hasKeyword = false;
        for (String kw : FINANCIAL_KEYWORDS) {
            if (combined.contains(kw)) {
                hasKeyword = true;
                break;
            }
        }
        if (KNOWN_FINANCIAL_PACKAGES.contains(packageName)) {
            return hasKeyword || combined.matches(".*\\d+[.,]\\d{2}.*");
        }
        // Para outros pacotes, exige combinação de moeda/valor + palavra-chave financeira
        boolean hasCurrencyOrValue = combined.contains("r$") && combined.matches(".*\\d+[.,]\\d{2}.*");
        return hasCurrencyOrValue && hasKeyword;
    }

    private synchronized void enqueueNotification(SharedPreferences prefs, JSONObject item) {
        try {
            String raw = prefs.getString(KEY_QUEUE, "[]");
            JSONArray array = new JSONArray(raw);
            array.put(item);

            // Mantém apenas as últimas MAX_QUEUE_SIZE notificações
            JSONArray trimmed = new JSONArray();
            int start = Math.max(0, array.length() - MAX_QUEUE_SIZE);
            for (int i = start; i < array.length(); i++) {
                trimmed.put(array.get(i));
            }
            prefs.edit().putString(KEY_QUEUE, trimmed.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    private String truncate(String value, int maxLen) {
        if (value == null) return "";
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
