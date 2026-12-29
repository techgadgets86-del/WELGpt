"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/lib/AuthContext";
import { useAudioFrequencies } from "@/lib/useAudioFrequencies";
import { motion, AnimatePresence, useMotionValue, useTransform } from "framer-motion";
import { Play, X, Activity, Sparkles, Flame, Shield, Zap, Target, Bot, Loader2, Plus, List, CheckCircle2, Check } from "lucide-react";
import { MagicCard } from "@/components/ui/magic-card";
import { auth, db } from "@/lib/firebase";
import { collection, addDoc, onSnapshot, query, orderBy } from "firebase/firestore";
import AnimatedGuide from "@/components/AnimatedGuide";
import { syncExerciseToWelBuddyTasks } from "@/lib/welbuddyTaskSync";
import { useUnifiedPlan } from "@/lib/unifiedPlanSync";

type BodyPart = string | null;
interface SavedRoutine { id: string; title: string; color: string; description: string; exercise: string; duration?: number; }


// (BodyData remains unchanged)
export type BodyDataConfig = { title: string; icon: React.ReactNode; description: string; diagram: string; exercise: string; duration: number; color: string; };
const INITIAL_BODY_DATA: Record<string, BodyDataConfig> = {
  chest: {
    title: "Pectoral Forging",
    icon: <Shield className="text-orange-400" size={24} />,
    description: "Develop armor-plated chest strength and posture alignment.",
    diagram: "Muscle Fibers: Type II (Fast Twitch). Focus on the sternocostal head for mass.",
    exercise: "Decline Push-Ups & Dips",
    duration: 300,
    color: "#f97316", // Orange
  },
  core: {
    title: "Iron Core",
    icon: <Flame className="text-red-400" size={24} />,
    description: "Build foundational kinetic transfer and abdominal density.",
    diagram: "Transverse abdominis activation required. Anti-rotation and stabilization.",
    exercise: "L-Sit & Hollow Body Hold",
    duration: 180,
    color: "#ef4444", // Red
  },
  arms: {
    title: "Steel Cables",
    icon: <Zap className="text-yellow-400" size={24} />,
    description: "Bicep peaks and tricep horseshoes for explosive pulling power.",
    diagram: "Biceps brachii & triceps brachii isometric tension tracking.",
    exercise: "Isometric Chin-Up Holds",
    duration: 240,
    color: "#eab308", // Yellow
  },
  legs: {
    title: "Pillars of Atlas",
    icon: <Activity className="text-emerald-400" size={24} />,
    description: "Ground-up force generation and metabolic conditioning.",
    diagram: "Quadriceps sweep and gluteal activation patterns.",
    exercise: "Pistol Squats & Lunges",
    duration: 400,
    color: "#34d399", // Emerald
  },
  shoulders: {
    title: "Boulder Shoulders",
    icon: <Target className="text-cyan-400" size={24} />,
    description: "Deltoid capping for structural width and pressing mechanics.",
    diagram: "Anterior, lateral, and posterior deltoid synchronization.",
    exercise: "Pike Push-Ups",
    duration: 300,
    color: "#22d3ee", // Cyan
  }
};


const CARDIO_BODY_DATA: Record<string, BodyDataConfig> = {
  chest: {
    title: "Aerobic Engine",
    icon: <Activity className="text-pink-400" size={24} />,
    description: "20 Minutes Movement - Steady state cardiovascular output.",
    diagram: "Zone 2 Heart Rate targeting for mitochondrial density.",
    exercise: "Brisk Walking / Light Jogging",
    duration: 1200,
    color: "#f472b6",
  },
  core: {
    title: "Core & Cardio HIIT",
    icon: <Flame className="text-red-400" size={24} />,
    description: "High-intensity intervals to scorch fat and build abdominal resilience.",
    diagram: "Maximal oxygen uptake (VO2 Max) and transverse abdominis bracing.",
    exercise: "Mountain Climbers & Burpees",
    duration: 600,
    color: "#ef4444",
  },
  arms: {
    title: "Agility Skipping",
    icon: <Zap className="text-yellow-400" size={24} />,
    description: "Boxer skip and jump rope for wrist flick and calf elasticity.",
    diagram: "Fascial recoil and fast-twitch shoulder/arm stamina.",
    exercise: "Jump Rope Intervals",
    duration: 600,
    color: "#eab308",
  },
  legs: {
    title: "Endurance Running",
    icon: <Target className="text-emerald-400" size={24} />,
    description: "Long-distance sustained leg mechanics and breathing rhythm.",
    diagram: "Hamstring pull, glute drive, and mid-foot strike optimization.",
    exercise: "Distance Running (Paced)",
    duration: 1800,
    color: "#34d399",
  },
  shoulders: {
    title: "Sprint Mechanics",
    icon: <Sparkles className="text-cyan-400" size={24} />,
    description: "Explosive arm drive and shoulder swing to propel sprinting speed.",
    diagram: "Anterior deltoid drive synchronized with opposite knee lift.",
    exercise: "High-Intensity Sprints (10x100m)",
    duration: 600,
    color: "#22d3ee",
  }
};

export default function SenseiPage() {
  
  const [isCardioMode, setIsCardioMode] = useState(false);
  const [hoveredPart, setHoveredPart] = useState<BodyPart>(null);
  const [activeExercise, setActiveExercise] = useState<BodyPart>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  
  // Customization State
  const [bodyData, setBodyData] = useState<Record<string, BodyDataConfig>>(INITIAL_BODY_DATA);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBodyData(isCardioMode ? CARDIO_BODY_DATA : INITIAL_BODY_DATA);
  }, [isCardioMode]);

  const [showQuestionnaire, setShowQuestionnaire] = useState(true);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const { user, addXP, logActivity } = useAuth();
  const { allTasks, quizResult, source: planSource, toggleTask, hydrated: planHydrated } = useUnifiedPlan();
  const [activePlanTaskId, setActivePlanTaskId] = useState<string | null>(null);
  const { playingId, toggleSound, stopAudio } = useAudioFrequencies();

  // Auto-skip redundant calibration modal if the user already completed the Quiz or has an active Plan
  useEffect(() => {
    if (!planHydrated) return;
    if (planSource !== "none" || quizResult?.summary) {
      queueMicrotask(() => setShowQuestionnaire(false));
    }
  }, [planHydrated, planSource, quizResult?.summary]);

  // Sensei tasks pulled directly from the user's active Plan (or Quiz-tailored somatic recommendations)
  const syncedSenseiTasks = allTasks.filter((t) => t.hubLink.hub === "sensei");
  const recommendedFallbackTasks =
    syncedSenseiTasks.length > 0
      ? []
      : [
          {
            id: "sensei-rec-walk",
            time: "01:30 PM",
            title:
              (quizResult?.summary?.q?.[3] ?? 2) >= 3
                ? "20-Min Ultradian Recovery Walk"
                : "15-Min Zone 2 Energy Reset Walk",
            desc: "Outdoor steady-state cardio to clear adenosine and eliminate afternoon brain fog.",
            completed: false,
            part: "chest" as const,
            cardio: true,
          },
          {
            id: "sensei-rec-posture",
            time: "05:30 PM",
            title: "Spinal Mobility & Posture Decompression",
            desc: "Counter desk-hunch tension from deep work blocks with core bracing and dead hangs.",
            completed: false,
            part: "core" as const,
            cardio: false,
          },
        ];
    const [savedRoutines, setSavedRoutines] = useState<SavedRoutine[]>([]) 
  const [showRoutinesMenu, setShowRoutinesMenu] = useState(false);


  useEffect(() => {
    if (user) {
      const q = query(collection(db, `users/${user.uid}/customExercises`), orderBy("createdAt", "desc"));
      const unsubDb = onSnapshot(q, (snapshot) => {
        const routines = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as unknown as SavedRoutine));
        setSavedRoutines(routines);
      });
      return () => unsubDb();
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSavedRoutines([]);
    }
  }, [user]);

    const launchSavedRoutine = (routine: SavedRoutine) => {
    const newData = {
      ...bodyData,
      [routine.id]: {
        title: routine.title,
        color: routine.color,
        description: routine.description,
        diagram: "Biomechanical Motion Guide",
        exercise: routine.exercise,
        duration: routine.duration || 180,
        icon: <Sparkles className="text-white" size={24} />
      }
    };
    setBodyData(newData);
    setActiveExercise(routine.id as BodyPart);
    setShowRoutinesMenu(false);

    // Auto-sync this exercise to WelBuddy Tasks
    syncExerciseToWelBuddyTasks({
      id: routine.id,
      title: routine.exercise || routine.title,
      desc: routine.description,
      durationMinutes: Math.max(5, Math.round((routine.duration || 180) / 60)),
      category: "Sensei Calisthenics",
    });
  };


  const [showCustomTargetModal, setShowCustomTargetModal] = useState(false);
  const [customTargetPrompt, setCustomTargetPrompt] = useState("");
  const [isGeneratingCustomTarget, setIsGeneratingCustomTarget] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const autoTarget = params.get('autoTarget');
      const planTaskId = params.get('planTaskId');
      const part = params.get('part');
      const mode = params.get('mode');
      const taskTitle = params.get('taskTitle');

      if (planTaskId) {
        queueMicrotask(() => {
          setShowQuestionnaire(false);
          setActivePlanTaskId(planTaskId);
          const cardio = mode === 'cardio';
          setIsCardioMode(cardio);
          const validParts = ['chest', 'core', 'arms', 'legs', 'shoulders'];
          const resolvedPart = validParts.includes(part || '') ? (part as string) : (cardio ? 'chest' : 'core');
          const targetMap = cardio ? CARDIO_BODY_DATA : INITIAL_BODY_DATA;
          const base = targetMap[resolvedPart];
          setBodyData({
            ...targetMap,
            ...(taskTitle
              ? {
                  [resolvedPart]: {
                    ...base,
                    title: taskTitle,
                  },
                }
              : {}),
          });
          setActiveExercise(resolvedPart);
          setTimeLeft(base.duration);
        });
        window.history.replaceState({}, '', window.location.pathname);
        return;
      }

      if (autoTarget) {
        setTimeout(() => {
          setShowQuestionnaire(false);
          setCustomTargetPrompt(autoTarget);
          setShowCustomTargetModal(true);
        }, 0);
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, []);
  
  const handleGenerateCustomTarget = async () => {
    if (!customTargetPrompt.trim()) return;
    setIsGeneratingCustomTarget(true);
    try {
      const res = await fetch("/api/custom-exercise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: customTargetPrompt })
      });
      const json = await res.json();
      if (json && json.data) {
        const newRoutine = {
          title: json.data.title,
          color: json.data.color || "#d946ef",
          description: json.data.desc,
          exercise: json.data.exercise,
          duration: parseInt(json.data.duration) || 180,
          createdAt: new Date().toISOString()
        };
        
        // Save to Firestore if logged in
        const routineId = "custom_" + Date.now();
        if (user) {
          // Fire and forget so we don't block the UI if Firestore hangs
          addDoc(collection(db, `users/${user.uid}/customExercises`), newRoutine)
            .catch(err => console.error("Firestore save error:", err));
        }

        const newData = {
          ...bodyData,
          [routineId]: {
            ...newRoutine,
            diagram: "Biomechanical Motion Guide",
            icon: <Sparkles className="text-white" size={24} />
          }
        };
        setBodyData(newData);
        setShowCustomTargetModal(false);
        setCustomTargetPrompt("");
        setActiveExercise(routineId as BodyPart);

        // Automatically sync new Sensei exercise to WelBuddy Tasks!
        syncExerciseToWelBuddyTasks({
          id: routineId,
          title: json.data.exercise || json.data.title,
          desc: json.data.desc,
          durationMinutes: Math.max(5, Math.round((parseInt(json.data.duration) || 180) / 60)),
          category: "Sensei Calisthenics",
        });
      }
    } catch (err) {
      console.error(err);
    }
    setIsGeneratingCustomTarget(false);
  };

  const [formData, setFormData] = useState({ age: "", weight: "", height: "", goal: "Hypertrophy" });

  const handleOptimize = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsOptimizing(true);
    try {
      const res = await fetch("/api/sensei-optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData)
      });
      const data = await res.json();
      if(data && data.core) {
        setBodyData({
          chest: INITIAL_BODY_DATA.chest, // Keep fallback
          shoulders: INITIAL_BODY_DATA.shoulders, // Keep fallback
          ...data,
          // Re-inject icons and colors for generated parts
          core: { ...data.core, icon: <Flame className="text-red-400" size={24} />, color: "#ef4444" },
          arms: { ...data.arms, icon: <Zap className="text-yellow-400" size={24} />, color: "#eab308" },
          legs: { ...data.legs, icon: <Activity className="text-emerald-400" size={24} />, color: "#34d399" },
        });
      }
      setShowQuestionnaire(false);
    } catch(err) {
      console.error(err);
      setShowQuestionnaire(false); // fallback
    }
    setIsOptimizing(false);
  };

  
  // 3D Parallax Mouse Tracking
  const containerRef = useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  
  const rotateX = useTransform(mouseY, [-300, 300], [15, -15]);
  const rotateY = useTransform(mouseX, [-300, 300], [-15, 15]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    mouseX.set(e.clientX - centerX);
    mouseY.set(e.clientY - centerY);
  };
  
  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  // Timer Logic
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (activeExercise && timeLeft > 0) {
      interval = setInterval(() => setTimeLeft((prev) => prev - 1), 1000);
    } else if (timeLeft === 0 && activeExercise) {
      const finishedTitle = bodyData[activeExercise]?.title || activeExercise;
      const linkedTaskId = activePlanTaskId;
      setTimeout(() => {
        setActiveExercise(null);
        setActivePlanTaskId(null);
      }, 0);
      stopAudio();
      addXP(50);
      logActivity(`Completed Sensei Protocol: ${finishedTitle}`);
      if (linkedTaskId && !linkedTaskId.startsWith("sensei-rec-")) {
        toggleTask(linkedTaskId, true).catch(() => {});
      }
    }
    return () => clearInterval(interval);
  }, [activeExercise, timeLeft, addXP, stopAudio, bodyData, activePlanTaskId, logActivity, toggleTask]);

  const startExercise = (part: BodyPart, planTaskId?: string | null) => {
    if (!part) return;
    setActivePlanTaskId(planTaskId ?? null);
    setActiveExercise(part);
    setTimeLeft(bodyData[part].duration);
  };

  const launchSyncedPlanTask = (
    taskId: string,
    title: string,
    part: "chest" | "core" | "arms" | "legs" | "shoulders",
    cardio: boolean
  ) => {
    const baseMap = cardio ? CARDIO_BODY_DATA : INITIAL_BODY_DATA;
    const base = baseMap[part];
    setIsCardioMode(cardio);
    setBodyData({
      ...baseMap,
      [part]: { ...base, title },
    });
    setActivePlanTaskId(taskId);
    setActiveExercise(part);
    setTimeLeft(base.duration);
    if (!taskId.startsWith("sensei-rec-")) {
      syncExerciseToWelBuddyTasks({ id: taskId, title, category: "Sensei Training" });
    }
  };

  const endExercise = () => {
    setActiveExercise(null);
    setActivePlanTaskId(null);
    setTimeLeft(0);
    stopAudio();
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="max-w-6xl mx-auto relative z-10 pt-4 min-h-full flex pb-[160px] md:pb-12 flex-col">
      {/* AI Optimize Questionnaire Modal */}
      <AnimatePresence>
        {showQuestionnaire && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-[#050510]/95 backdrop-blur-2xl flex items-center justify-center p-4 pt-safe pb-safe"
          >
            <motion.form 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-[#111127] border border-white/10 p-8 rounded-3xl w-full max-w-md shadow-2xl relative overflow-hidden"
              onSubmit={handleOptimize}
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-violet-500 to-teal-500" />
              
              <div className="flex justify-center mb-6">
                <div className="p-4 bg-white/5 rounded-full border border-white/10">
                  <Bot size={32} className="text-teal-400" />
                </div>
              </div>
              
              <h2 className="text-2xl font-bold text-center text-white mb-2">AI Protocol Optimization</h2>
              <p className="text-gray-400 text-center text-sm mb-8">
                Enter your biometrics to generate a scientifically optimal training protocol.
              </p>

              <div className="space-y-4 mb-8">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Age</label>
                    <input type="number" required value={formData.age} onChange={e => setFormData({...formData, age: e.target.value})} className="w-full bg-[#0a0a1a] border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-teal-500" placeholder="e.g. 28" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Weight</label>
                    <input type="text" required value={formData.weight} onChange={e => setFormData({...formData, weight: e.target.value})} className="w-full bg-[#0a0a1a] border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-teal-500" placeholder="e.g. 180 lbs" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Height</label>
                    <input type="text" required value={formData.height} onChange={e => setFormData({...formData, height: e.target.value})} className="w-full bg-[#0a0a1a] border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-teal-500" placeholder="e.g. 5'10" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Primary Goal</label>
                    <select value={formData.goal} onChange={e => setFormData({...formData, goal: e.target.value})} className="w-full bg-[#0a0a1a] border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-teal-500">
                      <option>Hypertrophy</option>
                      <option>Fat Loss</option>
                      <option>Endurance</option>
                      <option>Flexibility</option>
                    </select>
                  </div>
                </div>
              </div>

              <button 
                disabled={isOptimizing}
                type="submit" 
                className="w-full py-4 rounded-xl bg-gradient-to-r from-violet-600 to-teal-600 text-white font-bold text-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isOptimizing ? <Loader2 size={24} className="animate-spin" /> : <Activity size={24} />}
                {isOptimizing ? "Generating Protocol..." : "Optimize AI"}
              </button>
              
              <button 
                type="button"
                onClick={() => setShowQuestionnaire(false)}
                className="w-full mt-4 py-3 text-gray-400 text-sm hover:text-white transition-colors"
              >
                Skip & Use Standard Protocol
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-5xl font-bold mb-2 tracking-tight text-white font-serif"
        >
          Sensei <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-red-400">Training.</span>
        </motion.h1>
        <motion.p 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            transition={{ delay: 0.2 }}
            className="text-gray-400 text-lg max-w-2xl"
        >
          Hover over the muscular groups to analyze. Click to initiate the protocol.
        </motion.p>
        </div>
        
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setShowQuestionnaire(true)}
            className="px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 flex items-center gap-1.5 transition-all"
          >
            <Bot size={14} className="text-teal-300" />
            <span>Calibrate Profile</span>
          </button>
          <div className="flex items-center gap-1.5 bg-[#111127] border border-white/10 p-1.5 rounded-full">
            <button 
              onClick={() => setIsCardioMode(false)}
              className={`px-5 py-1.5 rounded-full text-sm font-bold transition-all ${!isCardioMode ? 'bg-orange-500 text-white shadow-lg' : 'text-gray-400 hover:text-white'}`}
            >
              Strength
            </button>
            <button 
              onClick={() => setIsCardioMode(true)}
              className={`px-5 py-1.5 rounded-full text-sm font-bold transition-all ${isCardioMode ? 'bg-pink-500 text-white shadow-lg' : 'text-gray-400 hover:text-white'}`}
            >
              Cardio
            </button>
          </div>
        </motion.div>
      </header>

      {/* Synced From Your Active Plan */}
      <section className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-500/15 border border-orange-400/35 text-orange-200 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles size={12} />
              {syncedSenseiTasks.length > 0 ? "Synced From Your Active Plan" : "Recommended For Your Plan"}
            </span>
            {quizResult?.summary && (
              <span className="text-xs text-gray-400">
                Quiz Calibrated ({quizResult.summary.age}y Attention Age)
              </span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {syncedSenseiTasks.map((task) => (
            <div
              key={task.id}
              className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                task.completed
                  ? "bg-white/5 border-white/10 opacity-70"
                  : "bg-[#111127] border-orange-400/25 hover:border-orange-400/50"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                    {task.time}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-orange-300">
                    {task.hubLink.badge}
                  </span>
                  {task.completed && (
                    <span className="text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 size={11} /> Done
                    </span>
                  )}
                </div>
                <h3 className={`text-sm sm:text-base font-bold ${task.completed ? "line-through text-gray-400" : "text-white"}`}>
                  {task.title}
                </h3>
                {task.desc && <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">{task.desc}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!task.completed && (
                  <button
                    type="button"
                    onClick={() =>
                      launchSyncedPlanTask(
                        task.id,
                        task.title,
                        task.hubLink.senseiPart || "core",
                        Boolean(task.hubLink.senseiCardio)
                      )
                    }
                    className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <Play size={13} />
                    <span>Start</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleTask(task.id, !task.completed)}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 flex items-center gap-1 transition-colors"
                >
                  <Check size={13} />
                  <span>{task.completed ? "Undo" : "Mark Done"}</span>
                </button>
              </div>
            </div>
          ))}
          {recommendedFallbackTasks.map((rec) => (
            <div
              key={rec.id}
              className="p-4 rounded-2xl border bg-[#111127] border-white/10 hover:border-orange-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                    {rec.time}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
                    {rec.cardio ? "Cardio Pairing" : "Posture Pairing"}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white">{rec.title}</h3>
                <p className="text-xs text-gray-400 mt-0.5">{rec.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => launchSyncedPlanTask(rec.id, rec.title, rec.part, rec.cardio)}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-orange-500/20 hover:bg-orange-500/35 border border-orange-400/40 text-orange-200 font-bold text-xs flex items-center gap-1.5 transition-colors"
              >
                <Play size={13} />
                <span>Start Guided</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      <div className="flex-1 flex flex-col md:flex-row gap-8 relative">
        {/* Left Side: 3D Holographic Sensei Model */}
        <div 
          ref={containerRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className="flex-1 flex items-center justify-center relative perspective-[1000px]"
        >
          <div className="absolute inset-0 bg-gradient-to-t from-[#111127] to-transparent z-0 pointer-events-none" />
          
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.8, type: "spring" }}
            style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
            className="relative z-10 w-full max-w-[300px] h-[500px]"
          >
            {/* Ambient Background Aura */}
            <div className="absolute inset-0 bg-cyan-500/10 blur-[80px] rounded-full pointer-events-none" style={{ transform: "translateZ(-50px)" }} />

            {/* The SVG Sensei */}
            <svg viewBox="0 0 200 400" className="w-full h-full overflow-visible drop-shadow-[0_0_25px_rgba(255,255,255,0.1)]">
              {/* Shoulders */}
              <motion.g 
                onMouseEnter={() => setHoveredPart("shoulders")}
                onMouseLeave={() => setHoveredPart(null)}
                onClick={() => startExercise("shoulders")}
                className="cursor-pointer"
                animate={{ z: hoveredPart === "shoulders" ? 30 : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
              >
                <path d="M50,80 Q100,50 150,80 L160,110 Q100,100 40,110 Z" 
                  fill={hoveredPart === "shoulders" ? bodyData.shoulders.color : "rgba(255,255,255,0.05)"} 
                  stroke={hoveredPart === "shoulders" ? "#fff" : "rgba(255,255,255,0.2)"} 
                  strokeWidth="2" 
                  style={{ filter: hoveredPart === "shoulders" ? `drop-shadow(0 0 15px ${bodyData.shoulders.color})` : 'none', transition: 'fill 0.3s' }}
                />
              </motion.g>

              {/* Chest */}
              <motion.g 
                onMouseEnter={() => setHoveredPart("chest")}
                onMouseLeave={() => setHoveredPart(null)}
                onClick={() => startExercise("chest")}
                className="cursor-pointer"
                animate={{ z: hoveredPart === "chest" ? 40 : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
              >
                <path d="M55,115 Q100,105 145,115 L140,150 Q100,160 60,150 Z" 
                  fill={hoveredPart === "chest" ? bodyData.chest.color : "rgba(255,255,255,0.08)"} 
                  stroke={hoveredPart === "chest" ? "#fff" : "rgba(255,255,255,0.2)"} 
                  strokeWidth="2"
                  style={{ filter: hoveredPart === "chest" ? `drop-shadow(0 0 15px ${bodyData.chest.color})` : 'none', transition: 'fill 0.3s' }}
                />
                <line x1="100" y1="110" x2="100" y2="155" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
              </motion.g>

              {/* Core / Abs */}
              <motion.g 
                onMouseEnter={() => setHoveredPart("core")}
                onMouseLeave={() => setHoveredPart(null)}
                onClick={() => startExercise("core")}
                className="cursor-pointer"
                animate={{ z: hoveredPart === "core" ? 35 : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
              >
                <path d="M65,155 Q100,165 135,155 L125,230 Q100,240 75,230 Z" 
                  fill={hoveredPart === "core" ? bodyData.core.color : "rgba(255,255,255,0.05)"} 
                  stroke={hoveredPart === "core" ? "#fff" : "rgba(255,255,255,0.2)"} 
                  strokeWidth="2"
                  style={{ filter: hoveredPart === "core" ? `drop-shadow(0 0 15px ${bodyData.core.color})` : 'none', transition: 'fill 0.3s' }}
                />
                {/* Ab grid lines */}
                <line x1="100" y1="160" x2="100" y2="235" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
                <line x1="70" y1="180" x2="130" y2="180" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
                <line x1="72" y1="205" x2="128" y2="205" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
              </motion.g>

              {/* Arms (Left & Right grouped) */}
              <motion.g 
                onMouseEnter={() => setHoveredPart("arms")}
                onMouseLeave={() => setHoveredPart(null)}
                onClick={() => startExercise("arms")}
                className="cursor-pointer"
                animate={{ z: hoveredPart === "arms" ? 25 : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
              >
                {/* Left Arm */}
                <path d="M35,115 Q20,160 25,210 L45,205 Q50,150 50,115 Z" 
                  fill={hoveredPart === "arms" ? bodyData.arms.color : "rgba(255,255,255,0.06)"} 
                  stroke={hoveredPart === "arms" ? "#fff" : "rgba(255,255,255,0.2)"} 
                  strokeWidth="2"
                  style={{ filter: hoveredPart === "arms" ? `drop-shadow(0 0 15px ${bodyData.arms.color})` : 'none', transition: 'fill 0.3s' }}
                />
                {/* Right Arm */}
                <path d="M165,115 Q180,160 175,210 L155,205 Q150,150 150,115 Z" 
                  fill={hoveredPart === "arms" ? bodyData.arms.color : "rgba(255,255,255,0.06)"} 
                  stroke={hoveredPart === "arms" ? "#fff" : "rgba(255,255,255,0.2)"} 
                  strokeWidth="2"
                  style={{ filter: hoveredPart === "arms" ? `drop-shadow(0 0 15px ${bodyData.arms.color})` : 'none', transition: 'fill 0.3s' }}
                />
              </motion.g>

              {/* Legs */}
              <motion.g 
                onMouseEnter={() => setHoveredPart("legs")}
                onMouseLeave={() => setHoveredPart(null)}
                onClick={() => startExercise("legs")}
                className="cursor-pointer"
                animate={{ z: hoveredPart === "legs" ? 20 : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
              >
                {/* Left Leg */}
                <path d="M75,235 Q60,300 65,360 L95,360 Q95,280 98,240 Z" 
                  fill={hoveredPart === "legs" ? bodyData.legs.color : "rgba(255,255,255,0.07)"} 
                  stroke={hoveredPart === "legs" ? "#fff" : "rgba(255,255,255,0.2)"} 
                  strokeWidth="2"
                  style={{ filter: hoveredPart === "legs" ? `drop-shadow(0 0 15px ${bodyData.legs.color})` : 'none', transition: 'fill 0.3s' }}
                />
                {/* Right Leg */}
                <path d="M125,235 Q140,300 135,360 L105,360 Q105,280 102,240 Z" 
                  fill={hoveredPart === "legs" ? bodyData.legs.color : "rgba(255,255,255,0.07)"} 
                  stroke={hoveredPart === "legs" ? "#fff" : "rgba(255,255,255,0.2)"} 
                  strokeWidth="2"
                  style={{ filter: hoveredPart === "legs" ? `drop-shadow(0 0 15px ${bodyData.legs.color})` : 'none', transition: 'fill 0.3s' }}
                />
              </motion.g>

              {/* Head / Helmet (Non-interactive for now, just aesthetic) */}
              <motion.g animate={{ z: 10 }}>
                <path d="M85,30 Q100,10 115,30 L115,65 Q100,80 85,65 Z" fill="rgba(255,255,255,0.15)" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
                {/* Visor */}
                <path d="M88,45 Q100,55 112,45 L112,50 Q100,60 88,50 Z" fill="#fff" style={{ filter: 'drop-shadow(0 0 5px #fff)' }} />
              </motion.g>
            </svg>
            <div className="mt-8 flex justify-center gap-4">
              <button 
                onClick={() => setShowCustomTargetModal(true)}
                className="px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full flex items-center gap-2 text-fuchsia-400 font-medium transition-colors"
              >
                <Sparkles size={18} /> Generate Custom Target
              </button>
              <button 
                onClick={() => setShowRoutinesMenu(true)}
                className="px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full flex items-center gap-2 text-teal-400 font-medium transition-colors"
              >
                <List size={18} /> My Routines
              </button>
            </div>
            
            {/* Ambient Base Glow */}
            <div className="absolute bottom-[-20px] left-1/2 -translate-x-1/2 w-[200px] h-[20px] bg-white/20 blur-xl rounded-full" />
          </motion.div>
        </div>

        {/* Right Side: Holographic UI Dashboard */}
        <div className="flex-1 w-full md:min-w-[300px] max-w-md flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {hoveredPart ? (
              <motion.div
                key={hoveredPart}
                initial={{ opacity: 0, x: 20, filter: "blur(10px)" }}
                animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, x: -20, filter: "blur(10px)" }}
                transition={{ duration: 0.3 }}
                className="w-full"
              >
                <MagicCard gradientColor={bodyData[hoveredPart].color} gradientOpacity={0.15} className="p-8">
                  <div className="flex items-center gap-4 mb-6">
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10" style={{ boxShadow: `0 0 20px ${bodyData[hoveredPart].color}40` }}>
                      {bodyData[hoveredPart].icon}
                    </div>
                    <h2 className="text-2xl font-bold text-white uppercase tracking-wider">{bodyData[hoveredPart].title}</h2>
                  </div>

                  <div className="space-y-6">
                    <div>
                      <h4 className="text-gray-500 text-xs font-bold uppercase tracking-widest mb-2">Physiology</h4>
                      <p className="text-gray-300 leading-relaxed border-l-2 pl-4" style={{ borderColor: bodyData[hoveredPart].color }}>
                        {bodyData[hoveredPart].description}
                      </p>
                    </div>

                    <div className="bg-white/5 rounded-xl p-4 border border-white/5">
                      <h4 className="text-gray-500 text-xs font-bold uppercase tracking-widest mb-2">Target Diagram</h4>
                      <p className="text-white text-sm font-mono opacity-80">
                        &gt; {bodyData[hoveredPart].diagram}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-white/10">
                      <h4 className="text-gray-500 text-xs font-bold uppercase tracking-widest mb-2">Protocol</h4>
                      <div className="flex items-center justify-between">
                        <span className="text-xl font-bold text-white">{bodyData[hoveredPart].exercise}</span>
                        <span className="px-3 py-1 bg-white/10 rounded-full text-sm font-mono text-white">
                          {Math.floor(bodyData[hoveredPart].duration / 60)} MIN
                        </span>
                      </div>
                    </div>

                    <motion.button 
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => startExercise(hoveredPart)}
                      className="w-full py-4 mt-4 rounded-xl font-bold text-white uppercase tracking-widest transition-all"
                      style={{ 
                        backgroundColor: bodyData[hoveredPart].color, 
                        boxShadow: `0 10px 30px -10px ${bodyData[hoveredPart].color}` 
                      }}
                    >
                      Initiate Protocol
                    </motion.button>
                  </div>
                </MagicCard>
              </motion.div>
            ) : (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="text-center p-12 border border-white/5 border-dashed rounded-3xl bg-white/5 flex flex-col items-center justify-center gap-4"
              >
                <Target className="text-gray-500" size={48} />
                <p className="text-gray-400 font-mono text-sm uppercase tracking-widest">Awaiting target selection...</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Fullscreen Exercise Modal Timer */}
      <AnimatePresence>
        {activeExercise && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
            className="fixed inset-0 z-50 bg-[#050510]/95 backdrop-blur-xl flex flex-col items-center justify-start sm:justify-center p-4 py-14 overflow-y-auto overscroll-contain"
          >
            <button 
              onClick={endExercise}
              aria-label="Close active workout"
              className="fixed top-4 right-4 sm:top-8 sm:right-8 z-20 p-3 sm:p-4 bg-white/10 rounded-full hover:bg-white/20 transition-colors text-white"
            >
              <X size={22} />
            </button>

            <motion.div 
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="text-center w-full max-w-2xl my-auto"
            >
              <div className="mb-6 relative group">
                <AnimatedGuide
                  part={activeExercise as string}
                  color={bodyData[activeExercise].color}
                  exercise={bodyData[activeExercise].exercise}
                  isCardio={isCardioMode}
                />
              </div>
              <button
                onClick={() => toggleSound(activeExercise as string, "binaural", 40)}
                className={`mb-8 px-6 py-2 rounded-full border flex items-center justify-center gap-2 mx-auto transition-all ${
                  playingId === activeExercise 
                    ? "bg-fuchsia-500/20 border-fuchsia-500 text-fuchsia-400" 
                    : "bg-white/5 border-white/10 text-gray-400 hover:text-white"
                }`}
              >
                {playingId === activeExercise ? (
                  <>
                    <Activity size={16} className="animate-pulse" />
                    <span>40Hz Gamma Waves Active</span>
                  </>
                ) : (
                  <>
                    <Play size={16} />
                    <span>Enable Neural Sync</span>
                  </>
                )}
              </button>
              <h2 className="text-5xl md:text-7xl font-bold text-white mb-4 uppercase tracking-tight">
                {bodyData[activeExercise].exercise}
              </h2>
              <p className="text-2xl text-gray-400 mb-6">{bodyData[activeExercise].title} Protocol</p>
              {activePlanTaskId && !activePlanTaskId.startsWith("sensei-rec-") && (
                <div className="mb-10 flex flex-wrap items-center justify-center gap-3">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/15 border border-teal-400/40 text-teal-200 text-xs font-bold uppercase tracking-wider">
                    <Sparkles size={12} />
                    Linked to Today&apos;s Plan
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleTask(activePlanTaskId, true);
                      addXP(50);
                      logActivity(`Completed Synced Sensei Task: ${bodyData[activeExercise].title}`);
                      endExercise();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs transition-colors"
                  >
                    <CheckCircle2 size={14} />
                    <span>Complete &amp; Sync to Plan</span>
                  </button>
                </div>
              )}
              
              <div className="relative inline-flex items-center justify-center">
                <svg className="w-64 h-64 md:w-80 md:h-80 transform -rotate-90">
                  <circle 
                    cx="50%" 
                    cy="50%" 
                    r="45%" 
                    stroke="rgba(255,255,255,0.1)" 
                    strokeWidth="4" 
                    fill="none" 
                  />
                  <motion.circle 
                    cx="50%" 
                    cy="50%" 
                    r="45%" 
                    stroke={bodyData[activeExercise].color} 
                    strokeWidth="8" 
                    fill="none"
                    strokeDasharray="283%" // roughly 2 * pi * r
                    initial={{ strokeDashoffset: "0%" }}
                    animate={{ strokeDashoffset: `${(1 - timeLeft / bodyData[activeExercise].duration) * 283}%` }}
                    transition={{ duration: 1, ease: "linear" }}
                    strokeLinecap="round"
                    style={{ filter: `drop-shadow(0 0 10px ${bodyData[activeExercise].color})` }}
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center">
                  <span className="font-mono text-6xl md:text-8xl font-bold text-white drop-shadow-[0_0_20px_rgba(255,255,255,0.5)] tracking-tighter">
                    {formatTime(timeLeft)}
                  </span>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Custom Target Modal */}
      <AnimatePresence>
        {showCustomTargetModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-lg bg-[#111127] rounded-3xl border border-white/10 p-8 shadow-2xl relative"
            >
              <button 
                onClick={() => setShowCustomTargetModal(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-white transition-colors"
              >
                <X size={24} />
              </button>
              
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 bg-fuchsia-500/20 text-fuchsia-400 rounded-xl">
                  <Sparkles size={24} />
                </div>
                <h2 className="text-2xl font-bold text-white">Custom Target</h2>
              </div>
              
              <p className="text-gray-400 mb-6">
                What do you want to train today? (e.g., &quot;Neck&quot;, &quot;Grip Strength&quot;, &quot;Posture&quot;, &quot;Ankles&quot;)
              </p>
              
              <input
                type="text"
                value={customTargetPrompt}
                onChange={(e) => setCustomTargetPrompt(e.target.value)}
                placeholder="Enter custom muscle group or goal..."
                className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-white placeholder:text-gray-600 focus:outline-none focus:border-fuchsia-500 transition-colors mb-6"
              />
              
              <button
                onClick={handleGenerateCustomTarget}
                disabled={isGeneratingCustomTarget || !customTargetPrompt.trim()}
                className="w-full py-4 rounded-xl font-bold text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed bg-fuchsia-600 hover:bg-fuchsia-500 flex items-center justify-center gap-2"
              >
                {isGeneratingCustomTarget ? <Loader2 size={20} className="animate-spin" /> : <Sparkles size={20} />}
                {isGeneratingCustomTarget ? "Generating Protocol..." : "Generate AI Protocol"}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saved Routines Menu Modal */}
      <AnimatePresence>
        {showRoutinesMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-lg max-h-[80vh] overflow-y-auto bg-[#111127] rounded-3xl border border-white/10 p-8 shadow-2xl relative"
            >
              <button 
                onClick={() => setShowRoutinesMenu(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-white transition-colors"
              >
                <X size={24} />
              </button>
              
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 bg-teal-500/20 text-teal-400 rounded-xl">
                  <List size={24} />
                </div>
                <h2 className="text-2xl font-bold text-white">My Custom Routines</h2>
              </div>
              
              {!user ? (
                <div className="text-center p-8 bg-white/5 rounded-2xl border border-white/10">
                  <p className="text-gray-400 mb-4">Please log in to save and view your custom AI routines.</p>
                </div>
              ) : savedRoutines.length === 0 ? (
                <div className="text-center p-8 bg-white/5 rounded-2xl border border-white/10">
                  <p className="text-gray-400 mb-4">You haven&apos;t generated any custom routines yet.</p>
                </div>
              ) : (
                <div className="space-y-3 mb-6">
                  {savedRoutines.map((routine) => (
                    <div 
                      key={routine.id}
                      onClick={() => launchSavedRoutine(routine)}
                      className="p-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl cursor-pointer transition-colors flex justify-between items-center group"
                    >
                      <div>
                        <h3 className="text-white font-semibold flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: routine.color }} />
                          {routine.title}
                        </h3>
                        <p className="text-sm text-gray-400">{routine.exercise}</p>
                      </div>
                      <Play size={18} className="text-gray-500 group-hover:text-white transition-colors" />
                    </div>
                  ))}
                </div>
              )}

              <button
                onClick={() => { setShowRoutinesMenu(false); setShowCustomTargetModal(true); }}
                className="w-full py-4 mt-4 rounded-xl font-bold text-teal-400 transition-all bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 flex items-center justify-center gap-2"
              >
                <Plus size={20} />
                Create New Routine
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
