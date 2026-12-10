import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckSquare,
  Receipt,
  Users,
  Plus,
  Minus,
  ArrowRight,
  Lock,
  Sparkles,
  CheckCircle2,
  Info,
  ShieldCheck,
  HelpCircle,
  AlertCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAppStore } from "@/store/app-store";
import { useFeatureStore } from "@/store/feature-store";
import { supabase } from "@/integrations/supabase/client";
import { usePlatformPricing } from "@/lib/platform-pricing";
import {
  calculateRemainingAddonMonths,
  calculateAddonTotalCost,
  normalizePlanKey,
  CRM_BASE_PORTAL_USERS_LIMIT,
  CRM_ADDITIONAL_USER_COST_PER_MONTH,
} from "@/lib/subscription";
import { useToast } from "@/hooks/use-toast";

interface AddonPurchaseGateProps {
  module: "task" | "expense" | "crm-team";
}

const normalizePriceToRupees = (price: number, isYearly: boolean): number => {
  if (!price || price <= 0) return 0;
  if (isYearly) {
    return price >= 50000 ? Math.round(price / 100) : price;
  }
  return price >= 10000 ? Math.round(price / 100) : price;
};

export function AddonPurchaseGate({ module }: AddonPurchaseGateProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const org = useAppStore((s) => s.organization);
  const { subscriptionPlan, currentPeriodEnd, employeeLimit } = useFeatureStore();
  const { pricing } = usePlatformPricing();

  const isTask = module === "task";
  const isExpense = module === "expense";
  const isCrmTeam = module === "crm-team";

  const [employeeCount, setEmployeeCount] = useState<number>(isCrmTeam ? 2 : 5);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("yearly");
  const [activePeriodEnd, setActivePeriodEnd] = useState<string | null>(currentPeriodEnd || null);
  const [hasActivePaidPlan, setHasActivePaidPlan] = useState<boolean>(false);
  const [activePlanNames, setActivePlanNames] = useState<string[]>([]);
  const [basePlanPrices, setBasePlanPrices] = useState<{ monthly: number; yearly: number }>({
    monthly: isCrmTeam ? 349 : 599,
    yearly: isCrmTeam ? 3499 : 5999,
  });
  const [submitting, setSubmitting] = useState<boolean>(false);

  const monthlyAddonRate = isTask
    ? pricing.taskPriceMonthly || 99
    : isExpense
      ? pricing.expensePriceMonthly || 499
      : pricing.crmExtraMemberPrice || CRM_ADDITIONAL_USER_COST_PER_MONTH;

  useEffect(() => {
    if (!org?.id) return;
    let isMounted = true;

    const loadPricingAndSub = async () => {
      try {
        const requiredPlanKey = isCrmTeam ? "crm" : "hr";

        const [{ data: subs }, { data: planRows }] = await Promise.all([
          supabase
            .from("subscriptions")
            .select("billing_cycle, current_period_end, status, plans(name)")
            .eq("org_id", org.id)
            .eq("status", "active"),
          supabase
            .from("plans")
            .select("name, price_monthly, price_yearly")
            .eq("name", requiredPlanKey)
            .maybeSingle(),
        ]);

        if (!isMounted) return;

        if (planRows) {
          setBasePlanPrices({
            monthly: normalizePriceToRupees(Number(planRows.price_monthly || 0), false) || (isCrmTeam ? 349 : 599),
            yearly: normalizePriceToRupees(Number(planRows.price_yearly || 0), true) || (isCrmTeam ? 3499 : 5999),
          });
        }

        const validPaid = (subs || []).filter((s: any) => {
          const pName = normalizePlanKey(s.plans?.name || "");
          const notExpired = !s.current_period_end || new Date(s.current_period_end).getTime() > Date.now();
          return pName !== "free" && notExpired;
        });

        if (validPaid.length > 0) {
          setHasActivePaidPlan(true);
          const names = Array.from(
            new Set(validPaid.map((s: any) => normalizePlanKey(s.plans?.name || "")).filter(Boolean))
          );
          setActivePlanNames(names);

          const isYearly = validPaid.some((s: any) => s.billing_cycle === "yearly");
          setBillingCycle(isYearly ? "yearly" : "monthly");

          const endDates = validPaid
            .map((s: any) => s.current_period_end)
            .filter(Boolean)
            .sort((a: string, b: string) => new Date(b).getTime() - new Date(a).getTime());
          if (endDates.length > 0) {
            setActivePeriodEnd(endDates[0]);
          }
        } else {
          setHasActivePaidPlan(false);
          const fallbackPlan = normalizePlanKey(subscriptionPlan || org.subscription_plan || "free");
          setActivePlanNames(fallbackPlan !== "free" ? [fallbackPlan] : []);
          // Default to yearly when base plan is auto-added
          setBillingCycle("yearly");
        }
      } catch (err) {
        console.warn("AddonPurchaseGate subscription load error:", err);
      }
    };

    loadPricingAndSub();
    return () => {
      isMounted = false;
    };
  }, [org?.id, subscriptionPlan, currentPeriodEnd, isCrmTeam]);

  // Check whether the required prerequisite plan is already active
  const hasPrerequisitePlan = isCrmTeam
    ? activePlanNames.includes("crm") || activePlanNames.includes("suite")
    : activePlanNames.includes("hr") || activePlanNames.includes("suite");

  const needsBasePlan = !hasPrerequisitePlan;
  const requiredBasePlanName = isCrmTeam ? "Business CRM" : "Business HR";
  const requiredBasePlanKey = isCrmTeam ? "crm" : "hr";

  // Billing months for add-on calculation
  const addonBillingMonths =
    hasActivePaidPlan && !needsBasePlan && billingCycle === "yearly" && activePeriodEnd
      ? calculateRemainingAddonMonths(activePeriodEnd, "yearly")
      : billingCycle === "yearly"
        ? 12
        : 1;

  // For CRM Sales Team: 2 members are included FREE with Business CRM
  const freeIncludedCrmMembers = isCrmTeam && needsBasePlan ? CRM_BASE_PORTAL_USERS_LIMIT : 0;
  const chargeableAddonSlots = isCrmTeam
    ? Math.max(0, employeeCount - freeIncludedCrmMembers)
    : employeeCount;

  const basePlanCostRupees = needsBasePlan
    ? billingCycle === "yearly"
      ? basePlanPrices.yearly
      : basePlanPrices.monthly
    : 0;

  const addonCostRupees = calculateAddonTotalCost(chargeableAddonSlots, monthlyAddonRate, addonBillingMonths);

  const subtotalRupees = basePlanCostRupees + addonCostRupees;
  const gstRupees = Math.round(subtotalRupees * 0.18);
  const finalAmountRupees = subtotalRupees + gstRupees;
  const finalAmountPaise = Math.round(finalAmountRupees * 100);

  const handleProceedToBilling = () => {
    if (!org?.id) {
      toast({
        title: "Organization Missing",
        description: "Please select an active business before purchasing.",
        variant: "destructive",
      });
      return;
    }

    const minCount = isCrmTeam && needsBasePlan ? 2 : 1;
    if (employeeCount < minCount) {
      toast({
        title: "Invalid Count",
        description: `Minimum ${minCount} member${minCount > 1 ? "s" : ""} required.`,
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);

    const targetPlanNames = Array.from(
      new Set([
        ...activePlanNames.filter((p) => p !== "free"),
        ...(needsBasePlan ? [requiredBasePlanKey] : []),
      ])
    );
    if (targetPlanNames.length === 0) {
      targetPlanNames.push(requiredBasePlanKey);
    }

    let planDisplay = "";
    if (needsBasePlan) {
      const addonPart =
        chargeableAddonSlots > 0
          ? isCrmTeam
            ? ` + ${chargeableAddonSlots} Extra Sales Member${chargeableAddonSlots > 1 ? "s" : ""}`
            : ` + ${chargeableAddonSlots} ${isTask ? "Task" : "Expense"} Staff`
          : isCrmTeam
            ? " (Includes 2 Free Sales Members)"
            : "";
      planDisplay = `${requiredBasePlanName}${addonPart}`;
    } else {
      const label = isTask ? "Task Staff" : isExpense ? "Expense Staff" : "Extra Sales Member";
      planDisplay = `Plan Add-ons (+${chargeableAddonSlots} ${label}${chargeableAddonSlots > 1 ? "s" : ""})`;
    }

    const effectiveTotalEmployees =
      !isCrmTeam && needsBasePlan
        ? Math.max(10, employeeLimit || 0)
        : employeeLimit || 3;

    const checkoutPayload = {
      orgId: org.id,
      targetPlanNames,
      planDisplayName: planDisplay,
      billingCycle,
      extraEmployeesToAdd: 0,
      extraPlatformEmployeesToAdd: 0,
      extraCrmMembersToAdd: isCrmTeam ? chargeableAddonSlots : 0,
      taskEmployeesToAdd: isTask ? chargeableAddonSlots : 0,
      expenseEmployeesToAdd: isExpense ? chargeableAddonSlots : 0,
      totalEmployeesToSend: effectiveTotalEmployees,
      promoCode: "",
      validCoupon: null,
      subtotalRupees,
      gstRupees,
      finalAmountRupees,
      finalAmountPaise,
      isOnlyAddingExtraEmployees: false,
      isAddonOnlyPurchase: !needsBasePlan,
      addonBillingMonths,
      syncedPeriodEnd: hasActivePaidPlan && !needsBasePlan ? activePeriodEnd : null,
      // Allow switching between Yearly and Monthly directly on CheckoutPage when base plan is included
      allowBillingCycleSwitch: needsBasePlan,
      basePlanMonthlyRupees: needsBasePlan ? basePlanPrices.monthly : 0,
      basePlanYearlyRupees: needsBasePlan ? basePlanPrices.yearly : 0,
      addonMonthlyRateRupees: monthlyAddonRate,
      addonSlotCount: chargeableAddonSlots,
    };

    sessionStorage.setItem("assay_checkout_payload", JSON.stringify(checkoutPayload));
    setSubmitting(false);
    navigate("/checkout", { state: checkoutPayload });
  };

  const title = isTask
    ? "Task Management"
    : isExpense
      ? "Expense & Claims"
      : "CRM Sales Team Module";

  const subtitle = isTask
    ? "Assign, track, and verify daily work & project targets across your team."
    : isExpense
      ? "Streamline employee travel claims, KM logs, bills, and reimbursement payouts."
      : "Create dedicated CRM portal logins for your sales executives to manage leads, pipelines, and follow-ups.";

  const moduleName = isTask
    ? "Task Management"
    : isExpense
      ? "Expense Management"
      : "CRM Sales Team";

  const stepsList = isTask
    ? [
        {
          step: "1",
          title: needsBasePlan ? "Activate Business HR + Slots" : "Select Employee Slots",
          desc: needsBasePlan
            ? "Choose employee slots on the right — Business HR is auto-included."
            : "Choose how many employees need access and proceed to checkout.",
        },
        {
          step: "2",
          title: "Assign Access to Staff",
          desc: "Enable Task Access for selected staff in Business HR → Employees.",
        },
        {
          step: "3",
          title: "Create & Track Tasks",
          desc: "Assign tasks with due dates; staff update progress live in Attendance Portal.",
        },
      ]
    : isExpense
      ? [
          {
            step: "1",
            title: needsBasePlan ? "Activate Business HR + Slots" : "Select Employee Slots",
            desc: needsBasePlan
              ? "Choose employee slots on the right — Business HR is auto-included."
              : "Choose how many employees need access and proceed to checkout.",
          },
          {
            step: "2",
            title: "Enable Access for Staff",
            desc: "Turn on Expense Access for field staff in Business HR → Employees.",
          },
          {
            step: "3",
            title: "Review, Approve & Pay",
            desc: "Verify KM logs and bills submitted by staff, approve, and settle payouts.",
          },
        ]
      : [
          {
            step: "1",
            title: "Activate Business CRM (2 Free Logins)",
            desc: "Includes 2 free Sales Team logins; add more anytime at ₹99/month each.",
          },
          {
            step: "2",
            title: "Create Sales Executive Logins",
            desc: "Add sales executives with email, password, and pipeline permissions.",
          },
          {
            step: "3",
            title: "Track Leads & Conversions",
            desc: "Staff log into crm.aassaybiz.com while you monitor performance here.",
          },
        ];

  const minSelectable = isCrmTeam && needsBasePlan ? 2 : 1;
  const presets = isCrmTeam && needsBasePlan ? [2, 3, 5, 10, 25] : [1, 5, 10, 25, 50];

  return (
    <div className="p-3 sm:p-5 max-w-5xl mx-auto space-y-4">
      {/* Top Status Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-5 py-3.5 rounded-xl shadow-md border border-indigo-500/20">
        <div className="flex items-center gap-3.5">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              isTask
                ? "bg-purple-500/20 text-purple-300 border border-purple-400/30"
                : isExpense
                  ? "bg-teal-500/20 text-teal-300 border border-teal-400/30"
                  : "bg-blue-500/20 text-blue-300 border border-blue-400/30"
            }`}
          >
            {isTask ? (
              <CheckSquare className="w-6 h-6" />
            ) : isExpense ? (
              <Receipt className="w-6 h-6" />
            ) : (
              <Users className="w-6 h-6" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="outline" className="bg-amber-500/20 text-amber-200 border-amber-400/40 text-[11px] font-semibold">
                <Lock className="w-3 h-3 mr-1" />{" "}
                {isCrmTeam ? "Locked on Free Plan" : "Add-on Not Activated"}
              </Badge>
              <span className="text-xs text-slate-300">
                {isCrmTeam ? "0 Sales Team Slots Active" : "0 Employee Slots Active"}
              </span>
            </div>
            <h1 className="text-xl font-bold mt-1 !text-white">{title}</h1>
            <p className="text-xs text-slate-300 mt-0.5">{subtitle}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Concise Overview & How It Works */}
        <Card className="lg:col-span-7 border-border shadow-sm flex flex-col justify-between">
          <div>
            <CardHeader className="py-3 px-4 border-b bg-muted/20">
              <CardTitle className="text-base flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-primary" />
                About {moduleName}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              {/* Purpose */}
              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/40 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                  <Info className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Why Use This Module?</span>
                </div>
                <p className="text-xs text-blue-800/90 dark:text-blue-300/90 leading-relaxed">
                  {isTask
                    ? "Assign daily tasks, priorities, and deadlines to staff. Employees see tasks in their Attendance Portal and update progress (Pending → In Progress → Completed) in real time."
                    : isExpense
                      ? "Digitize employee reimbursements—staff log local KM travel, outstation trips, and upload bills from their Attendance Portal while HR verifies, approves, and settles payouts here."
                      : "Onboard sales executives with dedicated CRM Portal logins to manage leads, pipelines, and follow-ups without exposing full accounting or admin settings."}
                </p>
              </div>

              {/* Prerequisite Notice if base plan is missing */}
              {needsBasePlan && (
                <div className="px-3 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <p className="text-xs text-amber-900 dark:text-amber-200">
                    {isCrmTeam ? (
                      <>
                        <strong>Business CRM Required:</strong> Auto-included with <strong>2 FREE Sales Team members</strong> (extra at ₹{monthlyAddonRate}/mo).
                      </>
                    ) : (
                      <>
                        <strong>Business HR Required:</strong> Auto-included below so you can activate both seamlessly.
                      </>
                    )}
                  </p>
                </div>
              )}

              {/* Step-by-step How it works */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                  How It Works
                </h3>
                <div className="space-y-2">
                  {stepsList.map((item) => (
                    <div key={item.step} className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border/60 bg-card">
                      <div className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                        {item.step}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-foreground">{item.title}</p>
                        <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </div>
          <div className="px-4 py-2.5 border-t bg-muted/10 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Instant activation after payment • GST Tax Invoice generated automatically</span>
          </div>
        </Card>

        {/* Right: Direct Purchase & Employee/Member Count Selector */}
        <Card className="lg:col-span-5 border-2 border-primary/20 shadow-md flex flex-col justify-between">
          <div>
            <CardHeader className="py-3 px-4 border-b bg-primary/5">
              <div className="flex items-center justify-between">
                <Badge className="bg-primary text-primary-foreground text-[11px]">
                  <Sparkles className="w-3 h-3 mr-1" /> Instant Unlock
                </Badge>
                <span className="text-sm font-bold text-primary">
                  ₹{monthlyAddonRate}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    / {isCrmTeam ? "member" : "staff"} / mo
                  </span>
                </span>
              </div>
              <CardTitle className="text-base mt-1.5">
                {isCrmTeam ? "Select Sales Team Size" : `Purchase ${isTask ? "Task" : "Expense"} Slots`}
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 space-y-3.5">
              {/* Employee / Member Count Picker */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />{" "}
                    {isCrmTeam ? "Total Sales Team Members" : "Number of Employees"}
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    Min {minSelectable} {isCrmTeam ? "members" : "employee"}
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    onClick={() => setEmployeeCount((c) => Math.max(minSelectable, c - 1))}
                    disabled={employeeCount <= minSelectable}
                  >
                    <Minus className="w-4 h-4" />
                  </Button>
                  <Input
                    type="number"
                    min={minSelectable}
                    max={500}
                    value={employeeCount}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setEmployeeCount(isNaN(val) ? minSelectable : Math.max(minSelectable, Math.min(500, val)));
                    }}
                    className="text-center font-bold text-base h-9"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    onClick={() => setEmployeeCount((c) => Math.min(500, c + 1))}
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>

                {/* Quick Presets */}
                <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                  {presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEmployeeCount(preset)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                        employeeCount === preset
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"
                      }`}
                    >
                      {preset} {isCrmTeam ? "Members" : "Staff"}
                    </button>
                  ))}
                </div>

                {/* CRM 2 Free Mention Box */}
                {isCrmTeam && needsBasePlan && (
                  <div className="mt-1.5 p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 text-[11px] text-emerald-800 dark:text-emerald-200">
                    {employeeCount <= CRM_BASE_PORTAL_USERS_LIMIT ? (
                      <span>
                        <strong>2 Sales Team members</strong> included <strong>FREE</strong> with Business CRM.
                      </span>
                    ) : (
                      <span>
                        <strong>2 free</strong> + <strong>{chargeableAddonSlots} add-on member{chargeableAddonSlots > 1 ? "s" : ""}</strong> at ₹{monthlyAddonRate}/mo each.
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Billing Cycle Selector */}
              {needsBasePlan || !hasActivePaidPlan ? (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                    <span>Billing Cycle</span>
                    <span className="text-[11px] font-medium text-emerald-600 normal-case">Yearly recommended</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBillingCycle("yearly")}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-all ${
                        billingCycle === "yearly"
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground hover:bg-muted/50"
                      }`}
                    >
                      Yearly (12 Months)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle("monthly")}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-all ${
                        billingCycle === "monthly"
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground hover:bg-muted/50"
                      }`}
                    >
                      Monthly (1 Month)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-xs bg-muted/50 border border-border rounded-lg p-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-muted-foreground block">Synced with Active Plan</span>
                    {activePeriodEnd && (
                      <span className="text-[11px] font-semibold text-indigo-600">
                        Valid till {new Date(activePeriodEnd).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </span>
                    )}
                  </div>
                  <Badge variant="secondary" className="capitalize shrink-0">
                    {billingCycle} ({addonBillingMonths} mo{addonBillingMonths > 1 ? "s" : ""})
                  </Badge>
                </div>
              )}

              {/* Price Summary */}
              <div className="rounded-xl bg-muted/40 border border-border p-3 space-y-1.5 text-xs">
                {needsBasePlan && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      {requiredBasePlanName} ({billingCycle === "yearly" ? "Yearly" : "Monthly"})
                    </span>
                    <span className="font-medium text-foreground">₹{basePlanCostRupees.toLocaleString("en-IN")}</span>
                  </div>
                )}

                {chargeableAddonSlots > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      {chargeableAddonSlots} {isCrmTeam ? "Extra Member" : "Staff"} × ₹{monthlyAddonRate} ×{" "}
                      {addonBillingMonths} mo{addonBillingMonths > 1 ? "s" : ""}
                    </span>
                    <span className="font-medium text-foreground">₹{addonCostRupees.toLocaleString("en-IN")}</span>
                  </div>
                ) : (
                  isCrmTeam &&
                  needsBasePlan && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-300 text-xs">
                      <span>2 Sales Team Members</span>
                      <span className="font-semibold">Included FREE</span>
                    </div>
                  )
                )}

                <div className="flex justify-between text-muted-foreground">
                  <span>GST (18%)</span>
                  <span className="font-medium text-foreground">₹{gstRupees.toLocaleString("en-IN")}</span>
                </div>
                <div className="border-t border-border pt-1.5 flex justify-between items-center font-bold text-sm">
                  <span>Total Payable</span>
                  <span className="text-primary text-base">₹{finalAmountRupees.toLocaleString("en-IN")}</span>
                </div>
              </div>
            </CardContent>
          </div>

          <div className="p-4 pt-0">
            <Button
              type="button"
              onClick={handleProceedToBilling}
              disabled={submitting}
              className="w-full h-10 text-sm font-bold shadow-md bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white"
            >
              {submitting
                ? "Redirecting..."
                : needsBasePlan
                  ? `Activate ${requiredBasePlanName} & Go to Billing`
                  : `Purchase ${chargeableAddonSlots} Slot${chargeableAddonSlots > 1 ? "s" : ""} & Go to Billing`}
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
