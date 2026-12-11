"use client";

import { useCallback, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const subscribeNoop = () => () => {};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedInSession = false;
let listenersAttached = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

function ensureWindowListeners() {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;

  window.addEventListener("beforeinstallprompt", (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedInSession = true;
    notifySubscribers();
  });
}

function subscribeInstallState(callback: () => void) {
  ensureWindowListeners();
  subscribers.add(callback);

  const mq =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(display-mode: standalone)")
      : null;
  const onDisplayChange = () => callback();
  mq?.addEventListener?.("change", onDisplayChange);

  return () => {
    subscribers.delete(callback);
    mq?.removeEventListener?.("change", onDisplayChange);
  };
}

function getCanInstallSnapshot() {
  return deferredPrompt !== null;
}

function getIsInstalledSnapshot() {
  if (typeof window === "undefined") return false;
  if (installedInSession) return true;
  const desktopBridge = (window as unknown as { welgptDesktop?: { isWindowsDesktop?: boolean } })
    .welgptDesktop;
  if (desktopBridge?.isWindowsDesktop) return true;
  if (typeof window.matchMedia === "function") {
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    if (window.matchMedia("(display-mode: window-controls-overlay)").matches) return true;
  }
  return false;
}

function getIsWindowsSnapshot() {
  if (typeof navigator === "undefined") return false;
  return /Windows|Win32|Win64/i.test(navigator.userAgent);
}

export function useDesktopInstall() {
  const canOneClickInstall = useSyncExternalStore(
    subscribeInstallState,
    getCanInstallSnapshot,
    () => false
  );
  const isInstalled = useSyncExternalStore(
    subscribeInstallState,
    getIsInstalledSnapshot,
    () => false
  );
  const isWindows = useSyncExternalStore(subscribeNoop, getIsWindowsSnapshot, () => false);

  const triggerOneClickInstall = useCallback(async (): Promise<{
    started: boolean;
    outcome?: "accepted" | "dismissed";
  }> => {
    if (!deferredPrompt) {
      return { started: false };
    }
    const promptEvent = deferredPrompt;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      deferredPrompt = null;
      installedInSession = true;
      notifySubscribers();
    }
    return { started: true, outcome: choice.outcome };
  }, []);

  return {
    canOneClickInstall,
    isInstalled,
    isWindows,
    triggerOneClickInstall,
  };
}
