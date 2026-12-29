"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import {
  Brain,
  Flame,
  Target,
  Sparkles,
  Activity,
  Sun,
  CloudSun,
  Moon,
  CheckSquare,
  ArrowRight,
  Calendar,
} from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import {
  useUnifiedPlan,
  computePlanMetrics,
  readDailyProgressHistory,
  getLocalDateString,
  PLAN_UPDATED_EVENT,
  WELBUDDY_ROUTINE_EVENT,
} from "@/lib/unifiedPlanSync";
import { getSavedWelBuddyTasks, type WelBuddyTask } from "@/lib/welbuddyTaskSync";
import PremiumModal from "@/components/PremiumModal";

function formatShortDay(dateStr: string, isToday: boolean): string {
  if (isToday) return "Today";
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("en-US", { weekday: "short" });
}

export default function AnalyticsDashboard() {
  const { profile } = useAuth();
  const {
    plan,
    allTasks,
    nextPendingTask,
    progressPercent,
    completedCount,
    totalCount,
    focusThemeLabel,
    source,
    hydrated,
  } = useUnifiedPlan();
  const [showPremium, setShowPremium] = useState(false);
  const [wbTasks, setWbTasks] = useState<WelBuddyTask[]>([]);
  const [tick, setTick] = useState(0);

  // Stay strictly live-synced with WelBuddy Tasks & Plan updates across tabs/routes
  useEffect(() => {
    const refresh = () => {
      setWbTasks(getSavedWelBuddyTasks());
      setTick((v) => v + 1);
    };
    refresh();
    window.addEventListener("welbuddy_tasks_updated", refresh);
    window.addEventListener(PLAN_UPDATED_EVENT, refresh);
    window.addEventListener(WELBUDDY_ROUTINE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("welbuddy_tasks_updated", refresh);
      window.removeEventListener(PLAN_UPDATED_EVENT, refresh);
      window.removeEventListener(WELBUDDY_ROUTINE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const todayStr = getLocalDateString();
  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  const xp = profile?.xp || 0;
  const level = profile?.level || 1;
  const streak = profile?.streak || 0;
  const xpIntoLevel = xp % 100;

  const todayMetrics = useMemo(() => {
    void tick;
    const activeToday = plan && plan.date === todayStr ? plan : plan;
    return computePlanMetrics(activeToday, todayStr);
  }, [plan, todayStr, tick]);

  const weeklyHistory = useMemo(() => {
    void tick;
    return hydrated ? readDailyProgressHistory(7, plan) : [];
  }, [hydrated, plan, tick]);

  const wbDone = wbTasks.filter((t) => Boolean(t.completed)).length;
  const wbTotal = wbTasks.length;
  const wbPct = wbTotal > 0 ? Math.round((wbDone / wbTotal) * 100) : 0;

  // Pillar scores blended from recorded active days (or live today when starting out)
  const weeklyPillars = useMemo(() => {
    const activeDays = weeklyHistory.filter((d) => d.total > 0);
    const avg = (fn: (e: typeof todayMetrics) => number) => {
      if (activeDays.length === 0) return todayMetrics.total > 0 ? fn(todayMetrics) : 0;
      const sum = activeDays.reduce((acc, d) => acc + fn(d), 0);
      return Math.round(sum / activeDays.length);
    };
    return [
      {
        label: "Focus",
        percent: avg((d) => d.focusPct),
        icon: Target,
        color: "text-cyan-400",
        bg: "bg-cyan-500/20",
        bar: "bg-cyan-400",
        hint: "Deep work & WelBuddy sprints",
      },
      {
        label: "Calm",
        percent: avg((d) => d.calmPct),
        icon: Sparkles,
        color: "text-violet-400",
        bg: "bg-violet-500/20",
        bar: "bg-violet-400",
        hint: "NSDR, breathwork & sleep prep",
      },
      {
        label: "Energy",
        percent: avg((d) => d.energyPct),
        icon: Flame,
        color: "text-orange-400",
        bg: "bg-orange-500/20",
        bar: "bg-orange-400",
        hint: "Sensei movement, light & nutrition",
      },
    ];
  }, [weeklyHistory, todayMetrics]);

  // Strongest time-of-day block for dynamic insight
  const periodStats = [
    {
      key: "morning",
      label: "Morning",
      done: todayMetrics.morningDone,
      total: todayMetrics.morningTotal,
      icon: Sun,
      bar: "bg-violet-500",
      text: "text-violet-300",
    },
    {
      key: "afternoon",
      label: "Afternoon",
      done: todayMetrics.afternoonDone,
      total: todayMetrics.afternoonTotal,
      icon: CloudSun,
      bar: "bg-teal-400",
      text: "text-teal-300",
    },
    {
      key: "evening",
      label: "Evening",
      done: todayMetrics.eveningDone,
      total: todayMetrics.eveningTotal,
      icon: Moon,
      bar: "bg-indigo-400",
      text: "text-indigo-300",
    },
  ];

  const strongestPeriod = [...periodStats]
    .filter((p) => p.total > 0 && p.done > 0)
    .sort((a, b) => b.done / b.total - a.done / a.total)[0];

  const insightCopy =
    totalCount === 0
      ? "Take the 2-minute Focus Audit or check off your first routine block so WelGPT can track your live completion curves."
      : progressPercent === 100
      ? `Every single block today is complete (${completedCount}/${totalCount}). Your ${streak > 0 ? `${streak}-day` : "fresh"} streak is locked in — protect your evening recovery.`
      : nextPendingTask
      ? `${
          strongestPeriod
            ? `Your ${strongestPeriod.label.toLowerCase()} execution is leading (${strongestPeriod.done}/${strongestPeriod.total}). `
            : `${completedCount}/${totalCount} blocks done today. `
        }Up next: "${nextPendingTask.title}" (${nextPendingTask.time}).`
      : `You have completed ${completedCount} of ${totalCount} blocks today for ${focusThemeLabel}.`;

  const insightCta =
    totalCount === 0
      ? { label: "Take 2-Min Focus Quiz", href: "/quiz" }
      : nextPendingTask
      ? { label: nextPendingTask.hubLink.label, href: nextPendingTask.hubLink.href }
      : null;

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 pb-12">
      {/* Live Sync Badge Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/15 border border-teal-400/30 text-teal-200 font-semibold">
          <Calendar size={12} />
          <span>
            Live Sync · {todayFormatted}
            {source !== "none" ? ` · ${focusThemeLabel}` : ""}
          </span>
        </span>
        <Link
          href="/routine"
          className="inline-flex items-center gap-1.5 text-gray-300 hover:text-white font-medium transition-colors"
        >
          <span>Open Today&apos;s Routine</span>
          <ArrowRight size={13} />
        </Link>
      </div>

      {/* Top Gamification Row (100% Live) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-5 rounded-3xl bg-[#111127] border border-white/10 flex flex-col justify-center"
        >
          <h3 className="text-gray-400 text-xs font-medium mb-1 uppercase tracking-wider">
            Wellness Level
          </h3>
          <p className="text-2xl font-bold text-white">Level {level}</p>
          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden mt-2">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-teal-400 transition-all duration-500"
              style={{ width: `${xpIntoLevel}%` }}
            />
          </div>
          <span className="text-[11px] text-gray-400 mt-1">{100 - xpIntoLevel} XP to Level {level + 1}</span>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="p-5 rounded-3xl bg-[#111127] border border-white/10 flex flex-col justify-center"
        >
          <h3 className="text-gray-400 text-xs font-medium mb-1 uppercase tracking-wider">
            Total XP
          </h3>
          <p className="text-2xl font-bold text-white">{xp.toLocaleString()} XP</p>
          <span className="text-[11px] text-gray-400 mt-1">Earned from completed blocks</span>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="p-5 rounded-3xl bg-[#111127] border border-white/10 flex flex-col justify-center relative overflow-hidden group"
        >
          <div className="absolute inset-0 bg-orange-500/5 group-hover:bg-orange-500/10 transition-colors pointer-events-none" />
          <h3 className="text-gray-400 text-xs font-medium mb-1 uppercase tracking-wider">
            Streak
          </h3>
          <p className="text-2xl font-bold text-white">
            {streak} {streak === 1 ? "day" : "days"}
          </p>
          <span className="text-[11px] text-orange-300/80 mt-1">
            {streak > 0 ? "Keep today's momentum going" : "Complete 1 block to start"}
          </span>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="p-5 rounded-3xl bg-[#111127] border border-teal-500/25 flex flex-col justify-center relative overflow-hidden group"
        >
          <div className="absolute inset-0 bg-teal-500/5 group-hover:bg-teal-500/10 transition-colors pointer-events-none" />
          <h3 className="text-gray-400 text-xs font-medium mb-1 uppercase tracking-wider">
            Today&apos;s Completion
          </h3>
          <p className="text-2xl font-bold text-teal-400">{progressPercent}%</p>
          <span className="text-[11px] text-gray-300 mt-1">
            {totalCount > 0 ? `${completedCount} of ${totalCount} plan tasks` : "No active plan yet"}
          </span>
        </motion.div>
      </div>

      {/* Today's Plan Implementation Breakdown */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="p-6 md:p-7 rounded-3xl bg-[#111127] border border-white/10"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-xl font-bold text-white">Today&apos;s Plan Implementation</h3>
            <p className="text-gray-400 text-xs mt-0.5">
              Synced live across Home, Daily Routine, Sensei, Meditation Hub &amp; WelBuddy Tasks
            </p>
          </div>
          <span className="text-xs font-mono text-teal-300 bg-teal-500/10 border border-teal-400/25 px-3 py-1 rounded-full">
            {completedCount}/{totalCount} blocks done
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {periodStats.map((p) => {
            const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
            return (
              <div
                key={p.key}
                className="p-4 rounded-2xl bg-white/[0.04] border border-white/5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold inline-flex items-center gap-1.5 ${p.text}`}>
                    <p.icon size={14} />
                    {p.label}
                  </span>
                  <span className="font-mono text-gray-300">
                    {p.done}/{p.total}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full ${p.bar} transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-[11px] text-gray-400">{pct}% completed</span>
              </div>
            );
          })}

          <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold inline-flex items-center gap-1.5 text-fuchsia-300">
                <CheckSquare size={14} />
                WelBuddy Tasks
              </span>
              <span className="font-mono text-gray-300">
                {wbDone}/{wbTotal}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-fuchsia-400 transition-all duration-500"
                style={{ width: `${wbPct}%` }}
              />
            </div>
            <span className="text-[11px] text-gray-400">{wbPct}% completed</span>
          </div>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* REAL WEEKLY WELLNESS TREND + 7-DAY BAR CHART */}
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.25 }}
          className="lg:col-span-2 p-6 md:p-8 rounded-3xl bg-[#111127] border border-white/10 flex flex-col gap-7"
        >
          <div>
            <h3 className="text-2xl font-bold text-white mb-1">Weekly Wellness Trend</h3>
            <p className="text-gray-400 text-sm">
              Computed directly from your completed plan blocks over the last 7 days
            </p>
          </div>

          {/* 7-Day Consistency Bars */}
          {weeklyHistory.length > 0 && (
            <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2 px-1">
              {weeklyHistory.map((day) => {
                const isToday = day.date === todayStr;
                const heightPct = day.total > 0 ? Math.max(8, day.percent) : 4;
                return (
                  <div key={day.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-mono text-gray-400">
                      {day.total > 0 ? `${day.percent}%` : "—"}
                    </span>
                    <div className="w-full max-w-[36px] flex-1 bg-white/5 rounded-lg flex items-end overflow-hidden border border-white/5">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${heightPct}%` }}
                        transition={{ duration: 0.6, ease: "easeOut" }}
                        className={`w-full rounded-t-md ${
                          day.total === 0
                            ? "bg-white/10"
                            : isToday
                            ? "bg-gradient-to-t from-violet-500 to-teal-400"
                            : "bg-teal-500/60"
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-semibold ${
                        isToday ? "text-teal-300" : "text-gray-500"
                      }`}
                    >
                      {formatShortDay(day.date, isToday)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Focus / Calm / Energy Pillars */}
          <div className="space-y-5 pt-2 border-t border-white/5">
            {weeklyPillars.map((stat) => (
              <div key={stat.label} className="flex items-center gap-4">
                <div className={`p-3 rounded-xl ${stat.bg} ${stat.color} shrink-0`}>
                  <stat.icon size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-end mb-1.5">
                    <div>
                      <span className="text-white font-medium">{stat.label}</span>
                      <span className="text-xs text-gray-500 ml-2 hidden sm:inline">{stat.hint}</span>
                    </div>
                    <span className="text-white font-bold font-mono">{stat.percent}%</span>
                  </div>
                  <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${stat.percent}%` }}
                      transition={{ duration: 0.65, ease: "easeOut" }}
                      className={`h-full ${stat.bar}`}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* LIVE DYNAMIC WELGPT INSIGHT */}
        <motion.div
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.3 }}
          className="p-6 md:p-8 rounded-3xl bg-gradient-to-b from-[#1a1a3a] to-[#111127] border border-violet-500/30 flex flex-col relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/20 blur-3xl rounded-full pointer-events-none" />

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/20 text-violet-300 text-xs font-bold tracking-widest uppercase mb-5 border border-violet-500/30 w-fit relative z-10">
            <Brain size={14} />
            Live Insight
          </div>

          <p className="text-base sm:text-lg text-white font-medium leading-relaxed mb-6 relative z-10">
            {insightCopy}
          </p>

          <div className="mt-auto space-y-2.5 relative z-10">
            {insightCta && (
              <Link
                href={insightCta.href}
                className="w-full py-3 px-4 rounded-xl font-bold text-slate-950 text-sm bg-teal-400 hover:bg-teal-300 transition-colors shadow-lg flex items-center justify-center gap-2"
              >
                <span>{insightCta.label}</span>
                <ArrowRight size={15} />
              </Link>
            )}
            {!profile?.isPremium && (
              <button
                type="button"
                onClick={() => setShowPremium(true)}
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-white text-xs bg-violet-600/80 hover:bg-violet-500 transition-colors border border-violet-400/30"
              >
                Unlock Adaptive AI Planning
              </button>
            )}
          </div>
        </motion.div>
      </div>

      {/* RECENT ACTIVITY FEED (Real entries only) */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35 }}
        className="p-6 md:p-8 rounded-3xl bg-[#111127] border border-white/10"
      >
        <div className="flex items-center gap-3 mb-5">
          <Activity className="text-teal-400" size={22} />
          <h3 className="text-xl font-bold text-white">Recent Activity</h3>
        </div>
        {profile?.recentActivity && profile.recentActivity.length > 0 ? (
          <div className="flex flex-col gap-3">
            {profile.recentActivity.map((activity, i) => (
              <div
                key={`${i}-${activity}`}
                className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/5 border border-white/5"
              >
                <div className="p-2 rounded-full bg-teal-500/20 text-teal-400 shrink-0">
                  <Sparkles size={15} />
                </div>
                <p className="text-white text-sm font-medium pt-0.5">{activity}</p>
              </div>
            ))}
          </div>
        ) : allTasks.some((t) => t.completed) ? (
          <div className="flex flex-col gap-3">
            {allTasks
              .filter((t) => t.completed)
              .map((t) => (
                <div
                  key={t.id}
                  className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/5 border border-white/5"
                >
                  <div className="p-2 rounded-full bg-emerald-500/20 text-emerald-300 shrink-0">
                    <Sparkles size={15} />
                  </div>
                  <div>
                    <p className="text-white text-sm font-medium">Completed: {t.title}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {t.time} · {t.hubLink.badge}
                    </p>
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-dashed border-white/10 text-center text-sm text-gray-400">
            No completed tasks logged yet today. Check off a block in{" "}
            <Link href="/routine" className="text-teal-300 hover:underline font-medium">
              Today&apos;s Routine
            </Link>{" "}
            and it will appear here instantly.
          </div>
        )}
      </motion.div>

      <PremiumModal isOpen={showPremium} onClose={() => setShowPremium(false)} />
    </div>
  );
}
