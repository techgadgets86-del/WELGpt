"use client";

import { useEffect, useMemo, useState } from "react";

export interface AnimatedGuideProps {
  part: string;
  color: string;
  exercise?: string;
  isCardio?: boolean;
}

type MovementKind =
  | "pushup"
  | "squat"
  | "hollow_hold"
  | "chinup"
  | "pike_pushup"
  | "jog"
  | "mountain_climber"
  | "jump_rope"
  | "sprint"
  | "mobility";

interface Pt {
  x: number;
  y: number;
}

interface Pose {
  head: Pt;
  neck: Pt;
  shoulder: Pt;
  hip: Pt;
  armBack: [Pt, Pt, Pt]; // shoulder, elbow, hand
  armFront: [Pt, Pt, Pt];
  legBack: [Pt, Pt, Pt]; // hip, knee, ankle
  legFront: [Pt, Pt, Pt];
  footBack: Pt;
  footFront: Pt;
  cue: string;
  apparatus?: "decline_box" | "pullup_bar" | "mat" | "rope" | "ground_scroll" | "sprint_scroll";
  ropePhase?: number;
  scrollX?: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothCycle(t: number): number {
  return 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
}

/**
 * Fixed-bone-length 2D two-bone inverse kinematics solver (SVG coords: +x right, +y down).
 * Guarantees limbs never stretch, collapse, or invert unnaturally.
 */
function solveTwoBoneIK(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  l1: number,
  l2: number,
  bendDir: 1 | -1
): Pt {
  const dx = bx - ax;
  const dy = by - ay;
  const minDist = Math.abs(l1 - l2) + 0.05;
  const maxDist = l1 + l2 - 0.05;
  const d = clamp(Math.hypot(dx, dy), minDist, maxDist);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const angleA = Math.acos(cosA);
  const base = Math.atan2(dy, dx);
  const theta = base + bendDir * angleA;
  return {
    x: ax + Math.cos(theta) * l1,
    y: ay + Math.sin(theta) * l1,
  };
}

function polar(origin: Pt, len: number, deg: number): Pt {
  const rad = (deg * Math.PI) / 180;
  return {
    x: origin.x + Math.cos(rad) * len,
    y: origin.y + Math.sin(rad) * len,
  };
}

function resolveMovement(part: string, exercise?: string, isCardio?: boolean): MovementKind {
  const txt = (exercise || "").toLowerCase();

  if (txt.includes("mountain") || txt.includes("burpee") || txt.includes("climber")) {
    return "mountain_climber";
  }
  if (txt.includes("jump rope") || txt.includes("skip")) return "jump_rope";
  if (txt.includes("sprint")) return "sprint";
  if (txt.includes("walk") || txt.includes("jog") || txt.includes("run") || txt.includes("zone 2")) {
    return "jog";
  }
  if (txt.includes("pike") || txt.includes("handstand")) return "pike_pushup";
  if (txt.includes("push") || txt.includes("dip") || txt.includes("chest") || txt.includes("pec")) {
    return "pushup";
  }
  if (txt.includes("chin") || txt.includes("pull") || txt.includes("hang") || txt.includes("bicep")) {
    return "chinup";
  }
  if (txt.includes("hollow") || txt.includes("l-sit") || txt.includes("plank") || txt.includes("ab") || txt.includes("core")) {
    return "hollow_hold";
  }
  if (txt.includes("squat") || txt.includes("lunge") || txt.includes("leg") || txt.includes("calf") || txt.includes("glute")) {
    return "squat";
  }
  if (txt.includes("stretch") || txt.includes("mobility") || txt.includes("posture") || txt.includes("neck") || txt.includes("flex") || txt.includes("spine")) {
    return "mobility";
  }

  if (isCardio) {
    if (part === "core") return "mountain_climber";
    if (part === "arms") return "jump_rope";
    if (part === "shoulders") return "sprint";
    return "jog";
  }

  switch (part) {
    case "chest":
      return "pushup";
    case "core":
      return "hollow_hold";
    case "arms":
      return "chinup";
    case "legs":
      return "squat";
    case "shoulders":
      return "pike_pushup";
    default:
      return "mobility";
  }
}

const MOVEMENT_META: Record<MovementKind, { label: string; periodSec: number }> = {
  pushup: { label: "DECLINE PUSH-UP", periodSec: 2.6 },
  squat: { label: "SIDE-PROFILE SQUAT", periodSec: 2.8 },
  hollow_hold: { label: "HOLLOW BODY HOLD", periodSec: 3.4 },
  chinup: { label: "CHIN-UP HOLD", periodSec: 3.0 },
  pike_pushup: { label: "PIKE PUSH-UP", periodSec: 2.8 },
  jog: { label: "ZONE 2 JOG", periodSec: 1.05 },
  mountain_climber: { label: "MOUNTAIN CLIMBERS", periodSec: 1.2 },
  jump_rope: { label: "JUMP ROPE", periodSec: 0.72 },
  sprint: { label: "HIGH-INTENSITY SPRINT", periodSec: 0.68 },
  mobility: { label: "POSTURE REACH", periodSec: 3.6 },
};

const FLOOR_Y = 136;

function computePose(kind: MovementKind, phase: number): Pose {
  const c = smoothCycle(phase); // 0 -> 1 -> 0 smoothly
  const goingDown = phase < 0.5;

  if (kind === "squat") {
    // Textbook side-profile squat facing right; feet stay locked at floor
    const footFront: Pt = { x: 122, y: FLOOR_Y };
    const footBack: Pt = { x: 112, y: FLOOR_Y };
    const ankleF: Pt = { x: footFront.x - 4, y: FLOOR_Y - 3 };
    const ankleB: Pt = { x: footBack.x - 4, y: FLOOR_Y - 3 };

    const hip: Pt = { x: lerp(114, 86, c), y: lerp(80, 114, c) };
    const torsoDeg = lerp(-84, -56, c); // slight forward lean as hips sit back
    const shoulder = polar(hip, 40, torsoDeg);
    const neck = polar(shoulder, 7, torsoDeg - 4);
    const head = polar(neck, 9, torsoDeg + 2);

    // bendDir = -1 bends knees forward (right, +x)
    const kneeF = solveTwoBoneIK(hip.x, hip.y, ankleF.x, ankleF.y, 28, 28, -1);
    const kneeB = solveTwoBoneIK(hip.x, hip.y, ankleB.x, ankleB.y, 28, 28, -1);

    // Arms counterbalance forward cleanly
    const armDeg = lerp(80, 6, c);
    const elbowF = polar(shoulder, 20, armDeg);
    const handF = polar(elbowF, 18, lerp(65, -4, c));
    const elbowB = polar(shoulder, 20, armDeg - 8);
    const handB = polar(elbowB, 18, lerp(58, -10, c));

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: [shoulder, elbowB, handB],
      armFront: [shoulder, elbowF, handF],
      legBack: [hip, kneeB, ankleB],
      legFront: [hip, kneeF, ankleF],
      footBack: { x: footBack.x + 8, y: FLOOR_Y },
      footFront: { x: footFront.x + 8, y: FLOOR_Y },
      cue: c < 0.1 ? "STAND TALL" : c > 0.88 ? "BOTTOM HOLD" : goingDown ? "LOWER" : "DRIVE UP",
    };
  }

  if (kind === "pushup") {
    // Decline push-up facing right: feet on elevated bench (left), hands planted on floor (right)
    // Chest stays clearly ABOVE the floor line at bottom depth — zero clipping!
    const ankle: Pt = { x: 50, y: 98 };
    const foot: Pt = { x: 42, y: 105 };
    const handF: Pt = { x: 162, y: FLOOR_Y - 2 };
    const handB: Pt = { x: 156, y: FLOOR_Y - 2 };

    // Rigid straight plank pivoting around ankle from lockout (-6°) to chest-low (+9°)
    const bodyAngle = lerp(-6, 9, c);
    const hip = polar(ankle, 52, bodyAngle);
    const shoulder = polar(hip, 48, bodyAngle);
    const neck = polar(shoulder, 7, bodyAngle - 6);
    const head = polar(neck, 9, bodyAngle - 10);

    // bendDir = +1 bends elbows backward/left cleanly above floor
    const elbowF = solveTwoBoneIK(shoulder.x, shoulder.y, handF.x, handF.y, 24, 24, 1);
    const elbowB = solveTwoBoneIK(shoulder.x, shoulder.y, handB.x, handB.y, 24, 24, 1);

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: [shoulder, elbowB, handB],
      armFront: [shoulder, elbowF, handF],
      legBack: [hip, lerpPt(ankle, hip, 0.5), ankle],
      legFront: [hip, lerpPt(ankle, hip, 0.5), ankle],
      footBack: foot,
      footFront: foot,
      apparatus: "decline_box",
      cue: c > 0.85 ? "CHEST LOW" : c < 0.12 ? "LOCKOUT" : goingDown ? "LOWER" : "PRESS UP",
    };
  }

  if (kind === "pike_pushup") {
    // Inverted-V pike push-up facing right: feet left, hips high, hands right
    const foot: Pt = { x: 64, y: FLOOR_Y };
    const ankle: Pt = { x: 68, y: FLOOR_Y - 3 };
    const handF: Pt = { x: 166, y: FLOOR_Y - 2 };
    const handB: Pt = { x: 158, y: FLOOR_Y - 2 };

    const hip: Pt = { x: lerp(110, 113, c), y: lerp(50, 56, c) };
    const knee = solveTwoBoneIK(hip.x, hip.y, ankle.x, ankle.y, 47, 47, -1);

    const shoulder: Pt = { x: lerp(150, 162, c), y: lerp(84, 108, c) };
    const neck = polar(shoulder, 7, lerp(52, 34, c));
    const head = polar(neck, 9, lerp(44, 18, c));

    const elbowF = solveTwoBoneIK(shoulder.x, shoulder.y, handF.x, handF.y, 26, 26, 1);
    const elbowB = solveTwoBoneIK(shoulder.x, shoulder.y, handB.x, handB.y, 26, 26, 1);

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: [shoulder, elbowB, handB],
      armFront: [shoulder, elbowF, handF],
      legBack: [hip, knee, ankle],
      legFront: [hip, knee, ankle],
      footBack: foot,
      footFront: foot,
      cue: c > 0.85 ? "DIP & HOLD" : c < 0.12 ? "HIPS HIGH" : goingDown ? "DIP IN" : "PRESS BACK",
    };
  }

  if (kind === "chinup") {
    // Side-profile chin-up hold on overhead pull-up bar
    const barY = 26;
    const handF: Pt = { x: 122, y: barY };
    const handB: Pt = { x: 118, y: barY };

    const shoulderY = lerp(74, 34, c);
    const shoulder: Pt = { x: 116, y: shoulderY };
    const neck: Pt = { x: 117, y: shoulderY - 7 };
    const head: Pt = { x: 118, y: shoulderY - 17 };
    const hip: Pt = { x: 115, y: shoulderY + 38 };

    // Elbows pull cleanly downward & forward
    const elbowF = solveTwoBoneIK(shoulder.x, shoulder.y, handF.x, handF.y, 21, 21, 1);
    const elbowB = solveTwoBoneIK(shoulder.x, shoulder.y, handB.x, handB.y, 21, 21, 1);

    const knee: Pt = { x: hip.x - 4, y: hip.y + 24 };
    const ankle: Pt = { x: knee.x - 10, y: knee.y + 20 };

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: [shoulder, elbowB, handB],
      armFront: [shoulder, elbowF, handF],
      legBack: [hip, { x: knee.x - 3, y: knee.y }, { x: ankle.x - 3, y: ankle.y }],
      legFront: [hip, knee, ankle],
      footBack: { x: ankle.x + 4, y: ankle.y + 2 },
      footFront: { x: ankle.x + 7, y: ankle.y + 2 },
      apparatus: "pullup_bar",
      cue: c > 0.8 ? "CHIN OVER BAR" : c < 0.15 ? "DEAD HANG" : goingDown ? "PULL UP" : "CONTROL DOWN",
    };
  }

  if (kind === "hollow_hold") {
    // Supine hollow body hold on floor mat — head right, feet left, lower back glued to mat
    const breathe = lerp(0, 1, c);
    const hip: Pt = { x: 116, y: FLOOR_Y - 6 };
    const torsoDeg = lerp(-24, -18, breathe);
    const shoulder = polar(hip, 42, torsoDeg);
    const neck = polar(shoulder, 8, torsoDeg - 16);
    const head = polar(neck, 10, torsoDeg - 18);

    // Arms lifted cleanly forward-overhead (separated from head circle)
    const elbowF = polar(shoulder, 21, lerp(-12, -5, breathe));
    const handF = polar(elbowF, 18, lerp(-8, -2, breathe));
    const elbowB = polar(shoulder, 21, lerp(-44, -36, breathe));
    const handB = polar(elbowB, 18, lerp(-40, -32, breathe));

    // Straight legs hovered cleanly above mat (extending left-up)
    const legDeg = lerp(206, 198, breathe);
    const knee = polar(hip, 29, legDeg);
    const ankle = polar(knee, 28, legDeg - 2);
    const foot: Pt = polar(ankle, 7, legDeg - 70);

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: [shoulder, elbowB, handB],
      armFront: [shoulder, elbowF, handF],
      legBack: [hip, { x: knee.x, y: knee.y - 2 }, { x: ankle.x, y: ankle.y - 2 }],
      legFront: [hip, knee, ankle],
      footBack: { x: foot.x, y: foot.y - 2 },
      footFront: foot,
      apparatus: "mat",
      cue: "BRACE LOWER BACK",
    };
  }

  if (kind === "mountain_climber") {
    // High plank facing right; knees alternate driving forward toward chest cleanly
    const handF: Pt = { x: 168, y: FLOOR_Y - 2 };
    const handB: Pt = { x: 160, y: FLOOR_Y - 2 };
    const shoulder: Pt = { x: 158, y: 84 };
    const hip: Pt = { x: 108, y: 92 };
    const neck = polar(shoulder, 7, -10);
    const head = polar(neck, 9, -6);

    const elbowF = solveTwoBoneIK(shoulder.x, shoulder.y, handF.x, handF.y, 26, 26, 1);
    const elbowB = solveTwoBoneIK(shoulder.x, shoulder.y, handB.x, handB.y, 26, 26, 1);

    const driveA = smoothCycle(phase);
    const driveB = smoothCycle((phase + 0.5) % 1);

    const legPose = (drive: number): [Pt, Pt, Pt, Pt] => {
      // Extended back on floor -> knee drives toward chest
      const ankleBack: Pt = { x: 52, y: FLOOR_Y - 3 };
      const kneeBack: Pt = lerpPt(hip, ankleBack, 0.52);
      const kneeDrive: Pt = { x: 140, y: 112 };
      const ankleDrive: Pt = { x: 122, y: 126 };
      const knee = lerpPt(kneeBack, kneeDrive, drive);
      const ankle = lerpPt(ankleBack, ankleDrive, drive);
      const foot = { x: ankle.x - 4, y: Math.min(FLOOR_Y, ankle.y + 5) };
      return [hip, knee, ankle, foot];
    };

    const legF = legPose(driveA);
    const legB = legPose(driveB);

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: [shoulder, elbowB, handB],
      armFront: [shoulder, elbowF, handF],
      legBack: [legB[0], legB[1], legB[2]],
      legFront: [legF[0], legF[1], legF[2]],
      footBack: legB[3],
      footFront: legF[3],
      cue: "DRIVE KNEES • FLAT BACK",
    };
  }

  if (kind === "jump_rope") {
    // Upright athletic hop synchronized with elliptical rope arc
    const hop = Math.sin(phase * Math.PI * 2) > 0 ? Math.sin(phase * Math.PI * 2) : 0;
    const lift = hop * 13;
    const hip: Pt = { x: 120, y: 82 - lift };
    const shoulder: Pt = { x: 120, y: 46 - lift };
    const neck: Pt = { x: 120, y: 39 - lift };
    const head: Pt = { x: 121, y: 29 - lift };

    const kneeBend = (1 - hop) * 6;
    const kneeF: Pt = { x: 124 + kneeBend * 0.6, y: 106 - lift + kneeBend * 0.4 };
    const ankleF: Pt = { x: 121, y: FLOOR_Y - 3 - lift };
    const kneeB: Pt = { x: 118 + kneeBend * 0.5, y: 106 - lift + kneeBend * 0.4 };
    const ankleB: Pt = { x: 115, y: FLOOR_Y - 3 - lift };

    const wristOsc = Math.sin(phase * Math.PI * 2) * 3;
    const elbowF: Pt = { x: 114, y: 66 - lift };
    const handF: Pt = { x: 132, y: 74 - lift + wristOsc };
    const elbowB: Pt = { x: 110, y: 65 - lift };
    const handB: Pt = { x: 126, y: 73 - lift - wristOsc };

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: [shoulder, elbowB, handB],
      armFront: [shoulder, elbowF, handF],
      legBack: [hip, kneeB, ankleB],
      legFront: [hip, kneeF, ankleF],
      footBack: { x: ankleB.x + 8, y: ankleB.y + 3 },
      footFront: { x: ankleF.x + 8, y: ankleF.y + 3 },
      apparatus: "rope",
      ropePhase: phase,
      cue: hop > 0.35 ? "LIGHT LANDING" : "SOFT KNEES",
    };
  }

  if (kind === "jog" || kind === "sprint") {
    const isSprint = kind === "sprint";
    const theta = phase * Math.PI * 2;
    const bounce = Math.abs(Math.cos(theta)) * (isSprint ? 9 : 5);
    const leanDeg = isSprint ? -68 : -80;

    const hip: Pt = { x: 120, y: 78 - bounce };
    const shoulder = polar(hip, 38, leanDeg);
    const neck = polar(shoulder, 7, leanDeg + 2);
    const head = polar(neck, 9, leanDeg + 6);

    const buildRunLeg = (offset: number): [Pt, Pt, Pt, Pt] => {
      const a = theta + offset;
      const swing = Math.sin(a);
      const tuck = Math.max(0, Math.cos(a));
      const thighDeg = 90 - swing * (isSprint ? 52 : 34);
      const knee = polar(hip, 27, thighDeg);
      const shinBend = (isSprint ? 68 : 44) * tuck + (swing > 0 ? 12 : 24);
      const ankle = polar(knee, 27, thighDeg + shinBend);
      const clampedAnkle = { x: ankle.x, y: Math.min(FLOOR_Y - 3, ankle.y) };
      const foot = { x: clampedAnkle.x + 8, y: clampedAnkle.y + 3 };
      return [hip, knee, clampedAnkle, foot];
    };

    const buildRunArm = (offset: number): [Pt, Pt, Pt] => {
      const a = theta + offset;
      const swing = Math.sin(a);
      const upperDeg = 90 - swing * (isSprint ? 56 : 36);
      const elbow = polar(shoulder, 18, upperDeg);
      const hand = polar(elbow, 16, upperDeg - (isSprint ? 88 : 82));
      return [shoulder, elbow, hand];
    };

    const legF = buildRunLeg(0);
    const legB = buildRunLeg(Math.PI);
    const armF = buildRunArm(Math.PI); // opposite arm & leg
    const armB = buildRunArm(0);

    return {
      head,
      neck,
      shoulder,
      hip,
      armBack: armB,
      armFront: armF,
      legBack: [legB[0], legB[1], legB[2]],
      legFront: [legF[0], legF[1], legF[2]],
      footBack: legB[3],
      footFront: legF[3],
      apparatus: isSprint ? "sprint_scroll" : "ground_scroll",
      scrollX: (phase * 48) % 48,
      cue: isSprint ? "DRIVE ARMS & KNEES" : "STEADY CADENCE",
    };
  }

  // Fallback: upright posture & thoracic overhead reach
  const hip: Pt = { x: 120, y: 80 };
  const sway = lerp(0, 6, c);
  const torsoDeg = lerp(-90, -82, c);
  const shoulder = polar(hip, 40, torsoDeg);
  const neck = polar(shoulder, 7, torsoDeg);
  const head = polar(neck, 9, torsoDeg + 4);

  const armDeg = lerp(86, -86, c);
  const elbowF = polar(shoulder, 19, armDeg);
  const handF = polar(elbowF, 18, armDeg - sway);
  const elbowB = polar(shoulder, 19, armDeg + 8);
  const handB = polar(elbowB, 18, armDeg + 6);

  return {
    head,
    neck,
    shoulder,
    hip,
    armBack: [shoulder, elbowB, handB],
    armFront: [shoulder, elbowF, handF],
    legBack: [hip, { x: 118, y: 108 }, { x: 117, y: FLOOR_Y - 3 }],
    legFront: [hip, { x: 122, y: 108 }, { x: 121, y: FLOOR_Y - 3 }],
    footBack: { x: 126, y: FLOOR_Y },
    footFront: { x: 130, y: FLOOR_Y },
    cue: goingDown ? "REACH TALL" : "LOWER & RELAX",
  };
}

function lerpPt(a: Pt, b: Pt, t: number): Pt {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function Limb({
  pts,
  stroke,
  width = 5,
  opacity = 1,
  foot,
}: {
  pts: [Pt, Pt, Pt];
  stroke: string;
  width?: number;
  opacity?: number;
  foot?: Pt;
}) {
  const [a, b, c] = pts;
  const d = foot
    ? `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)} L ${c.x.toFixed(1)} ${c.y.toFixed(1)} L ${foot.x.toFixed(1)} ${foot.y.toFixed(1)}`
    : `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)} L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
  return (
    <g opacity={opacity}>
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={b.x} cy={b.y} r={width * 0.48} fill={stroke} />
    </g>
  );
}

export default function AnimatedGuide({
  part,
  color,
  exercise,
  isCardio,
}: AnimatedGuideProps) {
  const movement = useMemo(
    () => resolveMovement(part, exercise, isCardio),
    [part, exercise, isCardio]
  );
  const meta = MOVEMENT_META[movement];
  const [phase, setPhase] = useState(0.2);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let rafId = 0;
    const start = performance.now();
    const periodMs = meta.periodSec * 1000;

    const tick = (now: number) => {
      setPhase(((now - start) % periodMs) / periodMs);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [meta.periodSec, movement]);

  const pose = computePose(movement, phase);

  // Jump rope elliptical path — bold, unmistakable full-body vertical arc
  const ropeSvg = (() => {
    if (pose.apparatus !== "rope") return null;
    const rp = pose.ropePhase ?? 0;
    const sinR = Math.sin(rp * Math.PI * 2);
    const cosR = Math.cos(rp * Math.PI * 2);
    // Arc sweeps widely from behind feet -> high overhead -> in front -> under feet
    const reachX = 56 * Math.abs(sinR) + 18;
    const dirX = sinR >= 0 ? 1 : -1;
    const apexY = 8 + (0.5 - 0.5 * cosR) * 130;
    const hL = pose.armBack[2];
    const hR = pose.armFront[2];
    const cx = 120 + dirX * reachX;
    const behind = sinR < 0;
    return (
      <path
        d={`M ${hL.x.toFixed(1)} ${hL.y.toFixed(1)} C ${(cx - 6).toFixed(1)} ${apexY.toFixed(1)}, ${(cx + 6).toFixed(1)} ${apexY.toFixed(1)}, ${hR.x.toFixed(1)} ${hR.y.toFixed(1)}`}
        fill="none"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="2.2"
        strokeDasharray={behind ? "4 3" : undefined}
        strokeLinecap="round"
      />
    );
  })();

  return (
    <div className="relative w-72 sm:w-80 h-52 mx-auto bg-[#0b0b1f]/90 rounded-2xl border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden select-none">
      {/* Header labels */}
      <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2 pointer-events-none z-10">
        <span className="font-mono text-[9.5px] font-semibold tracking-wider text-gray-400 uppercase truncate">
          FORM // {meta.label}
        </span>
        <span
          className="font-mono text-[9px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full border shrink-0"
          style={{
            color,
            borderColor: `${color}55`,
            backgroundColor: `${color}18`,
          }}
        >
          {pose.cue}
        </span>
      </div>

      {/* Subtle ambient glow behind figure */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(50% 45% at 50% 60%, ${color}18 0%, transparent 72%)`,
        }}
      />

      <svg
        viewBox="0 0 240 160"
        className="w-full h-full block"
        role="img"
        aria-label={`${meta.label} side-profile form demonstration`}
      >
        {/* Floor line */}
        <line
          x1="18"
          y1={FLOOR_Y + 2}
          x2="222"
          y2={FLOOR_Y + 2}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Scrolling ground ticks for running / sprinting */}
        {(pose.apparatus === "ground_scroll" || pose.apparatus === "sprint_scroll") && (
          <g stroke="rgba(255,255,255,0.25)" strokeWidth="1.8" strokeLinecap="round">
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const x = 224 - ((i * 40 + (pose.scrollX ?? 0) * 1.65) % 210);
              return <line key={i} x1={x} y1={FLOOR_Y + 7} x2={x - 10} y2={FLOOR_Y + 7} />;
            })}
            {pose.apparatus === "sprint_scroll" && (
              <g stroke={color} strokeOpacity="0.45" strokeWidth="1.5">
                <line x1="48" y1="54" x2="72" y2="54" />
                <line x1="36" y1="68" x2="64" y2="68" />
                <line x1="52" y1="82" x2="74" y2="82" />
              </g>
            )}
          </g>
        )}

        {/* Decline bench box for decline push-ups */}
        {pose.apparatus === "decline_box" && (
          <rect
            x="22"
            y="102"
            width="40"
            height={FLOOR_Y + 2 - 102}
            rx="4"
            fill="rgba(255,255,255,0.08)"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1.6"
          />
        )}

        {/* Floor exercise mat for hollow hold */}
        {pose.apparatus === "mat" && (
          <rect
            x="38"
            y={FLOOR_Y - 1}
            width="164"
            height="4"
            rx="2"
            fill={`${color}55`}
          />
        )}

        {/* Pull-up bar for chin-up hold */}
        {pose.apparatus === "pullup_bar" && (
          <g>
            <line
              x1="64"
              y1="26"
              x2="176"
              y2="26"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <line x1="68" y1="26" x2="68" y2="18" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" />
            <line x1="172" y1="26" x2="172" y2="18" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" />
          </g>
        )}

        {/* Rope behind layer */}
        {pose.apparatus === "rope" && Math.sin((pose.ropePhase ?? 0) * Math.PI * 2) < 0 && ropeSvg}

        {/* Back (far-side) limbs for clear anatomical depth */}
        <Limb pts={pose.legBack} stroke={color} width={5} opacity={0.4} foot={pose.footBack} />
        <Limb pts={pose.armBack} stroke={color} width={4.2} opacity={0.4} />

        {/* Torso / Spine */}
        <line
          x1={pose.hip.x}
          y1={pose.hip.y}
          x2={pose.shoulder.x}
          y2={pose.shoulder.y}
          stroke={color}
          strokeWidth="6.5"
          strokeLinecap="round"
        />

        {/* Neck */}
        <line
          x1={pose.shoulder.x}
          y1={pose.shoulder.y}
          x2={pose.neck.x}
          y2={pose.neck.y}
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
        />

        {/* Head */}
        <circle
          cx={pose.head.x}
          cy={pose.head.y}
          r="8.5"
          fill="#0b0b1f"
          stroke={color}
          strokeWidth="3.2"
        />

        {/* Front (near-side) limbs */}
        <Limb pts={pose.legFront} stroke={color} width={5.4} opacity={1} foot={pose.footFront} />
        <Limb pts={pose.armFront} stroke={color} width={4.6} opacity={1} />

        {/* Key joint highlights */}
        <circle cx={pose.shoulder.x} cy={pose.shoulder.y} r="3" fill="#ffffff" />
        <circle cx={pose.hip.x} cy={pose.hip.y} r="2.6" fill="rgba(255,255,255,0.85)" />

        {/* Rope front layer */}
        {pose.apparatus === "rope" && Math.sin((pose.ropePhase ?? 0) * Math.PI * 2) >= 0 && ropeSvg}
      </svg>
    </div>
  );
}
