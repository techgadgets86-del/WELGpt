"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Play, Pause, RotateCcw, BookOpen, Activity } from "lucide-react";

interface TutorialStep {
  image: string;
  label: string;
  instruction: string;
}

const DEFAULT_FALLBACK_PHOTO =
  "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=800&auto=format&fit=crop&q=80";

function getTutorialSteps(title: string): TutorialStep[] {
  const t = title.toLowerCase();

  if (
    t.includes("push") ||
    t.includes("chest") ||
    t.includes("dip") ||
    t.includes("press") ||
    t.includes("pike") ||
    t.includes("shoulder")
  ) {
    return [
      {
        image:
          "https://images.unsplash.com/photo-1598971639058-fab3c3109a00?w=800&auto=format&fit=crop&q=80",
        label: "Setup & Alignment",
        instruction:
          "Plant hands slightly wider than shoulders, squeeze glutes, and keep a straight neutral line from head to heels.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?w=800&auto=format&fit=crop&q=80",
        label: "Controlled Descent",
        instruction:
          "Inhale and lower smoothly with elbows angled ~45° from your torso — never flaring straight out to the sides.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=800&auto=format&fit=crop&q=80",
        label: "Drive & Reset",
        instruction:
          "Exhale as you press firmly through the palms back to full lockout without shrugging shoulders toward ears.",
      },
    ];
  }

  if (
    t.includes("squat") ||
    t.includes("lunge") ||
    t.includes("leg") ||
    t.includes("strength") ||
    t.includes("lift") ||
    t.includes("deadlift")
  ) {
    return [
      {
        image:
          "https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=800&auto=format&fit=crop&q=80",
        label: "Stance & Brace",
        instruction:
          "Set feet shoulder-width apart with toes slightly turned out, brace your core 360°, and keep chest tall.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?w=800&auto=format&fit=crop&q=80",
        label: "Hinge & Track Knees",
        instruction:
          "Sit hips back and down together while knees track cleanly over your middle toes — keep full foot grounded.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1574680096145-d05b474e2155?w=800&auto=format&fit=crop&q=80",
        label: "Drive Through Mid-Foot",
        instruction:
          "Pause briefly at depth with tension, then drive vertically through mid-foot and finish with hips stacked tall.",
      },
    ];
  }

  if (
    t.includes("yoga") ||
    t.includes("stretch") ||
    t.includes("mobility") ||
    t.includes("posture") ||
    t.includes("cobra") ||
    t.includes("core") ||
    t.includes("plank") ||
    t.includes("abs") ||
    t.includes("hollow")
  ) {
    return [
      {
        image:
          "https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=800&auto=format&fit=crop&q=80",
        label: "Neutral Spine Setup",
        instruction:
          "Lengthen through the crown of your head, soften the jaw, and gently tuck your pelvis to avoid arching the lower back.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1599901860904-17e6ed7083a0?w=800&auto=format&fit=crop&q=80",
        label: "Hold With Tension",
        instruction:
          "Engage deep abdominal bracing and breathe slowly through your nose without holding your breath or rushing reps.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=800&auto=format&fit=crop&q=80",
        label: "Release & Reset",
        instruction:
          "Ease out of the position smoothly, shake off unnecessary tension, and rest 20–30 seconds before the next set.",
      },
    ];
  }

  if (
    t.includes("run") ||
    t.includes("cardio") ||
    t.includes("walk") ||
    t.includes("sprint") ||
    t.includes("hiit") ||
    t.includes("jog") ||
    t.includes("jump") ||
    t.includes("rope") ||
    t.includes("skip")
  ) {
    return [
      {
        image:
          "https://images.unsplash.com/photo-1538805060514-97d9cc17730c?w=800&auto=format&fit=crop&q=80",
        label: "Posture & Warm-Up",
        instruction:
          "Stand tall with a slight forward lean from the ankles, relaxed shoulders down, and light mid-foot landings.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=800&auto=format&fit=crop&q=80",
        label: "Rhythm & Arm Drive",
        instruction:
          "Swing elbows straight front-to-back near 90° and maintain a steady cadence aligned with your target effort zone.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1486218119243-13883505764c?w=800&auto=format&fit=crop&q=80",
        label: "Breath & Cool-Down",
        instruction:
          "Use steady nasal breathing for Zone 2 pacing, then finish with 2–3 minutes of easy walking to lower heart rate.",
      },
    ];
  }

  if (
    t.includes("meditat") ||
    t.includes("mindful") ||
    t.includes("breath") ||
    t.includes("nsdr") ||
    t.includes("relax") ||
    t.includes("sunset") ||
    t.includes("sunlight")
  ) {
    return [
      {
        image:
          "https://images.unsplash.com/photo-1508672019048-805c876b67e2?w=800&auto=format&fit=crop&q=80",
        label: "Settle Your Environment",
        instruction:
          "Sit upright or lie flat with phone silenced. Relax your brow, unclench your jaw, and drop your shoulders.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1528319725582-ddc096101511?w=800&auto=format&fit=crop&q=80",
        label: "Steady Breath Cadence",
        instruction:
          "Inhale gently through your nose for 4 seconds, pause softly, and exhale slowly for 6–8 seconds to calm arousal.",
      },
      {
        image:
          "https://images.unsplash.com/photo-1506126613408-eca07ce68773?w=800&auto=format&fit=crop&q=80",
        label: "Return With Clarity",
        instruction:
          "Before standing up, take one quiet physiological sigh and choose the single next task you will execute.",
      },
    ];
  }

  return [
    {
      image:
        "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=800&auto=format&fit=crop&q=80",
      label: "Prepare & Brace",
      instruction:
        "Assume the starting stance cleanly with shoulders packed down, neutral spine, and steady core engagement.",
    },
    {
      image:
        "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=800&auto=format&fit=crop&q=80",
      label: "Controlled Execution",
      instruction:
        "Move through your full pain-free range of motion with smooth tempo and controlled nasal or exhale-on-effort breathing.",
    },
    {
      image:
        "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=800&auto=format&fit=crop&q=80",
      label: "Reset & Recover",
      instruction:
        "Pause briefly at peak tension, reset your posture before every rep, and stay consistent with form over speed.",
    },
  ];
}

export default function TimerModal({
  isOpen,
  onClose,
  task,
}: {
  isOpen: boolean;
  onClose: () => void;
  task: { title: string; desc: string } | null;
}) {
  const [timeLeft, setTimeLeft] = useState(300); // 5 minutes default
  const [isActive, setIsActive] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isActive && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (timeLeft === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsActive(false);
    }
    return () => clearInterval(interval);
  }, [isActive, timeLeft]);

  if (!isOpen || !task) return null;

  const tutorialSteps = getTutorialSteps(task.title);
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;

  const toggleTimer = () => setIsActive(!isActive);
  const resetTimer = () => {
    setIsActive(false);
    setTimeLeft(300);
  };
  const addTime = (secondsToAdd: number) => setTimeLeft((prev) => Math.max(0, prev + secondsToAdd));

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-8">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/80 backdrop-blur-md"
        />

        <motion.div
          initial={{ scale: 0.95, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 20 }}
          className="relative w-full max-w-2xl bg-[#0f0f23] border border-white/10 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl z-10 max-h-[95vh] sm:max-h-[90vh] overflow-y-auto"
        >
          {/* Header */}
          <div className="p-4 sm:p-6 border-b border-white/5 flex items-start justify-between bg-white/[0.02]">
            <div className="pr-4">
              <h2 className="text-xl sm:text-2xl font-bold text-white mb-1 leading-tight">
                {task.title}
              </h2>
              <p className="text-xs sm:text-sm text-gray-400 line-clamp-2 sm:line-clamp-none">
                {task.desc}
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close timer modal"
              className="p-2 shrink-0 bg-white/5 hover:bg-white/10 rounded-full transition-colors text-white"
            >
              <X size={20} />
            </button>
          </div>

          <div className="p-4 sm:p-6 md:p-8">
            {!showTutorial ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center py-2 sm:py-4"
              >
                {/* Custom Timer UI */}
                <div className="relative mb-8 sm:mb-10 w-48 h-48 sm:w-64 sm:h-64 rounded-full border-4 border-white/5 flex items-center justify-center shadow-[inset_0_0_50px_rgba(0,0,0,0.5)] bg-[#0a0a18]">
                  <div className="absolute inset-0 rounded-full border-4 border-fuchsia-500/20" />
                  <svg viewBox="0 0 256 256" className="absolute inset-0 w-full h-full -rotate-90">
                    <circle
                      cx="128"
                      cy="128"
                      r="124"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="8"
                      className="text-fuchsia-500 transition-all duration-1000 ease-linear"
                      strokeDasharray={2 * Math.PI * 124}
                      strokeDashoffset={2 * Math.PI * 124 * (1 - timeLeft / 300)}
                    />
                  </svg>
                  <div className="text-center z-10">
                    <div className="text-5xl sm:text-6xl font-mono font-black text-white tracking-tighter shadow-fuchsia-500/50 drop-shadow-[0_0_15px_rgba(217,70,239,0.5)]">
                      {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
                    </div>
                    <p className="text-fuchsia-400 font-medium uppercase tracking-widest text-[10px] sm:text-xs mt-1 sm:mt-2 opacity-80">
                      Remaining
                    </p>
                  </div>
                </div>

                {/* Controls */}
                <div className="flex items-center gap-3 sm:gap-4 mb-6 sm:mb-8">
                  <button
                    onClick={() => addTime(-60)}
                    className="px-3 sm:px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium text-xs sm:text-sm transition-colors border border-white/10"
                  >
                    -1 Min
                  </button>
                  <button
                    onClick={toggleTimer}
                    aria-label={isActive ? "Pause timer" : "Start timer"}
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center text-white transition-all shadow-lg ${
                      isActive
                        ? "bg-rose-500 hover:bg-rose-400 shadow-rose-500/30"
                        : "bg-fuchsia-600 hover:bg-fuchsia-500 shadow-fuchsia-600/30"
                    } transform hover:scale-105`}
                  >
                    {isActive ? (
                      <Pause size={24} className="fill-current" />
                    ) : (
                      <Play size={24} className="fill-current ml-1" />
                    )}
                  </button>
                  <button
                    onClick={resetTimer}
                    aria-label="Reset timer"
                    className="w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center bg-white/5 hover:bg-white/10 text-white transition-colors border border-white/10"
                  >
                    <RotateCcw size={16} className="sm:w-[18px] sm:h-[18px]" />
                  </button>
                  <button
                    onClick={() => addTime(60)}
                    className="px-3 sm:px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium text-xs sm:text-sm transition-colors border border-white/10"
                  >
                    +1 Min
                  </button>
                </div>

                <div className="w-full h-px bg-gradient-to-r from-transparent via-white/10 to-transparent my-4 sm:my-6" />

                <button
                  onClick={() => setShowTutorial(true)}
                  className="w-full py-3 sm:py-4 px-4 sm:px-6 rounded-xl sm:rounded-2xl bg-gradient-to-r from-indigo-500/20 to-fuchsia-500/20 hover:from-indigo-500/30 hover:to-fuchsia-500/30 border border-fuchsia-500/30 text-white font-bold flex items-center justify-center gap-2 sm:gap-3 transition-all group text-sm sm:text-base"
                >
                  <BookOpen
                    size={18}
                    className="text-fuchsia-400 group-hover:scale-110 transition-transform sm:w-5 sm:h-5"
                  />
                  Step-by-Step Form Tutorial
                </button>
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex flex-col"
              >
                <button
                  onClick={() => setShowTutorial(false)}
                  className="mb-6 flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors w-fit"
                >
                  ← Back to Timer
                </button>

                <div className="flex items-center gap-3 mb-6">
                  <Activity className="text-fuchsia-400" size={24} />
                  <div>
                    <h3 className="text-xl font-bold text-white leading-tight">
                      Form &amp; Execution Tutorial
                    </h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      Real athletic photography paired with coaching cues.
                    </p>
                  </div>
                </div>

                <div className="space-y-4 sm:space-y-6">
                  {tutorialSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="bg-black/30 rounded-xl sm:rounded-2xl p-2 sm:p-4 border border-white/5 relative overflow-hidden group"
                    >
                      <div className="absolute top-3 left-3 sm:top-5 sm:left-5 z-10 inline-flex items-center gap-2 pr-3 pl-1 py-1 rounded-full bg-black/75 border border-white/15 backdrop-blur-sm">
                        <span className="w-6 h-6 rounded-full bg-fuchsia-600 text-xs flex items-center justify-center font-bold text-white shadow-lg">
                          {idx + 1}
                        </span>
                        <span className="text-[11px] font-semibold text-white tracking-wide uppercase">
                          {step.label}
                        </span>
                      </div>
                      <div className="aspect-video relative rounded-xl overflow-hidden bg-[#0a0a1a]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={step.image}
                          alt={`${task.title} — ${step.label}`}
                          loading="lazy"
                          className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity duration-500"
                          onError={(e) => {
                            if (e.currentTarget.src !== DEFAULT_FALLBACK_PHOTO) {
                              e.currentTarget.src = DEFAULT_FALLBACK_PHOTO;
                            }
                          }}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a1a] via-[#0a0a1a]/35 to-transparent" />
                        <div className="absolute bottom-3 sm:bottom-4 left-3 sm:left-4 right-3 sm:right-4">
                          <p className="text-white font-medium text-xs sm:text-sm md:text-base drop-shadow-md leading-snug">
                            {step.instruction}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
