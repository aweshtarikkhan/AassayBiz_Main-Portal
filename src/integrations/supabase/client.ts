// Connected 100% to AWS Self-Hosted Supabase (api.aassaybiz.com)
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://api.aassaybiz.com";
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlLWRlbW8iLCJpYXQiOjE2NDE3NjkyMDAsImV4cCI6MTc5OTUzNTYwMH0.NRbb_rsz4M7sEltMAtEec-k5fMBFhLvJkAz57yjdWmU";

const rawSupabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  }
});

const READ_ONLY_ERROR_RESULT = {
  data: null,
  error: {
    name: "SubscriptionSuspendedError",
    message: "Account Suspended (Read-Only Mode): Your subscription expired over 7 days ago. Please renew your plan to create, edit, or delete records.",
    code: "SUBSCRIPTION_READ_ONLY",
    details: "Only viewing existing data is permitted until subscription is renewed.",
    hint: "Click Renew Plan Now to restore full access.",
  },
  count: null,
  status: 403,
  statusText: "Forbidden",
};

function createBlockedMutationBuilder(): any {
  const thenable: any = {
    then(onFulfilled?: any, onRejected?: any) {
      return Promise.resolve(READ_ONLY_ERROR_RESULT).then(onFulfilled, onRejected);
    },
    catch(onRejected?: any) {
      return Promise.resolve(READ_ONLY_ERROR_RESULT).catch(onRejected);
    },
    finally(onFinally?: any) {
      return Promise.resolve(READ_ONLY_ERROR_RESULT).finally(onFinally);
    },
  };
  return new Proxy(thenable, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => createBlockedMutationBuilder();
    },
  });
}

function isWriteAllowedInReadOnly(table: string): boolean {
  if (table === "notifications" || table === "profiles") return true;
  if (typeof window !== "undefined") {
    const p = window.location.pathname || "";
    const isBillingRoute = p.startsWith("/checkout") || p.startsWith("/pricing");
    if (
      isBillingRoute &&
      (table === "organizations" ||
        table === "subscriptions" ||
        table === "org_whatsapp_purchases" ||
        table === "coupon_redemptions")
    ) {
      return true;
    }
  }
  return false;
}

export const supabase: typeof rawSupabase = new Proxy(rawSupabase, {
  get(target, prop, receiver) {
    if (prop === "from") {
      return (table: string) => {
        const builder = (target as any).from(table);
        if (
          typeof window !== "undefined" &&
          (window as any).__ASSAY_READ_ONLY_LOCKED__ === true &&
          !isWriteAllowedInReadOnly(table)
        ) {
          return new Proxy(builder, {
            get(bTarget, bProp) {
              if (
                bProp === "insert" ||
                bProp === "update" ||
                bProp === "upsert" ||
                bProp === "delete"
              ) {
                return () => {
                  window.dispatchEvent(new CustomEvent("subscription-readonly-blocked"));
                  return createBlockedMutationBuilder();
                };
              }
              const val = Reflect.get(bTarget, bProp, bTarget);
              return typeof val === "function" ? val.bind(bTarget) : val;
            },
          });
        }
        return builder;
      };
    }
    const val = Reflect.get(target, prop, receiver);
    return typeof val === "function" ? val.bind(target) : val;
  },
});

export const supabaseCloud = supabase;
