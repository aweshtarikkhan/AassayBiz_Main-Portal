import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";

const pages = new Set(["/", "/pricing", "/book-demo", "/contact", "/contact-us", "/partner", "/partner-with-us"]);
const key = "aassay.analytics.v1";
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
    page_location: location.origin + pathname,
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
    pages.has(pathname) && !hash && !search;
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
    function trackDemo() {
      const layer = (window as Window & { dataLayer?: unknown[] }).dataLayer;
      function gtag(...args: unknown[]) {
        // eslint-disable-next-line prefer-rest-params -- Google tag reads the Arguments object.
        if (args.length) layer?.push(arguments);
      }
      gtag("event", "generate_lead", { send_to: "G-2TH29C06FV", method: "demo_request" });
    }
    window.addEventListener("aassay:demo-saved", trackDemo);
    return () => window.removeEventListener("aassay:demo-saved", trackDemo);
  }, [allowed, reset, id]);

  function decide(value: string) {
    try { localStorage.setItem(key, value); } catch { /* In-memory choice only. */ }
    setChoice(value);
    setEditing(false);
  }

  if (reset) return null;
  return <>
    {children}
    {eligible && <aside aria-label="Analytics settings" className="fixed bottom-4 left-4 z-50 max-w-[min(22rem,90vw)] rounded-xl bg-white p-3 text-sm text-slate-900 shadow-lg">
      {editing || !choice ? <>
        <p className="mb-2">Allow optional analytics cookies to help us understand visits to our public pages?</p>
        <div className="flex gap-4">
          <button className="font-semibold underline" onClick={() => decide("deny")}>Decline</button>
          <button className="font-semibold underline" onClick={() => decide("allow")}>Allow analytics</button>
        </div>
      </> : <button onClick={() => setEditing(true)}>Analytics settings</button>}
    </aside>}
  </>;
}
