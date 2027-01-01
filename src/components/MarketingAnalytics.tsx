import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";

import { resources, documents } from "@/lib/resources";
// Exclude document editors so invoice and customer inputs stay outside GTM.
const pages = new Set([...resources.map(([url])=>url).filter(url=>!documents[url.slice(1)]),"/", "/pricing", "/book-demo", "/contact", "/contact-us", "/partner", "/partner-with-us"]);
const key = "aassay.analytics.v1";
const OpenPreferences = createContext<(() => void) | null>(null);

export function CookiePreferencesButton({ className }: { className?: string }) {
  const open = useContext(OpenPreferences);
  if (!open) return null;
  return (
    <button type="button" onClick={open} className={className}>
      Cookie preferences
    </button>
  );
}

// Only accept campaign tokens on public routes. Never forward arbitrary query strings.
export function marketingUrl(search = "", hash = "") {
  if (hash && !["#features", "#pricing", "#faq", "#software", "#tools"].includes(hash)) return false;
  const params = new URLSearchParams(search);
  for (const [key, value] of params) {
    if (!/^(utm_(source|medium|campaign|content|term|id)|gclid|gbraid|wbraid|fbclid|msclkid)$/.test(key)
        || params.getAll(key).length !== 1 || !/^[a-zA-Z0-9_. ~-]{1,160}$/.test(value)
        || (key.startsWith("utm_") && /\d{9}/.test(value))) return false;
  }
  return true;
}
let started = false;
let lastPage = "";

// The GTM Google tag sends the initial page view. History detection is disabled.
function sendPageView(layer: unknown[], pathname: string, previous: string) {
  function gtag(...args: unknown[]) {
    // eslint-disable-next-line prefer-rest-params -- GTM expects the Arguments object.
    if (args.length) layer.push(arguments);
  }
  gtag("event", "page_view", {
    send_to: "G-2TH29C06FV",
    page_location: location.origin + pathname + location.search,
    page_referrer: location.origin + previous,
    page_title: pathname === "/" ? "Aassay Biz" : pathname.slice(1),
  });
}

export function MarketingAnalytics({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const { pathname, hash, search } = useLocation();
  const id = (import.meta.env.VITE_GTM_ID ?? "GTM-TQJ9TMR5").trim();
  const [choice, setChoice] = useState(() => {
    try { return localStorage.getItem(key); } catch { return null; }
  });
  const [editing, setEditing] = useState(false);
  const eligible = /^GTM-[A-Z0-9]+$/.test(id || "") && !session && !loading &&
    pages.has(pathname) && marketingUrl(search, hash);
  const allowed = eligible && choice === "allow";
  // Removing the script alone cannot remove listeners installed by third-party tags.
  const reset = started && (!allowed && (!loading || !!session || !pages.has(pathname)));

  useEffect(() => {
    if (reset) {
      window.location.reload();
      return;
    }
    if (!allowed) return;
    const target = window as Window & { dataLayer?: unknown[] };
    const layer = target.dataLayer ??= [];
    if (!started) {
      started = true;
      layer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://www.googletagmanager.com/gtm.js?id=" + id;
      document.head.appendChild(script);
    }
    if (pathname !== lastPage) {
      if (lastPage && id === "GTM-TQJ9TMR5") sendPageView(layer, pathname, lastPage);
      lastPage = pathname;
      layer.push({ event: "marketing_page_view", page_path: pathname });
    }
  }, [allowed, reset, pathname, id]);

  useEffect(() => {
    if (!allowed || reset || id !== "GTM-TQJ9TMR5") return;
    const emit = (event: string) => {
      (window as Window & { dataLayer?: unknown[] }).dataLayer?.push({ event });
    };
    const form = pathname === "/book-demo" ? "demo" :
      pathname.startsWith("/contact") ? "contact" : pathname.startsWith("/partner") ? "partner" : null;
    let began = false;
    function onInput(e: Event) {
      if (!began && form && e.target instanceof Element && e.target.closest("main form, form[data-marketing]")) {
        began = true;
        emit(form + "_form_start");
      }
    }
    function onClick(e: MouseEvent) {
      const link = e.target instanceof Element && e.target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.protocol === "tel:") emit("phone_click");
      else if (link.protocol === "mailto:") emit("email_click");
      else if (["wa.me", "api.whatsapp.com"].includes(link.hostname)) emit("whatsapp_click");
      else if (link.origin === location.origin) {
        if (link.pathname === "/book-demo") emit("book_demo_click");
        if (link.pathname === "/pricing") emit("pricing_click");
      }
    }
    function onError() {
      if (form) emit(form + "_form_error");
    }
    function onSaved() {
      if (form === "contact" || form === "partner") emit(form + "_submit");
    }
    function trackDemo() {
      const layer = (window as Window & { dataLayer?: unknown[] }).dataLayer;
      function gtag(...args: unknown[]) {
        // eslint-disable-next-line prefer-rest-params -- Google tag reads the Arguments object.
        if (args.length) layer?.push(arguments);
      }
      gtag("event", "generate_lead", { send_to: "G-2TH29C06FV", method: "demo_request" });
    }
    window.addEventListener("aassay:demo-saved", trackDemo);
    document.addEventListener("click", onClick, true);
    document.addEventListener("input", onInput, true);
    window.addEventListener("aassay:form-error", onError);
    window.addEventListener("aassay:form-saved", onSaved);
    return () => {
      window.removeEventListener("aassay:demo-saved", trackDemo);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("input", onInput, true);
      window.removeEventListener("aassay:form-error", onError);
      window.removeEventListener("aassay:form-saved", onSaved);
    };
  }, [allowed, reset, id, pathname]);

  function decide(value: "allow" | "deny") {
    try { localStorage.setItem(key, value); } catch { /* In-memory choice only. */ }
    setChoice(value);
    setEditing(false);
  }

  if (reset) return null;
  const hasChoice = choice === "allow" || choice === "deny";
  return <OpenPreferences.Provider value={eligible && hasChoice ? () => setEditing(true) : null}>
    {children}
    {eligible && (editing || !hasChoice) && (
      <aside aria-label="Analytics settings" className="fixed bottom-4 left-4 z-50 max-w-[min(22rem,90vw)] rounded-xl bg-white p-3 text-sm text-slate-900 shadow-lg print:hidden">
        <p className="mb-2">Allow optional analytics cookies to help us understand visits to our public pages?</p>
        <div className="flex gap-4">
          <button type="button" className="font-semibold underline" onClick={() => decide("deny")}>Decline</button>
          <button type="button" className="font-semibold underline" onClick={() => decide("allow")}>Allow analytics</button>
        </div>
      </aside>
    )}
  </OpenPreferences.Provider>;
}
