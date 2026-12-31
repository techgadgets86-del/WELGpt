"use client";

import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, onSnapshot, setDoc, increment } from 'firebase/firestore';
import { auth, db } from './firebase';

function sanitizeForFirestore<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function getLocalDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function archiveDailyHistory(plan: { date?: string; morning?: RoutineTask[]; afternoon?: RoutineTask[]; evening?: RoutineTask[] }): void {
  if (typeof window === 'undefined' || !plan?.date) return;
  try {
    const countList = (list: unknown) => {
      const arr = Array.isArray(list) ? list : [];
      const done = arr.filter((t) => Boolean((t as RoutineTask)?.completed)).length;
      return { done, total: arr.length };
    };
    const m = countList(plan.morning);
    const a = countList(plan.afternoon);
    const e = countList(plan.evening);
    const completed = m.done + a.done + e.done;
    const total = m.total + a.total + e.total;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

    const raw = localStorage.getItem('welgpt_daily_history');
    const parsed = raw ? JSON.parse(raw) : {};
    const map = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
    map[plan.date] = {
      date: plan.date,
      completed,
      total,
      percent,
      focusPct: percent,
      calmPct: percent,
      energyPct: percent,
      morningDone: m.done,
      morningTotal: m.total,
      afternoonDone: a.done,
      afternoonTotal: a.total,
      eveningDone: e.done,
      eveningTotal: e.total,
    };
    const keys = Object.keys(map).sort().slice(-30);
    const trimmed: Record<string, unknown> = {};
    keys.forEach((k) => { trimmed[k] = map[k]; });
    localStorage.setItem('welgpt_daily_history', JSON.stringify(trimmed));
  } catch {}
}

function resetStaleDailyPlan(
  plan: { date?: string; morning?: RoutineTask[]; afternoon?: RoutineTask[]; evening?: RoutineTask[] } | null | undefined,
  today: string
): {
  plan: { date: string; morning: RoutineTask[]; afternoon: RoutineTask[]; evening: RoutineTask[] } | null;
  didRollover: boolean;
  missedTitles: string[];
  completedYesterday: number;
  totalYesterday: number;
  previousDate: string;
} {
  if (!plan || !plan.date || plan.date === today) {
    return {
      plan: plan ? {
        date: plan.date || today,
        morning: Array.isArray(plan.morning) ? plan.morning : [],
        afternoon: Array.isArray(plan.afternoon) ? plan.afternoon : [],
        evening: Array.isArray(plan.evening) ? plan.evening : [],
      } : null,
      didRollover: false,
      missedTitles: [],
      completedYesterday: 0,
      totalYesterday: 0,
      previousDate: plan?.date || today,
    };
  }

  let completedYesterday = 0;
  let totalYesterday = 0;
  const missedTitles: string[] = [];
  const resetArr = (list: unknown): RoutineTask[] =>
    (Array.isArray(list) ? list : []).map((t) => {
      const task = t as RoutineTask;
      totalYesterday++;
      if (task.completed) completedYesterday++;
      else if (task.title) missedTitles.push(task.title);
      return { ...task, completed: false };
    });

  return {
    plan: {
      date: today,
      morning: resetArr(plan.morning),
      afternoon: resetArr(plan.afternoon),
      evening: resetArr(plan.evening),
    },
    didRollover: true,
    missedTitles,
    completedYesterday,
    totalYesterday,
    previousDate: plan.date,
  };
}

export interface RoutineTask {
  id: string;
  time: string;
  title: string;
  desc: string;
  completed?: boolean;
  goalTag?: string;
}

export interface UserProfile {
  isPremium?: boolean;
  paddleCustomerId?: string;
  paddleSubscriptionId?: string;
  subscriptionStatus?: string;
  subscriptionPriceId?: string;
  subscriptionProductId?: string;
  subscriptionScheduledChange?: string | null;
  referralCode?: string;
  referredBy?: string;
  referralCount?: number;
  referralProExpiresAt?: string | null;
  aiChatTokens?: number;
  aiPlanTokens?: number;
  tokenResetDate?: string;
  xp: number;
  level: number;
  streak: number;
  lastActiveDate: string;
  goals: string[];
  preferences: {
    dietary?: string;
    fitnessLevel?: string;
    focusAreas?: string[];
    [key: string]: string | number | boolean | string[] | undefined;
  };
  recentActivity: string[];
  nutritionPlan?: unknown[];
  coachMessage?: string;
  dailyPlan?: {
    date: string;
    morning: RoutineTask[];
    afternoon: RoutineTask[];
    evening: RoutineTask[];
  } | null;
}

export interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  profileLoaded: boolean;
  addXP: (amount: number) => Promise<void>;
  updateUserData: (data: Partial<UserProfile>) => Promise<void>;
  logActivity: (activity: string) => Promise<void>;
  toggleTaskComplete: (taskId: string, completed: boolean) => Promise<void>;
  showGuestModal: boolean;
  setShowGuestModal: (show: boolean) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  profileLoaded: false,
  addXP: async () => {},
  updateUserData: async () => {},
  logActivity: async () => {},
  toggleTaskComplete: async () => {},
  showGuestModal: false,
  setShowGuestModal: () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const userRefLatest = useRef<User | null>(null);
  const profileRefLatest = useRef<UserProfile | null>(null);

  useEffect(() => {
    userRefLatest.current = user;
    profileRefLatest.current = profile;
  }, [user, profile]);

  useEffect(() => {
    let unsubProfile: (() => void) | undefined;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser: User | null) => {
      setUser(currentUser);
      
      // Cleanup previous profile listener if it exists
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = undefined;
      }

      if (currentUser) {
        setProfileLoaded(false);
        const backupKey = `welgpt_full_backup_${currentUser.uid}`;
        // Subscribe to user profile
        const userRef = doc(db, 'users', currentUser.uid);
        unsubProfile = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              const data = docSnap.data();
              const lastActive = data.lastActiveDate || "";
              const today = getLocalDateStr();
              
              // Check streak logic (simple version)
              let currentStreak = data.streak || 0;
              if (lastActive) {
                const lastDate = new Date(lastActive);
                const currentDate = new Date(today);
                const diffTime = Math.abs(currentDate.getTime() - lastDate.getTime());
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
                
                if (diffDays > 1) {
                  currentStreak = 0;
                }
              }

              // Token Reset Logic & Referral Pro Expiry check
              const referralProExpiresAt = typeof data.referralProExpiresAt === 'string' ? data.referralProExpiresAt : null;
              const hasActiveReferralPro = Boolean(
                referralProExpiresAt && Date.parse(referralProExpiresAt) > Date.now()
              );
              const effectiveIsPremium =
                data.subscriptionStatus === 'referral_reward'
                  ? hasActiveReferralPro
                  : Boolean(data.isPremium || hasActiveReferralPro);

              let currentChatTokens = data.aiChatTokens ?? 5;
              let currentPlanTokens = data.aiPlanTokens ?? 3;
              let currentResetDate = data.tokenResetDate || today;
              
              if (currentResetDate !== today && !effectiveIsPremium) {
                currentChatTokens = 5;
                currentPlanTokens = 3;
                currentResetDate = today;
                setDoc(userRef, { 
                  aiChatTokens: 5, 
                  aiPlanTokens: 3, 
                  tokenResetDate: today 
                }, { merge: true }).catch(() => {});
              }

              // Auto-rollover stale Firestore dailyPlan so yesterday's checkmarks never leak into today
              let effectiveDailyPlan = data.dailyPlan || null;
              let effectiveCoachMessage = data.coachMessage || undefined;
              if (data.dailyPlan && typeof data.dailyPlan === 'object' && data.dailyPlan.date && data.dailyPlan.date !== today) {
                archiveDailyHistory(data.dailyPlan);
                const rolled = resetStaleDailyPlan(data.dailyPlan, today);
                if (rolled.didRollover && rolled.plan) {
                  effectiveDailyPlan = rolled.plan;
                  const rolloverMsg =
                    rolled.missedTitles.length > 0
                      ? `Welcome back — you missed ${rolled.missedTitles.length} task${rolled.missedTitles.length === 1 ? "" : "s"} yesterday (${rolled.completedYesterday}/${rolled.totalYesterday} done). Your routine is refreshed for today!`
                      : rolled.completedYesterday > 0
                      ? `New day ready (${rolled.completedYesterday}/${rolled.totalYesterday} completed yesterday) — your routine is refreshed for today!`
                      : `New day ready — your routine is refreshed for today!`;
                  effectiveCoachMessage = rolloverMsg;
                  setDoc(userRef, {
                    dailyPlan: rolled.plan,
                    coachMessage: rolloverMsg,
                  }, { merge: true }).catch(() => {});
                  if (rolled.missedTitles.length > 0 && typeof window !== 'undefined') {
                    try {
                      localStorage.setItem('welgpt_missed_tasks_notice', JSON.stringify({
                        date: today,
                        previousDate: rolled.previousDate,
                        missedTitles: rolled.missedTitles,
                        completedYesterday: rolled.completedYesterday,
                        totalYesterday: rolled.totalYesterday,
                        dismissed: false,
                      }));
                    } catch {}
                  }
                  if (typeof window !== 'undefined') {
                    try {
                      localStorage.setItem('welgpt_active_plan', JSON.stringify(rolled.plan));
                      window.dispatchEvent(new CustomEvent('welgpt_plan_updated'));
                    } catch {}
                  }
                }
              }

              setProfile({
                isPremium: effectiveIsPremium,
                paddleCustomerId: data.paddleCustomerId || undefined,
                paddleSubscriptionId: data.paddleSubscriptionId || undefined,
                subscriptionStatus: data.subscriptionStatus || (hasActiveReferralPro ? 'referral_reward' : undefined),
                referralCode: data.referralCode || undefined,
                referredBy: data.referredBy || undefined,
                referralCount: typeof data.referralCount === 'number' ? data.referralCount : 0,
                referralProExpiresAt,
                aiChatTokens: currentChatTokens,
                aiPlanTokens: currentPlanTokens,
                tokenResetDate: currentResetDate,
                xp: data.xp || 0,
                level: Math.floor((data.xp || 0) / 100) + 1,
                streak: currentStreak,
                lastActiveDate: lastActive,
                goals: data.goals || [],
                preferences: data.preferences || { dietary: "none", fitnessLevel: "beginner", focusAreas: [] },
                recentActivity: data.recentActivity || [],
                dailyPlan: effectiveDailyPlan,
                coachMessage: effectiveCoachMessage,
                nutritionPlan: data.nutritionPlan || undefined
              });
              
              // Restore only backups owned by this UID (never leak another account's localStorage or server-only billing/referral fields)
              const PROTECTED_BACKUP_KEYS = [
                'isPremium',
                'paddleCustomerId',
                'paddleSubscriptionId',
                'subscriptionStatus',
                'subscriptionPriceId',
                'subscriptionProductId',
                'subscriptionScheduledChange',
                'referralCode',
                'referredBy',
                'referralCount',
                'referralProExpiresAt',
                'referralRewardGrantedAt',
                'referredAt',
                'role',
                'isAdmin',
                'hasWebPush',
                'webPushLastRegistered',
              ];
              const stripProtectedFields = (obj: Record<string, unknown>) => {
                const clean: Record<string, unknown> = { ...obj };
                for (const key of PROTECTED_BACKUP_KEYS) {
                  delete clean[key];
                }
                return clean;
              };

              if (!data.dailyPlan || !data.nutritionPlan) {
                try {
                  const fullBackupStr = localStorage.getItem(backupKey);
                  if (fullBackupStr) {
                    const parsedBackup = JSON.parse(fullBackupStr);
                    if (parsedBackup && typeof parsedBackup === 'object') {
                      const fullBackup = stripProtectedFields(parsedBackup as Record<string, unknown>);
                      if (fullBackup.dailyPlan && typeof fullBackup.dailyPlan === 'object') {
                        const rolledBackup = resetStaleDailyPlan(fullBackup.dailyPlan as UserProfile['dailyPlan'], today);
                        fullBackup.dailyPlan = rolledBackup.plan;
                      }
                      setProfile(prev => prev ? { ...prev, ...fullBackup } : null);
                      setDoc(doc(db, 'users', currentUser.uid), fullBackup, { merge: true }).catch(() => {});
                    }
                  }
                } catch {}
              }
            } else {
              // Initialize profile
              const initData = { isPremium: false, aiChatTokens: 5, aiPlanTokens: 3, tokenResetDate: getLocalDateStr(), xp: 0, streak: 0, lastActiveDate: "", goals: [], preferences: { dietary: "none", fitnessLevel: "beginner", focusAreas: [] }, recentActivity: [], dailyPlan: null };
              let fullBackup: Record<string, unknown> = {};
              try {
                const fullBackupStr = localStorage.getItem(backupKey);
                if (fullBackupStr) {
                  const parsedBackup = JSON.parse(fullBackupStr);
                  if (parsedBackup && typeof parsedBackup === 'object') {
                    fullBackup = { ...parsedBackup } as Record<string, unknown>;
                    for (const key of [
                      'isPremium',
                      'paddleCustomerId',
                      'paddleSubscriptionId',
                      'subscriptionStatus',
                      'subscriptionPriceId',
                      'subscriptionProductId',
                      'subscriptionScheduledChange',
                      'referralCode',
                      'referredBy',
                      'referralCount',
                      'referralProExpiresAt',
                      'referralRewardGrantedAt',
                      'referredAt',
                      'role',
                      'isAdmin',
                      'hasWebPush',
                      'webPushLastRegistered',
                    ]) {
                      delete fullBackup[key];
                    }
                  }
                }
              } catch {}
              
              const mergedInit = { ...initData, ...fullBackup } as unknown as UserProfile;
              setDoc(userRef, mergedInit as unknown as Record<string, unknown>).catch(() => {});
              
              setProfile({ 
                isPremium: mergedInit.isPremium || false,
                aiChatTokens: mergedInit.aiChatTokens ?? 5,
                aiPlanTokens: mergedInit.aiPlanTokens ?? 3,
                tokenResetDate: mergedInit.tokenResetDate || getLocalDateStr(),
                xp: mergedInit.xp || 0, 
                level: mergedInit.level || 1, 
                streak: mergedInit.streak || 0, 
                lastActiveDate: mergedInit.lastActiveDate || "", 
                goals: mergedInit.goals || [], 
                preferences: mergedInit.preferences || { dietary: "none", fitnessLevel: "beginner", focusAreas: [] }, 
                recentActivity: mergedInit.recentActivity || [], 
                dailyPlan: mergedInit.dailyPlan || null, 
                coachMessage: mergedInit.coachMessage || undefined, 
                nutritionPlan: mergedInit.nutritionPlan || undefined 
              });
            }
            setProfileLoaded(true);
            setLoading(false);
          },
          (error) => {
            console.warn('[AuthContext] Firestore profile snapshot error:', error);
            setProfileLoaded(true);
            setLoading(false);
          }
        );
        setLoading(false);
      } else {
        // User is fully signed out.
        setProfile(null);
        setProfileLoaded(true);
        setLoading(false);
      }
    });

    // Failsafe: never block UI on infinite spinner if Firebase Auth is delayed or blocked
    const failsafeTimer = setTimeout(() => {
      setProfileLoaded(true);
      setLoading(false);
    }, 2500);

    return () => {
      clearTimeout(failsafeTimer);
      unsubscribe();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const addXP = useCallback(async (amount: number) => {
    const activeUser = userRefLatest.current;
    const activeProfile = profileRefLatest.current;
    if (!activeUser || !activeProfile) return;

    const today = getLocalDateStr();
    const userRef = doc(db, 'users', activeUser.uid);

    let newStreak = activeProfile.streak;
    if (activeProfile.lastActiveDate !== today) {
      const lastDate = activeProfile.lastActiveDate ? new Date(activeProfile.lastActiveDate) : null;
      const currentDate = new Date(today);

      if (lastDate) {
        const diffTime = Math.abs(currentDate.getTime() - lastDate.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          newStreak += 1;
        } else if (diffDays > 1) {
          newStreak = 1;
        }
      } else {
        newStreak = 1;
      }
    }

    try {
      await setDoc(userRef, {
        xp: increment(amount),
        streak: newStreak,
        lastActiveDate: today
      }, { merge: true });
    } catch {}
  }, []);

  const updateUserData = useCallback(async (data: Partial<UserProfile>) => {
    const activeUser = userRefLatest.current;
    if (!activeUser) return;
    const cleanData = sanitizeForFirestore(data);
    const userRef = doc(db, 'users', activeUser.uid);
    const backupKey = `welgpt_full_backup_${activeUser.uid}`;
    // UID-scoped failsafe backup (prevents cross-account data leaks)
    try {
      const existingBackupStr = localStorage.getItem(backupKey);
      const existingBackup = existingBackupStr ? JSON.parse(existingBackupStr) : {};
      const newBackup = { ...existingBackup, ...cleanData };
      localStorage.setItem(backupKey, JSON.stringify(newBackup));

      if (cleanData.dailyPlan) localStorage.setItem('welgpt_backup_plan', JSON.stringify(cleanData.dailyPlan));
      if (cleanData.coachMessage) localStorage.setItem('welgpt_backup_msg', cleanData.coachMessage);
    } catch {}

    try {
      await setDoc(userRef, cleanData, { merge: true });
    } catch (e) {
      console.error("Firestore write failed, but local backup succeeded:", e);
    }
  }, []);

  const logActivity = useCallback(async (activity: string) => {
    const activeUser = userRefLatest.current;
    const activeProfile = profileRefLatest.current;
    if (!activeUser || !activeProfile) return;
    const userRef = doc(db, 'users', activeUser.uid);
    const newActivity = [activity, ...(activeProfile.recentActivity || [])].slice(0, 10);
    try { await setDoc(userRef, { recentActivity: newActivity }, { merge: true }); } catch {}
  }, []);

  const toggleTaskComplete = useCallback(async (taskId: string, completed: boolean) => {
    const activeUser = userRefLatest.current;
    const activeProfile = profileRefLatest.current;
    if (!activeUser || !activeProfile || !activeProfile.dailyPlan) return;

    const newPlan = sanitizeForFirestore(activeProfile.dailyPlan);
    let found = false;

    (['morning', 'afternoon', 'evening'] as const).forEach((timeOfDay) => {
      const list = newPlan[timeOfDay];
      if (!Array.isArray(list)) return;
      list.forEach((task: RoutineTask) => {
        if (task.id === taskId) {
          task.completed = completed;
          found = true;
        }
      });
    });

    if (found) {
      const userRef = doc(db, 'users', activeUser.uid);
      try {
        await setDoc(userRef, { dailyPlan: newPlan }, { merge: true });
      } catch {}
      try {
        localStorage.setItem('welgpt_backup_plan', JSON.stringify(newPlan));
        localStorage.setItem('welgpt_active_plan', JSON.stringify(newPlan));
        archiveDailyHistory(newPlan);
        window.dispatchEvent(new CustomEvent('welgpt_plan_updated'));
      } catch {}

      if (completed) {
        logActivity(`Completed daily task`);
        await addXP(25);
      }
    }
  }, [addXP, logActivity]);

  return (
    <AuthContext.Provider value={{ user, profile, loading, profileLoaded, addXP, updateUserData, logActivity, toggleTaskComplete, showGuestModal, setShowGuestModal }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
