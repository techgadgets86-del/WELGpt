"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Monitor,
  Download,
  CheckCircle2,
  Sparkles,
  Bell,
  WifiOff,
  LayoutGrid,
  ShieldCheck,
  ArrowRight,
  Zap,
} from "lucide-react";
import { useDesktopInstall } from "@/lib/useDesktopInstall";

export default function DownloadWindowsPage() {
  const { canOneClickInstall, isInstalled, isWindows, triggerOneClickInstall } = useDesktopInstall();
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [isInstalling, setIsInstalling] = useState(false);

  const handleOneClickInstall = async () => {
    if (isInstalling) return;
    setIsInstalling(true);
    setInstallNotice(null);
    try {
      const res = await triggerOneClickInstall();
      if (!res.started) {
        setInstallNotice(
          "Your browser is not showing the instant install prompt yet — use the Windows Installer ZIP button below to create Desktop & Start Menu shortcuts in seconds."
        );
      } else if (res.outcome === "accepted") {
        setInstallNotice("WelGPT Desktop App installed! Open it anytime from your Start Menu or Desktop.");
      } else {
        setInstallNotice("Install cancelled. You can also download the Windows Installer ZIP anytime.");
      }
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-4 sm:py-8 px-1 sm:px-3 pb-24 sm:pb-12">
      {/* Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white/[0.11] via-[#131836]/80 to-[#0a0c1e]/95 backdrop-blur-2xl border border-white/20 p-6 sm:p-10 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.8)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 w-72 h-72 rounded-full bg-teal-400/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-20 w-72 h-72 rounded-full bg-violet-500/20 blur-3xl"
        />

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/15 border border-teal-400/30 text-teal-300 text-xs font-semibold">
              <Monitor size={14} />
              <span>Windows 10 &amp; Windows 11 Desktop App</span>
              {isWindows && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-[10px] font-bold">
                  Windows Detected
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Image
                src="/icon-192.png"
                alt="WelGPT Windows App Icon"
                width={52}
                height={52}
                className="rounded-2xl border border-white/20 shadow-lg shrink-0"
              />
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
                WelGPT for Windows Desktop
              </h1>
            </div>

            <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
              Download and run WelGPT &amp; WelBuddy Co-Pilot as a standalone Windows desktop application with its own window, Start Menu &amp; Taskbar pinning, offline shell, and background Windows notifications.
            </p>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="relative z-10 mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {isInstalled ? (
            <div className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold text-sm">
              <CheckCircle2 size={18} />
              <span>WelGPT Desktop App Is Active</span>
            </div>
          ) : (
            canOneClickInstall && (
              <button
                type="button"
                onClick={handleOneClickInstall}
                disabled={isInstalling}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:from-teal-300 hover:to-emerald-300 text-slate-950 font-extrabold text-sm shadow-lg shadow-teal-500/25 transition-all active:scale-[0.98] disabled:opacity-60"
              >
                <Zap size={17} />
                <span>{isInstalling ? "Installing..." : "1-Click Install Desktop App"}</span>
              </button>
            )
          )}

          <a
            href="/downloads/WelGPT-Windows-Setup.zip"
            download="WelGPT-Windows-Setup.zip"
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-bold text-sm shadow-lg shadow-violet-600/30 transition-all active:scale-[0.98]"
          >
            <Download size={17} />
            <span>Download for Windows 10 / 11 (.zip)</span>
          </a>

          <Link
            href="/coach"
            className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-gray-200 hover:text-white font-semibold text-sm transition-colors"
          >
            <span>Open Co-Pilot</span>
            <ArrowRight size={15} />
          </Link>
        </div>

        {installNotice && (
          <div className="relative z-10 mt-4 p-3.5 rounded-2xl bg-teal-500/15 border border-teal-400/30 text-teal-200 text-xs sm:text-sm leading-relaxed">
            {installNotice}
          </div>
        )}

        <p className="relative z-10 mt-4 text-xs text-gray-400 flex items-center gap-2">
          <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
          <span>
            Includes Desktop &amp; Start Menu shortcuts, official WelGPT app icon, isolated app profile, and 1-click uninstaller.
          </span>
        </p>
      </div>

      {/* 3-Step Installation Guide */}
      <div className="mt-6 rounded-3xl bg-[#111127] border border-white/10 p-5 sm:p-7">
        <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 mb-4">
          <Sparkles size={18} className="text-teal-400" />
          <span>How to Run WelGPT as a Windows App</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
            <span className="inline-block px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-300 font-mono text-[11px] font-bold">
              Step 1
            </span>
            <h3 className="text-sm font-bold text-white">Download or 1-Click Install</h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              Click <strong className="text-gray-200">Download for Windows 10 / 11 (.zip)</strong> above, or click <strong className="text-gray-200">1-Click Install Desktop App</strong> in Microsoft Edge or Google Chrome.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
            <span className="inline-block px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-300 font-mono text-[11px] font-bold">
              Step 2
            </span>
            <h3 className="text-sm font-bold text-white">Extract &amp; Run Installer</h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              Right-click <code className="text-teal-300">WelGPT-Windows-Setup.zip</code> &rarr; <strong className="text-gray-200">Extract All</strong>, then double-click <code className="text-teal-300">Install-WelGPT-Desktop.bat</code>.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-mono text-[11px] font-bold">
              Step 3
            </span>
            <h3 className="text-sm font-bold text-white">Pin &amp; Launch Anytime</h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              WelGPT launches immediately in a standalone app window and adds shortcuts to your <strong className="text-gray-200">Desktop</strong> &amp; <strong className="text-gray-200">Start Menu</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Desktop Features */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-[#111127] border border-white/10 flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-violet-500/15 text-violet-300 shrink-0">
            <LayoutGrid size={20} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Native Standalone Window</h3>
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">
              Runs cleanly outside browser tabs with Windows Taskbar pinning, Alt+Tab switching, and resizable workspace panes.
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#111127] border border-white/10 flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-teal-500/15 text-teal-300 shrink-0">
            <Bell size={20} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Windows Action Center Alerts</h3>
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">
              Receive morning kinetic briefs, deep-work focus blocks, and evening downregulation alerts directly in Windows Notifications.
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#111127] border border-white/10 flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-300 shrink-0">
            <WifiOff size={20} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Offline-First Routine Shell</h3>
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">
              Your daily plan and cached workspace stay accessible when your connection drops and automatically sync once online.
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#111127] border border-white/10 flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-300 shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Always Up-To-Date</h3>
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">
              Automatically receives every WelBuddy AI, Tasks, Scheduler, and security improvement without manual re-downloads.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
