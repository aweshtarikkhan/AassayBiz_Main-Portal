import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Clock, RefreshCw, ShieldAlert, CheckCircle2, Lock } from "lucide-react";
import { useAppStore } from "@/store/app-store";
import { useFeatureStore } from "@/store/feature-store";
import { supabase } from "@/integrations/supabase/client";
import { normalizePlanKey, getPlanDisplayName } from "@/lib/subscription";
import { format } from "date-fns";

interface PlanExpiryAlertModalProps {
  onRenew?: () => void;
}

export function PlanExpiryAlertModal({ onRenew }: PlanExpiryAlertModalProps) {
  const location = useLocation();
  const { organization } = useAppStore();
  const { currentPeriodEnd } = useFeatureStore();
  const [isOpen, setIsOpen] = useState(false);
  const [diffDays, setDiffDays] = useState<number | null>(null);
  const [daysSinceExpiry, setDaysSinceExpiry] = useState<number>(0);
  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [planDisplayName, setPlanDisplayName] = useState<string>("Business Plan");
  const [billingCycle, setBillingCycle] = useState<string>("monthly");
  const [isExpired, setIsExpired] = useState(false);
  const [isSuspendedReadOnly, setIsSuspendedReadOnly] = useState(false);

  useEffect(() => {
    const handleForceOpen = () => {
      if (expiryDate) setIsOpen(true);
    };
    window.addEventListener("open-expiry-alert-modal", handleForceOpen);
    return () => window.removeEventListener("open-expiry-alert-modal", handleForceOpen);
  }, [expiryDate]);

  useEffect(() => {
    if (!organization?.id) return;

    const p = location.pathname || "";
    if (p.startsWith("/checkout") || p.startsWith("/pricing")) {
      setIsOpen(false);
      return;
    }

    let isMounted = true;

    const checkPlanExpiry = async () => {
      try {
        const { data: orgData } = await supabase
          .from("organizations")
          .select("name, subscription_plan, subscription_interval, subscription_end_date")
          .eq("id", organization.id)
          .maybeSingle();

        const { data: latestSub } = await supabase
          .from("subscriptions")
          .select("current_period_end, billing_cycle, status, plans(name)")
          .eq("org_id", organization.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        // Check if user currently has an active unexpired paid subscription
        const hasActiveUnexpiredPaid =
          latestSub &&
          ["active", "trial", "courtesy"].includes(latestSub.status) &&
          normalizePlanKey((latestSub as any)?.plans?.name || "") !== "free" &&
          (!latestSub.current_period_end || new Date(latestSub.current_period_end).getTime() > Date.now());

        const rawPlan =
          (latestSub as any)?.plans?.name ||
          orgData?.subscription_plan ||
          organization.subscription_plan ||
          "free";
        const normalizedPlan = normalizePlanKey(rawPlan);

        const expiryDateStr = hasActiveUnexpiredPaid
          ? latestSub?.current_period_end
          : orgData?.subscription_end_date ||
            latestSub?.current_period_end ||
            organization.subscription_end_date ||
            currentPeriodEnd;

        if (normalizedPlan === "free" && !expiryDateStr) {
          if (isMounted) setIsOpen(false);
          return;
        }

        if (!expiryDateStr) {
          if (isMounted) setIsOpen(false);
          return;
        }

        const expDate = new Date(expiryDateStr);
        if (isNaN(expDate.getTime())) return;

        const now = Date.now();
        const diffMs = expDate.getTime() - now;
        const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        const expiredDays = diffMs < 0 ? Math.max(0, Math.floor(Math.abs(diffMs) / (1000 * 60 * 60 * 24))) : 0;

        const cycle =
          latestSub?.billing_cycle ||
          orgData?.subscription_interval ||
          organization.subscription_interval ||
          "monthly";
        const dName = getPlanDisplayName(normalizedPlan);

        if (!isMounted) return;

        setExpiryDate(expDate);
        setDiffDays(daysLeft);
        setDaysSinceExpiry(expiredDays);
        setPlanDisplayName(dName);
        setBillingCycle(cycle);
        setIsExpired(diffMs < 0);
        setIsSuspendedReadOnly(diffMs < 0 && expiredDays > 7);

        if (daysLeft > 7) {
          setIsOpen(false);
          return;
        }

        const isDashboard = p === "/" || p === "/dashboard";

        if (daysLeft > 1 && daysLeft <= 7) {
          // 7 to 2 days before expiry: show ONCE per session on Dashboard only
          if (!isDashboard) return;
          const sessionKey = `plan_exp_notif_seen_${organization.id}_${expDate.toISOString().slice(0, 10)}`;
          if (sessionStorage.getItem(sessionKey)) {
            setIsOpen(false);
            return;
          }
          sessionStorage.setItem(sessionKey, "true");
          setIsOpen(true);
        } else {
          // <= 1 day before expiry OR already expired (0-7 days grace OR >7 days read-only):
          // ALWAYS show on every refresh!
          setIsOpen(true);
        }
      } catch (err) {
        console.error("Error evaluating plan expiry alert:", err);
      }
    };

    checkPlanExpiry();

    return () => {
      isMounted = false;
    };
  }, [organization?.id, organization?.subscription_end_date, organization?.subscription_plan, currentPeriodEnd, location.pathname]);

  const handleRenewClick = () => {
    setIsOpen(false);
    if (onRenew) {
      onRenew();
    } else {
      window.dispatchEvent(new CustomEvent("open-plan-modal"));
    }
  };

  if (!isOpen || !expiryDate || diffDays === null) return null;

  const graceDaysRemaining = Math.max(1, 7 - daysSinceExpiry);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="max-w-md w-[94vw] sm:w-full p-0 overflow-hidden border-2 border-border shadow-2xl rounded-2xl">
        {/* Top Header Banner */}
        <div
          className={`p-6 text-white ${
            isSuspendedReadOnly
              ? "bg-gradient-to-br from-rose-700 via-red-800 to-slate-900"
              : isExpired
                ? "bg-gradient-to-br from-rose-600 to-red-800"
                : "bg-gradient-to-br from-amber-500 via-orange-600 to-amber-700"
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <Badge
              variant="outline"
              className="bg-white/20 hover:bg-white/30 text-white border-white/30 text-xs px-2.5 py-0.5 font-semibold backdrop-blur-sm"
            >
              {isSuspendedReadOnly
                ? "🔒 All Services Suspended (Read-Only)"
                : isExpired
                  ? "⚠️ Payment Due — Plan Expired"
                  : `⏳ Expiring in ${diffDays} day${diffDays === 1 ? "" : "s"}`}
            </Badge>
            <span className="text-xs uppercase tracking-wider text-white/80 font-bold">
              {billingCycle} Plan
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div
              className={`p-3 rounded-xl bg-white/15 backdrop-blur-md shrink-0 ${
                isExpired ? "ring-2 ring-red-300/40" : "ring-2 ring-amber-300/40"
              }`}
            >
              {isSuspendedReadOnly ? (
                <Lock className="h-7 w-7 text-white animate-pulse" />
              ) : isExpired ? (
                <ShieldAlert className="h-7 w-7 text-white animate-pulse" />
              ) : (
                <Clock className="h-7 w-7 text-white" />
              )}
            </div>
            <div>
              <DialogTitle className="text-xl font-extrabold text-white leading-tight">
                {isSuspendedReadOnly
                  ? "Account Suspended — Read-Only Mode"
                  : isExpired
                    ? "Payment Due: Your Plan Has Expired"
                    : "Renew Your Subscription"}
              </DialogTitle>
              <DialogDescription className="text-white/90 text-sm mt-1 leading-snug">
                {isSuspendedReadOnly
                  ? `Your ${planDisplayName} subscription expired ${daysSinceExpiry} days ago. All services (including Free tier) have been revoked.`
                  : isExpired
                    ? `Your ${planDisplayName} subscription expired on ${format(expiryDate, "dd MMM yyyy")}. Renew within ${graceDaysRemaining} day(s) to avoid full service suspension.`
                    : `Your ${planDisplayName} subscription is due for renewal on ${format(expiryDate, "dd MMM yyyy")}.`}
              </DialogDescription>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-4 bg-background">
          <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground font-medium">Business / Org:</span>
              <span className="font-bold text-foreground truncate max-w-[200px]">
                {organization?.name || "Your Business"}
              </span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground font-medium">Plan:</span>
              <span className="font-semibold text-primary">{planDisplayName}</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground font-medium">
                {isExpired ? "Expired On:" : "Expires On:"}
              </span>
              <span
                className={`font-bold ${
                  isExpired ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {format(expiryDate, "dd MMMM yyyy")} {isExpired && `(${daysSinceExpiry} days ago)`}
              </span>
            </div>
            {isExpired && !isSuspendedReadOnly && (
              <div className="flex justify-between items-center text-xs pt-1 border-t border-border/60">
                <span className="text-muted-foreground font-medium">Full Suspension In:</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">
                  {graceDaysRemaining} day{graceDaysRemaining === 1 ? "" : "s"} remaining
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2 text-xs text-muted-foreground">
            {isSuspendedReadOnly ? (
              <>
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-medium">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>Creating, editing, or deleting any records is currently blocked.</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>You can still view your old data, invoices &amp; reports in Read-Only mode.</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Renew now to immediately restore all features &amp; employee access.</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Retain full access to Business HR, Attendance, Accounting &amp; CRM</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>All employees, leave records &amp; attendance history safely preserved</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Instant cloud activation upon renewal with GST tax invoice</span>
                </div>
              </>
            )}
          </div>

          {(diffDays <= 1 || isExpired) && (
            <p className="text-[11px] text-muted-foreground/80 italic text-center">
              * Payment Due: This reminder will appear on every page refresh until your plan is renewed.
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <DialogFooter className="p-4 bg-muted/20 border-t border-border flex flex-col sm:flex-row gap-2 sm:gap-0 justify-between items-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setIsOpen(false)}
            className="text-muted-foreground hover:text-foreground text-xs order-2 sm:order-1"
          >
            {isSuspendedReadOnly ? "View Old Data (Read-Only)" : isExpired ? "Dismiss for Now" : "Remind Me Later"}
          </Button>

          <Button
            type="button"
            onClick={handleRenewClick}
            size="default"
            className={`w-full sm:w-auto font-bold text-white shadow-md order-1 sm:order-2 ${
              isExpired
                ? "bg-red-600 hover:bg-red-700 focus:ring-red-500"
                : "bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700"
            }`}
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Renew Plan Now
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
