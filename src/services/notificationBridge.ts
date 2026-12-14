import { registerPlugin } from '@capacitor/core';
import { db } from '../db/database';
import { DetectedTransaction, RawNotificationInput } from '../types/finance';
import { decryptText } from './cryptoService';
import { parseNotificationHybrid } from './notificationParser';

interface NotificationMonitorNativePlugin {
  isPermissionGranted(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
  setEnabled(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  isEnabled(): Promise<{ enabled: boolean }>;
  consumePendingNotifications(): Promise<{ notifications: RawNotificationInput[] }>;
  addListener(
    eventName: 'financialNotificationCaptured',
    listenerFunc: (item: RawNotificationInput) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const NotificationMonitorNative = registerPlugin<NotificationMonitorNativePlugin>(
  'NotificationMonitor'
);

export function isAndroidNativeMonitorSupported(): boolean {
  // Desativado em builds APK sideloaded para evitar bloqueio rígido do Google Play Protect (BIND_NOTIFICATION_LISTENER_SERVICE).
  return false;
}

export async function getMonitorStatus(): Promise<{
  supported: boolean;
  permissionGranted: boolean;
  enabled: boolean;
}> {
  if (!isAndroidNativeMonitorSupported()) {
    return {
      supported: false,
      permissionGranted: false,
      enabled: false,
    };
  }

  try {
    const [{ granted }, { enabled }] = await Promise.all([
      NotificationMonitorNative.isPermissionGranted(),
      NotificationMonitorNative.isEnabled(),
    ]);
    return {
      supported: true,
      permissionGranted: granted,
      enabled,
    };
  } catch {
    return {
      supported: true,
      permissionGranted: false,
      enabled: false,
    };
  }
}

export async function openAndroidNotificationSettings(): Promise<void> {
  if (!isAndroidNativeMonitorSupported()) return;
  await NotificationMonitorNative.openSettings();
}

export async function setAndroidMonitorEnabled(enabled: boolean): Promise<boolean> {
  if (!isAndroidNativeMonitorSupported()) return false;
  const res = await NotificationMonitorNative.setEnabled({ enabled });
  return res.enabled;
}

/**
 * Processa uma notificação bruta e salva em `db.detectedTransactions` (NUNCA em `db.transactions`)
 * evitando duplicidade pelo fingerprint.
 */
export async function ingestRawNotification(
  raw: RawNotificationInput
): Promise<DetectedTransaction | null> {
  const profile = await db.profile.get('user_profile');
  let apiKey = (import.meta.env.VITE_GEMINI_API_KEY as string) || '';
  if (profile?.apiKeyCustom) {
    const decrypted = await decryptText(profile.apiKeyCustom);
    if (decrypted) apiKey = decrypted;
  }

  const parsed = await parseNotificationHybrid(raw, {
    allowAiFallback: Boolean(profile?.aiExternalConsent),
    apiKey,
  });

  if (!parsed) return null;

  // Deduplicação por fingerprint
  const existing = await db.detectedTransactions
    .where('fingerprint')
    .equals(parsed.fingerprint)
    .first();

  if (existing) {
    return null;
  }

  await db.detectedTransactions.add(parsed);
  return parsed;
}

/**
 * Sincroniza notificações capturadas enquanto o app estava em background no Android.
 */
export async function syncPendingAndroidNotifications(): Promise<number> {
  if (!isAndroidNativeMonitorSupported()) return 0;

  try {
    const { notifications } = await NotificationMonitorNative.consumePendingNotifications();
    let count = 0;
    for (const raw of notifications || []) {
      const added = await ingestRawNotification(raw);
      if (added) count++;
    }
    return count;
  } catch {
    return 0;
  }
}

/**
 * Registra listener em tempo real no Android enquanto o app está aberto.
 */
export async function subscribeRealtimeAndroidNotifications(
  onNewDetected?: (item: DetectedTransaction) => void
): Promise<() => void> {
  if (!isAndroidNativeMonitorSupported()) {
    return () => {};
  }

  try {
    const handle = await NotificationMonitorNative.addListener(
      'financialNotificationCaptured',
      async (raw) => {
        const added = await ingestRawNotification(raw);
        if (added && onNewDetected) {
          onNewDetected(added);
        }
      }
    );
    return () => {
      handle.remove().catch(() => {});
    };
  } catch {
    return () => {};
  }
}
