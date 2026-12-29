"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, Brain, LayoutDashboard, Menu, X, CheckSquare, Leaf, Activity, BookOpen, Mail, BarChart3 , Utensils, Waves, Home, Compass, UserCircle, Apple, LogIn, LogOut, ShieldCheck, Monitor } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";

import { useAuth } from "@/lib/AuthContext";
import { auth } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import GuestLoginModal from "./GuestLoginModal";
import NotificationSystem from "./NotificationSystem";
import NotificationBell from "./NotificationBell";
import ReferralRewardModal from "./ReferralRewardModal";
import AdvancedNotificationModal from "./AdvancedNotificationModal";
import { usePushNotifications } from "@/lib/usePushNotifications";
import { captureRefFromUrl, getStoredRef, trackReferralEvent } from "@/lib/referralClient";
import { OfflineBanner } from "./OfflineBanner";

const subscribeNoop = () => () => {};

// 🌊 Smooth UI: Physical Spring Transitions
const springTransition = {
  type: "spring" as const,
  stiffness: 300,
  damping: 30
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  usePushNotifications();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, loading, setShowGuestModal } = useAuth();
  const isInterviewHost = useSyncExternalStore(
    subscribeNoop,
    () => typeof window !== "undefined" && window.location.hostname.toLowerCase().startsWith("interviews."),
    () => false
  );

  // Capture ?ref= globally and attribute first-touch signup once full account signs in
  useEffect(() => {
    captureRefFromUrl();
  }, [pathname]);

  useEffect(() => {
    if (!user || user.isAnonymous) return;
    const storedRef = getStoredRef();
    if (!storedRef) return;
    const syncedKey = `welgpt_ref_synced_${user.uid}`;
    try {
      if (localStorage.getItem(syncedKey)) return;
    } catch {}
    let cancelled = false;
    user.getIdToken()
      .then((idToken) => trackReferralEvent({ refCode: storedRef, event: "signup", idToken }))
      .then((res) => {
        if (!cancelled && res.ok) {
          try { localStorage.setItem(syncedKey, storedRef); } catch {}
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user]);

  // Enforce Sign-In Popup if Guest for > 1 Day
  useEffect(() => {
    if (user && user.isAnonymous && user.metadata.creationTime) {
      const createdAt = new Date(user.metadata.creationTime);
      const now = new Date();
      const diffMs = now.getTime() - createdAt.getTime();
      const diffDays = diffMs / (1000 * 60 * 60 * 24);
      if (diffDays >= 1) {
        setShowGuestModal(true);
      }
    }
  }, [user, setShowGuestModal]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const handleOpenNotifs = () => setShowNotificationsModal(true);
    window.addEventListener("welbuddy_open_notifications_modal", handleOpenNotifs);
    return () => window.removeEventListener("welbuddy_open_notifications_modal", handleOpenNotifs);
  }, []);

  const navItems = [
    { icon: Home, label: "Home", href: "/", restricted: false },
    { icon: CheckSquare, label: "Today", href: "/routine", restricted: false },
    { icon: Brain, label: "WelBuddy", href: "/coach", restricted: false },
    { icon: Apple, label: "Nutrition", href: "/nutrition", restricted: true },
    { icon: Compass, label: "Explore", href: "/explore", restricted: false },
    { icon: BarChart3, label: "Progress", href: "/dashboard", restricted: false },
    { icon: Monitor, label: "Windows App", href: "/download", restricted: false },
    { icon: UserCircle, label: "Profile", href: "/profile", restricted: false },
  ];

  // Core 4 items for the mobile bottom nav
  const bottomNavItems = [
    { icon: Home, label: "Home", href: "/", restricted: false },
    { icon: CheckSquare, label: "Today", href: "/routine", restricted: false },
    { icon: Brain, label: "WelBuddy", href: "/coach", restricted: false },
    { icon: Apple, label: "Diet", href: "/nutrition", restricted: true }
  ];

  const handleNavClick = (e: React.MouseEvent, href: string, restricted: boolean) => {
    if (restricted && user?.isAnonymous) {
      e.preventDefault();
      setShowGuestModal(true);
    } else {
      setMobileMenuOpen(false);
    }
  };

  if (pathname === "/login") {
    return <main className="h-full bg-[#050510] text-white">{children}</main>;
  }

  if (pathname.startsWith("/interview") || isInterviewHost) {
    return (
      <main className="h-full overflow-y-auto bg-[#070714] text-white">
        {children}
      </main>
    );
  }

  if (pathname === "/quiz") {
    return (
      <main className="h-full overflow-y-auto bg-[#070714] text-white">
        <div className="px-3.5 pt-2">
          <OfflineBanner />
        </div>
        {children}
      </main>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-[100dvh] bg-[#0a0a1a] text-gray-100 overflow-hidden font-sans">
      
      {/* ============================================================== */}
      {/* DESKTOP SIDEBAR (Hidden on mobile) */}
      {/* ============================================================== */}
      <motion.aside
        initial={{ width: 280 }}
        animate={{ width: sidebarOpen ? 280 : 80 }}
        transition={springTransition}
        className="hidden md:flex flex-col h-full max-h-[100dvh] border-r border-white/10 bg-[#111127] relative z-20 shrink-0 overflow-hidden"
      >
        <div className={`flex items-center min-h-[72px] shrink-0 ${sidebarOpen ? "p-5 justify-between" : "p-3 flex-col gap-2 justify-center"}`}>
          <motion.div animate={{ opacity: sidebarOpen ? 1 : 0, display: sidebarOpen ? "block" : "none" }}>
            <Image src="/logo-full.png" alt="WelGPT" width={120} height={28} className="h-[28px] w-auto object-contain" priority />
          </motion.div>
          <div className={`flex items-center ${sidebarOpen ? "gap-1.5" : "flex-col gap-2"}`}>
            <NotificationBell />
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 rounded-lg hover:bg-white/10 transition-colors shrink-0" aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}>
              {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        <nav className="flex-1 min-h-0 px-4 py-2 space-y-1.5 overflow-y-auto no-scrollbar">
            {navItems.map((item, idx) => {
              const isActive = pathname === item.href;
              return (
                <Link href={item.href} key={idx} onClick={(e) => handleNavClick(e, item.href, item.restricted)}>
                  <motion.button 
                    whileHover={{ scale: 1.02, x: 4 }}
                    whileTap={{ scale: 0.98 }}
                    className={`w-full flex items-center gap-4 p-3 rounded-xl transition-colors ${
                      isActive ? 'bg-violet-500/20 text-white' : 'hover:bg-white/5 text-gray-400 hover:text-white'
                    }`}
                  >
                    <item.icon size={22} className={isActive ? 'text-violet-400 shrink-0' : 'text-gray-500 shrink-0'} />
                    <motion.span animate={{ opacity: sidebarOpen ? 1 : 0 }} className="whitespace-nowrap font-medium">
                        {sidebarOpen && item.label}
                    </motion.span>
                  </motion.button>
                </Link>
              );
            })}
        </nav>

        {/* Viral Referral Pass Callout */}
        {sidebarOpen && (
          <div className="px-4 py-2.5 shrink-0">
            <button
              onClick={() => setShowReferralModal(true)}
              className="w-full text-left p-3 rounded-2xl bg-gradient-to-r from-violet-900/30 via-purple-900/20 to-teal-900/20 border border-violet-500/30 hover:border-violet-500/60 transition-all group"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400 bg-teal-400/10 px-2 py-0.5 rounded-full border border-teal-400/20">
                  🎁 Free Pro Month
                </span>
                <span className="text-[10px] font-mono text-gray-400">Invite 3</span>
              </div>
              <p className="font-bold text-white text-xs group-hover:text-violet-300 transition-colors">
                Unlock 1 Month Pro Free
              </p>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Share the Focus Audit with 3 friends &rarr;
              </p>
            </button>
          </div>
        )}

        {/* Desktop Profile Footer */}
        <div className="p-4 border-t border-white/10 shrink-0">
          {!loading && user ? (
            <motion.div className="w-full flex items-center justify-between gap-3 p-2 rounded-xl text-left">
              <div className="flex items-center gap-3 overflow-hidden">
                <div className="w-10 h-10 rounded-full bg-violet-600 flex items-center justify-center shrink-0 border border-white/10 overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={user.photoURL || `https://ui-avatars.com/api/?name=${user.displayName || "User"}&background=7c3aed&color=fff`} alt="User" width={40} height={40} />
                </div>
                <motion.div animate={{ opacity: sidebarOpen ? 1 : 0, display: sidebarOpen ? "block" : "none" }} className="flex-1 overflow-hidden">
                  <p className="text-sm font-medium text-white truncate">{user.displayName || "User"}</p>
                  <div className="flex items-center gap-1.5 text-xs text-gray-400 mt-0.5">
                    <span>Level {profile?.level || 1} • 🔥 {profile?.streak || 0}</span>
                  </div>
                </motion.div>
              </div>
              <motion.button animate={{ opacity: sidebarOpen ? 1 : 0, display: sidebarOpen ? "block" : "none" }} onClick={async () => { await signOut(auth); router.push("/login"); }} className="p-2 text-gray-500 hover:text-red-400 transition-colors rounded-lg hover:bg-white/5" aria-label="Sign out">
                <LogOut size={16} />
              </motion.button>
            </motion.div>
          ) : (
            <Link href="/login">
              <motion.button whileHover={{ backgroundColor: "rgba(255,255,255,0.05)" }} className="w-full flex items-center gap-3 p-3 rounded-xl transition-colors text-left border border-white/5 bg-white/[0.02]">
                <LogIn size={20} className="text-violet-400 shrink-0 ml-1" />
                <motion.span animate={{ opacity: sidebarOpen ? 1 : 0 }} className="whitespace-nowrap font-medium text-white">
                    {sidebarOpen && "Sign In / Register"}
                </motion.span>
              </motion.button>
            </Link>
          )}
        </div>
      </motion.aside>

      {/* ============================================================== */}
      {/* MOBILE TOP BAR */}
      {/* ============================================================== */}
      <div className="md:hidden shrink-0 flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#111127]/95 backdrop-blur-md sticky top-0 z-30 pt-[calc(0.6rem+env(safe-area-inset-top))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))]">
        <Link href="/" className="flex items-center">
          <Image src="/logo-full.png" alt="WelGPT" width={96} height={22} className="h-[22px] w-auto object-contain" priority />
        </Link>
        <div className="flex items-center gap-1.5">
          <NotificationBell />
          <button onClick={() => setMobileMenuOpen(true)} className="p-2 rounded-lg hover:bg-white/10 transition-colors" aria-label="Open navigation menu">
            <Menu size={22} />
          </button>
        </div>
      </div>

      {/* MOBILE FULLSCREEN MENU */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div 
            initial={{ opacity: 0, y: "100%" }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className="fixed inset-0 h-[100dvh] max-h-[100dvh] z-[70] bg-[#0a0a1a] flex flex-col pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
          >
            <div className="px-4 py-3 flex justify-between items-center border-b border-white/10 shrink-0">
              <span className="font-bold text-lg text-white">Menu</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
                aria-label="Close navigation menu"
              >
                <X size={22} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-1.5">
              {navItems.map((item, idx) => (
                <Link href={item.href} key={idx} onClick={(e) => handleNavClick(e, item.href, item.restricted)}>
                  <div className={`flex items-center gap-3.5 px-4 py-3 rounded-xl ${pathname === item.href ? 'bg-violet-500/20 text-white' : 'text-gray-300 hover:bg-white/5'}`}>
                    <item.icon size={22} className={pathname === item.href ? 'text-violet-400 shrink-0' : 'shrink-0'} />
                    <span className="font-medium text-base">{item.label}</span>
                  </div>
                </Link>
              ))}

              {/* Mobile Referral Button */}
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowReferralModal(true);
                }}
                className="w-full text-left p-3.5 rounded-xl bg-gradient-to-r from-violet-900/40 to-teal-900/30 border border-violet-500/30 flex items-center justify-between mt-3"
              >
                <div className="min-w-0 pr-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400">
                    🎁 Free Pro Month
                  </span>
                  <p className="font-bold text-white text-sm">
                    Unlock 1 Month Pro Free
                  </p>
                  <p className="text-xs text-gray-400">
                    Invite 3 friends to the Focus Audit
                  </p>
                </div>
                <div className="w-8 h-8 rounded-full bg-violet-600/30 flex items-center justify-center text-violet-300 shrink-0">
                  &rarr;
                </div>
              </button>
            </div>
            
            {/* Mobile Footer Login — always visible above safe area, never overlapped by bottom bar */}
            <div className="shrink-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-white/10 bg-[#0d0d22]">
              {!loading && user ? (
                <div className="flex items-center justify-between gap-3 bg-white/5 p-3.5 rounded-2xl border border-white/10">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={user.photoURL || `https://ui-avatars.com/api/?name=${user.displayName || "User"}&background=7c3aed&color=fff`} className="w-11 h-11 rounded-full border border-white/10 shrink-0" alt="Profile" />
                    <div className="min-w-0">
                      <p className="font-medium text-white text-sm truncate">{user.displayName || user.email || "User"}</p>
                      <p className="text-xs text-violet-400 truncate">Level {profile?.level || 1} • 🔥 {profile?.streak || 0} Streak</p>
                    </div>
                  </div>
                  <button onClick={async () => { await signOut(auth); setMobileMenuOpen(false); router.push("/login"); }} className="p-2.5 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-xl shrink-0 transition-colors" aria-label="Sign out">
                    <LogOut size={18} />
                  </button>
                </div>
              ) : (
                <Link href="/login" onClick={() => setMobileMenuOpen(false)}>
                  <button className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold flex items-center justify-center gap-2 transition-colors">
                    <LogIn size={20} /> Sign In or Register
                  </button>
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>


      {/* Unlumen UI Ambient Glows - FIXED so they don't cause lag on scroll */}
      <div className="fixed top-[-10%] left-[-10%] w-[300px] md:w-[500px] h-[300px] md:h-[500px] bg-violet-600/20 blur-[100px] rounded-full pointer-events-none z-0" />
      <div className="fixed bottom-1/4 right-[-10%] w-[250px] md:w-[400px] h-[250px] md:h-[400px] bg-teal-500/10 blur-[100px] rounded-full pointer-events-none z-0" />
      
      {/* ============================================================== */}
      <NotificationSystem />
      <GuestLoginModal />
      <ReferralRewardModal isOpen={showReferralModal} onClose={() => setShowReferralModal(false)} />
      <AdvancedNotificationModal
        isOpen={showNotificationsModal}
        onClose={() => {
          setShowNotificationsModal(false);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("welbuddy_notifications_status_changed"));
          }
        }}
      />

      {/* ============================================================== */}
      {/* MAIN CONTENT AREA */}
      {/* ============================================================== */}
      <main className={`flex-1 min-w-0 min-h-0 @container/main relative no-scrollbar bg-[#0a0a1a] transition-[padding] duration-200 ${
        pathname === "/coach"
          ? "flex flex-col overflow-hidden pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-6 lg:px-10 pt-1.5 sm:pt-3 pb-[calc(4.4rem+env(safe-area-inset-bottom))] md:pb-5"
          : "overflow-y-auto overflow-x-hidden pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 lg:px-10 pt-3 sm:pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8"
      }`}>        
        <OfflineBanner />
        {children}
      </main>

      {/* ============================================================== */}
      {/* MOBILE BOTTOM NAVIGATION BAR */}
      {/* ============================================================== */}
      {!mobileMenuOpen && (
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-[#111127]/95 backdrop-blur-xl border-t border-white/10 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] z-40 shadow-[0_-10px_25px_rgba(0,0,0,0.6)]">
        <div className="flex items-center justify-around px-2 py-1">
          {bottomNavItems.map((item, idx) => {
            const isActive = pathname === item.href;
            return (
              <Link href={item.href} key={idx} className="flex-1" onClick={(e) => handleNavClick(e, item.href, item.restricted)}>
                <button className="w-full flex flex-col items-center justify-center py-1.5 gap-0.5 relative touch-manipulation min-h-[48px]">
                  {isActive && (
                    <motion.div layoutId="mobileNavGlow" className="absolute inset-0 bg-violet-500/20 rounded-xl" transition={springTransition} />
                  )}
                  <item.icon size={20} className={`relative z-10 transition-colors ${isActive ? 'text-violet-400' : 'text-gray-400'}`} />
                  <span className={`text-[10px] relative z-10 font-medium ${isActive ? 'text-violet-200 font-bold' : 'text-gray-400'}`}>
                    {item.label}
                  </span>
                </button>
              </Link>
            );
          })}
        </div>
      </div>
      )}

    </div>
  );
}
