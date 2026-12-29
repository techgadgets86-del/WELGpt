"use client";

const REF_STORAGE_KEY = "welgpt_ref";
const REF_COOKIE_NAME = "welgpt_ref";
const VISITOR_STORAGE_KEY = "welgpt_visitor_id";
const TRACK_ENDPOINT = "/api/referrals/track";

function setRefCookie(code: string): void {
  if (typeof document === "undefined") return;
  try {
    const maxAge = 60 * 60 * 24 * 60; // 60 days
    const host = window.location.hostname.toLowerCase();
    const domainAttr = host.endsWith("welgpt.space") ? "; domain=.welgpt.space" : "";
    const secureAttr = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${REF_COOKIE_NAME}=${encodeURIComponent(code)}; path=/; max-age=${maxAge}; SameSite=Lax${domainAttr}${secureAttr}`;
  } catch {}
}

function readRefCookie(): string {
  if (typeof document === "undefined") return "";
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${REF_COOKIE_NAME}=([^;]+)`));
    return match ? decodeURIComponent(match[1]) : "";
  } catch {
    return "";
  }
}

export function normalizeClientRef(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw.trim().toUpperCase();
  return /^[A-Z0-9_-]{3,40}$/.test(cleaned) ? cleaned : "";
}

export function getStoredRef(): string {
  if (typeof window === "undefined") return "";
  try {
    const fromLs = normalizeClientRef(localStorage.getItem(REF_STORAGE_KEY));
    if (fromLs) return fromLs;
  } catch {}
  return normalizeClientRef(readRefCookie());
}

export function captureRefFromUrl(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = normalizeClientRef(params.get("ref"));
    if (fromUrl) {
      try {
        localStorage.setItem(REF_STORAGE_KEY, fromUrl);
      } catch {}
      setRefCookie(fromUrl);
      return fromUrl;
    }
  } catch {}
  const stored = getStoredRef();
  if (stored) {
    try {
      localStorage.setItem(REF_STORAGE_KEY, stored);
    } catch {}
    setRefCookie(stored);
  }
  return stored;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (!id || id.length < 6) {
      id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `v_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(VISITOR_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

export async function trackReferralEvent(params: {
  refCode: string;
  event: "visit" | "quiz_completed" | "signup";
  auditId?: string;
  idToken?: string | null;
}): Promise<{ ok: boolean; credited?: boolean; reason?: string }> {
  const code = normalizeClientRef(params.refCode);
  if (!code) return { ok: false, reason: "invalid_code" };

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (params.idToken) {
      headers.Authorization = `Bearer ${params.idToken}`;
    }
    const res = await fetch(TRACK_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        refCode: code,
        event: params.event,
        visitorId: getOrCreateVisitorId(),
        auditId: params.auditId || undefined,
      }),
    });
    const data = await res.json().catch(() => ({ ok: false }));
    return data;
  } catch {
    return { ok: false, reason: "network_error" };
  }
}
