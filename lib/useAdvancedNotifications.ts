"use client";

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import { useAuth } from "./AuthContext";
import {
  getPermissionStatus,
  registerServiceWorker,
  subscribeToWebPush,
  isStandalonePWA,
  isIOS,
  isAndroid,
  isNotificationSupported,
  testLockScreenNotification,
  getNotificationPreferences,
  saveNotificationPreferences,
  NotificationPreferences,
} from "./advancedNotifications";

function subscribeClientState(callback: () => void) {
  window.addEventListener("welbuddy_notifications_status_changed", callback);
  window.addEventListener("focus", callback);
  return () => {
    window.removeEventListener("welbuddy_notifications_status_changed", callback);
    window.removeEventListener("focus", callback);
  };
}

export function useAdvancedNotifications() {
  const { user } = useAuth();
  const permission = useSyncExternalStore<NotificationPermission | "unsupported">(
    subscribeClientState,
    () => getPermissionStatus(),
    () => "default"
  );
  const isPWA = useSyncExternalStore(
    subscribeClientState,
    () => isStandalonePWA(),
    () => false
  );
  const isSupported = useSyncExternalStore(
    subscribeClientState,
    () => isNotificationSupported(),
    () => true
  );
  const iosDevice = useSyncExternalStore(subscribeClientState, () => isIOS(), () => false);
  const androidDevice = useSyncExternalStore(subscribeClientState, () => isAndroid(), () => false);

  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isModalOpen, setIsModalOpenState] = useState(false);
  const [preferences, setPreferences] = useState<NotificationPreferences>(() =>
    getNotificationPreferences()
  );

  const setIsModalOpen = useCallback((open: boolean) => {
    setIsModalOpenState(open);
    if (open && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("welbuddy_open_notifications_modal"));
    }
  }, []);

  useEffect(() => {
    // Auto-register service worker on startup
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      registerServiceWorker().then((reg) => {
        if (reg) {
          reg.pushManager.getSubscription().then((sub) => {
            setIsSubscribed(!!sub);
            // If already permitted and subscribed, keep server sync fresh
            if (sub && user) {
              subscribeToWebPush(user.uid);
            }
          });
        }
      });
    }

    const handleOpenModal = () => setIsModalOpenState(true);
    window.addEventListener("welbuddy_open_notifications_modal", handleOpenModal);

    const handlePrefsUpdated = (e: Event) => {
      const custom = e as CustomEvent<NotificationPreferences>;
      if (custom.detail) setPreferences(custom.detail);
    };
    window.addEventListener("welbuddy_notification_prefs_updated", handlePrefsUpdated);

    return () => {
      window.removeEventListener("welbuddy_open_notifications_modal", handleOpenModal);
      window.removeEventListener("welbuddy_notification_prefs_updated", handlePrefsUpdated);
    };
  }, [user]);

  const enableNotifications = useCallback(async () => {
    const res = await subscribeToWebPush(user?.uid);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("welbuddy_notifications_status_changed"));
    }
    if (res.success) {
      setIsSubscribed(true);
    }
    return res;
  }, [user]);

  const updatePreferences = useCallback((newPrefs: Partial<NotificationPreferences>) => {
    const updated = saveNotificationPreferences(newPrefs);
    setPreferences(updated);
  }, []);

  const triggerLockScreenTest = useCallback(
    async (delaySeconds: number = 5) => {
      return await testLockScreenNotification({
        delaySeconds,
        userId: user?.uid,
      });
    },
    [user]
  );

  return {
    permission,
    isSubscribed,
    isPWA,
    isSupported,
    isIOS: iosDevice,
    isAndroid: androidDevice,
    isModalOpen,
    setIsModalOpen,
    preferences,
    updatePreferences,
    enableNotifications,
    triggerLockScreenTest,
  };
}
