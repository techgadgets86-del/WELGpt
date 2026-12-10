"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { 
  Brain, 
  CheckSquare, 
  Calendar, 
  Mic, 
  Bell
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import ChatInterface from "./ChatInterface";
import WelBuddyTasks from "./WelBuddyTasks";
import WelBuddyScheduler from "./WelBuddyScheduler";
import WelBuddyAudioNotes from "./WelBuddyAudioNotes";

export type WelBuddyTab = "chat" | "tasks" | "routine" | "audio";

function playTabTone(freq = 540, duration = 0.05) {
  if (typeof window === "undefined") return;
  try {
    const AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.03, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {}
}

export default function WelBuddyWorkspace() {
  const searchParams = useSearchParams();
  const urlTabParam = searchParams.get("tab");
  const normalizedUrlTab: WelBuddyTab | null =
    urlTabParam === "tasks" || urlTabParam === "routine" || urlTabParam === "audio" || urlTabParam === "chat"
      ? urlTabParam
      : null;

  const [prevUrlTab, setPrevUrlTab] = useState<WelBuddyTab | null>(normalizedUrlTab);
  const [activeTab, setActiveTab] = useState<WelBuddyTab>(() => normalizedUrlTab || "chat");

  if (normalizedUrlTab && normalizedUrlTab !== prevUrlTab) {
    setPrevUrlTab(normalizedUrlTab);
    setActiveTab(normalizedUrlTab);
  }

  const [pendingTasksCount, setPendingTasksCount] = useState(0);
  const [notesCount, setNotesCount] = useState(0);
  const [remindersCount, setRemindersCount] = useState(0);
  const [injectedChatPrompt, setInjectedChatPrompt] = useState<string | null>(null);

  // Read counts for tasks, notes, and reminders
  useEffect(() => {
    const updateCounts = () => {
      // Tasks
      const savedTasks = localStorage.getItem("welbuddy_tasks");
      if (savedTasks) {
        try {
          const parsed = JSON.parse(savedTasks);
          if (Array.isArray(parsed)) {
            const pending = parsed.filter((t) => !t.completed).length;
            setPendingTasksCount(pending);
          }
        } catch (e) {}
      }

      // Notes
      const savedNotes = localStorage.getItem("welbuddy_notes");
      if (savedNotes) {
        try {
          const parsed = JSON.parse(savedNotes);
          if (Array.isArray(parsed)) {
            setNotesCount(parsed.length);
          }
        } catch (e) {}
      }

      // Reminders
      const savedReminders = localStorage.getItem("welbuddy_reminders");
      if (savedReminders) {
        try {
          const parsed = JSON.parse(savedReminders);
          if (Array.isArray(parsed)) {
            const pending = parsed.filter((r) => !r.completed).length;
            setRemindersCount(pending);
          }
        } catch (e) {}
      }
    };

    updateCounts();
    window.addEventListener("storage", updateCounts);
    window.addEventListener("welbuddy_tasks_updated", updateCounts);
    window.addEventListener("welbuddy_notes_updated", updateCounts);
    window.addEventListener("welbuddy_reminders_updated", updateCounts);
    const interval = setInterval(updateCounts, 2000);
    return () => {
      window.removeEventListener("storage", updateCounts);
      window.removeEventListener("welbuddy_tasks_updated", updateCounts);
      window.removeEventListener("welbuddy_notes_updated", updateCounts);
      window.removeEventListener("welbuddy_reminders_updated", updateCounts);
      clearInterval(interval);
    };
  }, []);

  const handleTabSwitch = (tab: WelBuddyTab) => {
    setActiveTab(tab);
    playTabTone(tab === "chat" ? 540 : tab === "tasks" ? 600 : tab === "routine" ? 640 : 700);
  };

  const handleTaskToChat = (prompt: string) => {
    setInjectedChatPrompt(prompt);
    setActiveTab("chat");
  };

  return (
    <div className="flex flex-col h-full min-h-0 w-full max-w-5xl mx-auto relative z-10 pt-0 sm:pt-1 pb-0 sm:pb-3">
      {/* Top Workspace Bar: Status & Lock-Screen Alerts Access */}
      <div className="shrink-0 px-1 sm:px-2 pb-1.5 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-gray-400 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span className="text-[11px] font-semibold text-gray-300 truncate">WelBuddy Co-Pilot</span>
        </div>
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("welbuddy_open_notifications_modal"));
            }
          }}
          className="shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-teal-300 hover:text-white py-1 px-2.5 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/25 transition-all touch-manipulation active:scale-[0.98]"
        >
          <Bell size={12} className="text-teal-400 shrink-0" />
          <span>Alerts</span>
          <span className="hidden sm:inline">&amp; Reminders</span>
          {remindersCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-amber-500/30 text-amber-300 border border-amber-500/40">
              {remindersCount}
            </span>
          )}
        </button>
      </div>

      {/* Top Workspace Segmented Control (Tabs) - Responsive Grid for all mobile screens */}
      <div className="shrink-0 px-0.5 sm:px-2 pb-2">
        <div className="grid grid-cols-4 gap-1 sm:gap-2 bg-[#111127] p-1 sm:p-1.5 rounded-2xl border border-white/10 shadow-lg">
          <button
            type="button"
            onClick={() => handleTabSwitch("chat")}
            className={`py-1.5 sm:py-2 px-1 sm:px-3 rounded-xl font-bold text-[10px] sm:text-xs md:text-sm flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-all min-w-0 touch-manipulation ${
              activeTab === "chat"
                ? "bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/30"
                : "text-gray-400 hover:text-white hover:bg-white/5"
            }`}
          >
            <Brain size={15} className={`shrink-0 ${activeTab === "chat" ? "text-teal-300" : "text-gray-400"}`} />
            <span className="truncate max-w-full leading-tight">
              <span className="inline sm:hidden">Chat</span>
              <span className="hidden sm:inline">Co-Pilot Chat</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabSwitch("tasks")}
            className={`relative py-1.5 sm:py-2 px-1 sm:px-3 rounded-xl font-bold text-[10px] sm:text-xs md:text-sm flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-all min-w-0 touch-manipulation ${
              activeTab === "tasks"
                ? "bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/30"
                : "text-gray-400 hover:text-white hover:bg-white/5"
            }`}
          >
            <CheckSquare size={15} className={`shrink-0 ${activeTab === "tasks" ? "text-teal-300" : "text-gray-400"}`} />
            <span className="truncate max-w-full leading-tight">
              <span className="inline sm:hidden">Tasks</span>
              <span className="hidden sm:inline">WelBuddy Tasks</span>
            </span>
            {pendingTasksCount > 0 && (
              <span className={`sm:static absolute top-1 right-1 px-1 sm:px-1.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold shrink-0 leading-tight ${
                activeTab === "tasks" ? "bg-white/25 text-white" : "bg-violet-500/30 text-violet-300"
              }`}>
                {pendingTasksCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleTabSwitch("routine")}
            className={`py-1.5 sm:py-2 px-1 sm:px-3 rounded-xl font-bold text-[10px] sm:text-xs md:text-sm flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-all min-w-0 touch-manipulation ${
              activeTab === "routine"
                ? "bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/30"
                : "text-gray-400 hover:text-white hover:bg-white/5"
            }`}
          >
            <Calendar size={15} className={`shrink-0 ${activeTab === "routine" ? "text-teal-300" : "text-gray-400"}`} />
            <span className="truncate max-w-full leading-tight">Routine</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabSwitch("audio")}
            className={`relative py-1.5 sm:py-2 px-1 sm:px-3 rounded-xl font-bold text-[10px] sm:text-xs md:text-sm flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-all min-w-0 touch-manipulation ${
              activeTab === "audio"
                ? "bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/30"
                : "text-gray-400 hover:text-white hover:bg-white/5"
            }`}
          >
            <Mic size={15} className={`shrink-0 ${activeTab === "audio" ? "text-teal-300" : "text-gray-400"}`} />
            <span className="truncate max-w-full leading-tight">
              <span className="inline sm:hidden">Audio</span>
              <span className="hidden sm:inline">Audio &amp; Notes</span>
            </span>
            {notesCount > 0 && (
              <span className={`sm:static absolute top-1 right-1 px-1 sm:px-1.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold shrink-0 leading-tight ${
                activeTab === "audio" ? "bg-white/25 text-white" : "bg-teal-500/30 text-teal-300"
              }`}>
                {notesCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Tab View */}
      <div className="flex-1 min-h-0 overflow-hidden relative">
        <AnimatePresence mode="wait">
          {activeTab === "chat" && (
            <motion.div
              key="chat"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="h-full min-h-0"
            >
              <ChatInterface 
                injectedPrompt={injectedChatPrompt} 
                onClearInjectedPrompt={() => setInjectedChatPrompt(null)}
                onSwitchTab={handleTabSwitch}
              />
            </motion.div>
          )}

          {activeTab === "tasks" && (
            <motion.div
              key="tasks"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="h-full min-h-0"
            >
              <WelBuddyTasks onSelectTaskForChat={handleTaskToChat} />
            </motion.div>
          )}

          {activeTab === "routine" && (
            <motion.div
              key="routine"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="h-full min-h-0"
            >
              <WelBuddyScheduler onOptimizeInChat={handleTaskToChat} />
            </motion.div>
          )}

          {activeTab === "audio" && (
            <motion.div
              key="audio"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="h-full min-h-0"
            >
              <WelBuddyAudioNotes onSwitchToTasks={() => handleTabSwitch("tasks")} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
