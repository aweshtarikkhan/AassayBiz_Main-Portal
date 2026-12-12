import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import type { DateRange } from "react-day-picker";
import {
  Receipt,
  FileSpreadsheet,
  Search,
  RefreshCw,
  IndianRupee,
  Building2,
  Calendar,
  CheckCircle2,
  Copy,
  Check,
  Tag,
  ArrowUpDown,
  Filter,
  ExternalLink,
  ShieldCheck,
  Users,
  Download,
  Mail,
  Phone,
  MapPin,
  CreditCard,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";
import {
  downloadSubscriptionInvoicePDF,
  SubscriptionInvoiceData,
} from "@/lib/subscription-invoice-pdf";

export interface SubscriptionInvoiceRecord {
  id: string;
  subId: string;
  invoiceNumber: string;
  orderId: string;
  paymentId: string;
  paymentDate: string;
  orgId: string;
  companyName: string;
  gstin: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingAddress: string;
  billingState: string;
  planName: string;
  planKey: string;
  billingCycle: "monthly" | "yearly";
  periodStart?: string;
  periodEnd?: string;
  baseAmount: number;
  gstAmount: number;
  totalAmount: number;
  couponCode: string;
  discountAmount: number;
  status: string;
  rawAuditNotes: any;
}

interface PlatformInvoicesManagerProps {
  initialOrganizations?: any[];
}

export function PlatformInvoicesManager({ initialOrganizations }: PlatformInvoicesManagerProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState<SubscriptionInvoiceRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [cycleFilter, setCycleFilter] = useState<string>("all");
  const [dateFilterMode, setDateFilterMode] = useState<"all" | "month" | "custom">("all");
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>("");
  const [customRange, setCustomRange] = useState<DateRange | undefined>(undefined);
  const [calendarOpen, setCalendarOpen] = useState<boolean>(false);
  const [pickerYear, setPickerYear] = useState<number>(() => new Date().getFullYear());
  const [selectedInvoice, setSelectedInvoice] = useState<SubscriptionInvoiceRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const toLocalYMD = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const handleRangeSelect = (range: DateRange | undefined) => {
    setCustomRange(range);
    setDateFilterMode("custom");
    setCustomFrom(range?.from ? toLocalYMD(range.from) : "");
    setCustomTo(range?.to ? toLocalYMD(range.to) : range?.from ? toLocalYMD(range.from) : "");
  };

  const monthNamesShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthNamesFull = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const calendarDisplayLabel = useMemo(() => {
    const [yr, mo] = selectedMonth.split("-").map(Number);
    const monthLabel =
      yr && mo && monthNamesFull[mo - 1]
        ? `${monthNamesFull[mo - 1]}, ${yr}`
        : selectedMonth;

    if (dateFilterMode === "custom") {
      if (customRange?.from && customRange?.to) {
        const fromStr = customRange.from.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
        const toStr = customRange.to.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
        return `${fromStr} – ${toStr}`;
      }
      if (customRange?.from) {
        return `${customRange.from.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} – ...`;
      }
      return "Select Date Range";
    }
    if (dateFilterMode === "all") {
      return `All (${monthLabel})`;
    }
    return monthLabel;
  }, [dateFilterMode, selectedMonth, customRange]);

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      // 1. Fetch all subscriptions
      const { data: subsData, error: subsErr } = await supabase
        .from("subscriptions")
        .select(`
          id,
          org_id,
          plan_id,
          billing_cycle,
          status,
          current_period_start,
          current_period_end,
          razorpay_order_id,
          razorpay_payment_id,
          coupon_id,
          discounted_price,
          admin_notes,
          created_at,
          updated_at
        `)
        .order("created_at", { ascending: false });

      if (subsErr) {
        console.error("Error fetching subscriptions:", subsErr);
      }

      // 2. Fetch plans
      const { data: plansData } = await supabase
        .from("plans")
        .select("id, name, display_name, price_monthly, price_yearly");

      const planMap = new Map<string, any>();
      (plansData || []).forEach((p: any) => {
        planMap.set(p.id, p);
        planMap.set(p.name?.toLowerCase(), p);
      });

      // 3. Fetch organizations (or fallback to initialOrganizations)
      let orgsList: any[] = initialOrganizations || [];
      if (!orgsList || orgsList.length === 0) {
        const { data: orgsData } = await supabase
          .from("organizations")
          .select("id, name, gst_number, tax_id, email, phone, address, created_at");
        if (orgsData) orgsList = orgsData;
      }

      const orgMap = new Map<string, any>();
      orgsList.forEach((o: any) => {
        orgMap.set(o.id, o);
      });

      // 4. Fetch coupons
      let couponMap = new Map<string, any>();
      try {
        const { data: couponsData } = await supabase.from("coupons").select("id, code, discount_type, discount_value");
        (couponsData || []).forEach((c: any) => {
          couponMap.set(c.id, c);
          if (c.code) couponMap.set(c.code.toUpperCase(), c);
        });
      } catch (cErr) {
        // coupons table may be restricted or optional
      }

      // 4b. Fetch captured Razorpay payments via Edge Function for exact amount & missing-history reconciliation
      let rzpPayments: any[] = [];
      try {
        const { data: rzpRes } = await supabase.functions.invoke("create_razorpay_order", {
          body: { action: "list_captured_payments" },
        });
        if (rzpRes?.success && Array.isArray(rzpRes.payments)) {
          rzpPayments = rzpRes.payments;
        }
      } catch (rzpErr) {
        console.warn("Razorpay reconciliation skipped:", rzpErr);
      }

      const rzpByPaymentId = new Map<string, any>();
      const rzpByOrderId = new Map<string, any>();
      rzpPayments.forEach((p: any) => {
        if (p?.id) rzpByPaymentId.set(p.id, p);
        if (p?.order_id) rzpByOrderId.set(p.order_id, p);
      });

      // 5. Parse and filter strictly for real purchases
      const records: SubscriptionInvoiceRecord[] = [];
      const claimedRzpKeys = new Set<string>();
      const rzpRecordByKey = new Map<string, SubscriptionInvoiceRecord>();

      // Helper to check if a subscription row matches the plan_names recorded in its audit/Razorpay notes
      const getRowPriority = (s: any) => {
        let auditObj: any = null;
        try {
          if (typeof s.admin_notes === "string" && s.admin_notes.trim().startsWith("{")) {
            auditObj = JSON.parse(s.admin_notes);
          } else if (typeof s.admin_notes === "object" && s.admin_notes !== null) {
            auditObj = s.admin_notes;
          }
        } catch {}
        const plan = planMap.get(s.plan_id);
        const pKey = (plan?.name || s.plan_name || "").toLowerCase();
        const auditPlans: string[] = Array.isArray(auditObj?.plan_names)
          ? auditObj.plan_names.map((x: any) => String(x).toLowerCase())
          : [];
        const matchesAuditPlan = auditPlans.length > 0 && auditPlans.some((ap) => pKey && (ap === pKey || pKey.includes(ap)));
        return matchesAuditPlan ? 1 : 0;
      };

      const orderedSubs = [...(subsData || [])].sort((a, b) => {
        const prioDiff = getRowPriority(b) - getRowPriority(a);
        if (prioDiff !== 0) return prioDiff;
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });

      orderedSubs.forEach((s: any) => {
        // Parse admin_notes if present (CheckoutPage stores consentAuditLog here)
        let audit: any = null;
        try {
          if (typeof s.admin_notes === "string" && s.admin_notes.trim().startsWith("{")) {
            audit = JSON.parse(s.admin_notes);
          } else if (typeof s.admin_notes === "object" && s.admin_notes !== null) {
            audit = s.admin_notes;
          }
        } catch (e) {
          // not valid JSON
        }

        const org = orgMap.get(s.org_id);
        const plan = planMap.get(s.plan_id);

        const razorpayPaymentId = s.razorpay_payment_id || audit?.razorpay_payment_id || "";
        const razorpayOrderId = s.razorpay_order_id || audit?.razorpay_order_id || "";
        const couponId = s.coupon_id;
        const couponApplied = audit?.coupon_applied;

        // STRICT FILTER:
        // Must be an actual purchase via Razorpay (with payment ID / order ID) OR a coupon purchase.
        // Must NOT be a free plan or manual admin override where no payment or coupon was used.
        const isCouponCheckout = Boolean(
          couponId ||
          couponApplied ||
          razorpayPaymentId.startsWith("COUPON_FREE") ||
          razorpayOrderId.startsWith("COUPON_FREE")
        );

        const isRealRazorpay = Boolean(
          (razorpayPaymentId && razorpayPaymentId !== "FREE_PLAN" && !razorpayPaymentId.startsWith("ADMIN_")) ||
          (razorpayOrderId && razorpayOrderId !== "FREE_PLAN" && !razorpayOrderId.startsWith("ADMIN_")) ||
          audit?.event === "PURCHASE_CONSENT_LOGGED"
        );

        // Exclude if neither real Razorpay nor coupon checkout
        if (!isRealRazorpay && !isCouponCheckout) {
          return;
        }

        // Exclude if it's explicitly marked as free and has no transaction evidence
        if (s.plan_name === "free" && !razorpayPaymentId && !isCouponCheckout) {
          return;
        }

        // Resolve Company Name
        const companyName = audit?.company_name || org?.name || "Business (" + s.org_id.slice(0, 8) + ")";

        // Resolve GST Number:
        // Priority 1: GST from checkout consent / statutory notes
        // Priority 2: Fallback to organization profile gst_number or tax_id
        // Priority 3: "Unregistered / N/A"
        let resolvedGstin = "Unregistered / N/A";
        if (audit?.gstin && !audit.gstin.toLowerCase().includes("unregistered") && audit.gstin.trim() !== "") {
          resolvedGstin = audit.gstin.trim().toUpperCase();
        } else if (org?.gst_number && org.gst_number.trim() !== "") {
          resolvedGstin = org.gst_number.trim().toUpperCase();
        } else if (org?.tax_id && org.tax_id.trim() !== "") {
          resolvedGstin = org.tax_id.trim().toUpperCase();
        }

        // Resolve Customer Info
        const customerName = audit?.user_full_name || org?.owner?.name || org?.name || "-";
        const customerEmail = audit?.user_email || org?.email || org?.owner?.email || "-";
        const customerPhone = audit?.user_phone || org?.phone || "-";
        const billingAddress = audit?.billing_address || org?.address || "-";
        const billingState = audit?.state || (audit?.is_mp ? "Madhya Pradesh" : "-");

        // Resolve Plan Details
        const billingCycle: "monthly" | "yearly" = s.billing_cycle === "yearly" ? "yearly" : "monthly";
        const planDisplayName = plan?.display_name || audit?.plan_names?.[0] || s.plan_name || "Business Subscription";
        const planKey = (plan?.name || s.plan_name || "suite").toLowerCase();

        // Resolve Coupon Details
        const couponRow = couponMap.get(couponId) || (couponApplied ? couponMap.get(String(couponApplied).toUpperCase()) : null);
        let couponCodeStr = "None";
        if (couponApplied) {
          couponCodeStr = String(couponApplied).toUpperCase();
        } else if (couponRow?.code) {
          couponCodeStr = String(couponRow.code).toUpperCase();
        } else if (isCouponCheckout) {
          couponCodeStr = "100% OFF COUPON";
        }
        const discountAmount = Number(audit?.discount_inr) || 0;

        // Deduplicate shared Razorpay Order/Payment IDs across multiple subscription rows:
        // If another row already claimed this Razorpay payment/order, this secondary row was either
        // overwritten during a later add-on/upgrade (e.g. an earlier ₹0 coupon activation) or part of a multi-plan checkout.
        const rzpKey =
          (razorpayPaymentId && !razorpayPaymentId.startsWith("COUPON_FREE") ? razorpayPaymentId : "") ||
          (razorpayOrderId && !razorpayOrderId.startsWith("COUPON_FREE") ? razorpayOrderId : "");

        if (rzpKey && claimedRzpKeys.has(rzpKey)) {
          const primaryRec = rzpRecordByKey.get(rzpKey);
          const auditPlans: string[] = Array.isArray(audit?.plan_names)
            ? audit.plan_names.map((x: any) => String(x).toLowerCase())
            : [];
          const inSameAuditOrder =
            auditPlans.length > 1 && auditPlans.some((ap) => planKey && (ap === planKey || planKey.includes(ap)));
          const timeDiffMs = primaryRec
            ? Math.abs(new Date(s.created_at || 0).getTime() - new Date(primaryRec.paymentDate || 0).getTime())
            : 0;

          if (inSameAuditOrder && timeDiffMs < 5 * 60 * 1000 && primaryRec) {
            if (!primaryRec.planName.includes(planDisplayName)) {
              primaryRec.planName = `${primaryRec.planName}, ${planDisplayName}`;
            }
            return;
          }

          // Otherwise this row was a separate ₹0 / coupon activation whose order_id was later overwritten
          const fallbackCouponOrderId = `COUPON_FREE_${s.id.slice(0, 8).toUpperCase()}`;
          records.push({
            id: s.id,
            subId: s.id,
            invoiceNumber: "",
            orderId: fallbackCouponOrderId,
            paymentId: "COUPON_FREE",
            paymentDate: s.created_at || s.current_period_start,
            orgId: s.org_id,
            companyName,
            gstin: resolvedGstin,
            customerName,
            customerEmail,
            customerPhone,
            billingAddress,
            billingState,
            planName: planDisplayName,
            planKey,
            billingCycle,
            periodStart: s.current_period_start || s.created_at,
            periodEnd: s.current_period_end || undefined,
            baseAmount: 0,
            gstAmount: 0,
            totalAmount: 0,
            couponCode: couponCodeStr !== "None" ? couponCodeStr : "100% OFF COUPON",
            discountAmount,
            status: "Paid",
            rawAuditNotes: audit,
          });
          return;
        }

        // Resolve Amounts:
        // Priority 1: Live captured Razorpay payment amount (exact actual INR paid after coupon)
        // Priority 2: Consent audit total_amount_inr
        // Priority 3: subscriptions.discounted_price (including explicit 0 for ₹0 coupon checkouts)
        // Priority 4: Plan price with coupon discount applied, else standard plan price + 18% GST
        const matchedRzp = rzpByPaymentId.get(razorpayPaymentId) || rzpByOrderId.get(razorpayOrderId);
        let totalPaid = 0;
        if (matchedRzp && matchedRzp.amount_inr !== undefined && matchedRzp.amount_inr !== null) {
          totalPaid = Number(matchedRzp.amount_inr);
        } else if (audit?.total_amount_inr !== undefined && audit?.total_amount_inr !== null) {
          totalPaid = Number(audit.total_amount_inr);
        } else if (s.discounted_price !== undefined && s.discounted_price !== null) {
          totalPaid = Number(s.discounted_price);
        } else if (isCouponCheckout && (razorpayPaymentId.startsWith("COUPON_FREE") || discountAmount > 0)) {
          totalPaid = 0;
        } else {
          const planMonthly = Number(plan?.price_monthly) || 599;
          const planYearly = Number(plan?.price_yearly) || (planMonthly * 12);
          const basePrice = billingCycle === "yearly" ? planYearly : planMonthly;
          const grossBeforeCoupon = Math.round(basePrice * 1.18);
          if (couponRow) {
            if (couponRow.discount_type === "percentage") {
              totalPaid = Math.max(0, Math.round(grossBeforeCoupon * (1 - Number(couponRow.discount_value || 0) / 100)));
            } else {
              totalPaid = Math.max(0, Math.round(grossBeforeCoupon - Number(couponRow.discount_value || 0)));
            }
          } else {
            totalPaid = grossBeforeCoupon;
          }
        }

        // GST & Base calculation (standard 18% GST inclusive)
        let baseAmount = 0;
        let gstAmount = 0;
        if (totalPaid > 0) {
          baseAmount = +(totalPaid / 1.18).toFixed(2);
          gstAmount = +(totalPaid - baseAmount).toFixed(2);
        }

        const paymentDate = audit?.consent_timestamp || audit?.verified_at || s.current_period_start || s.created_at;
        const displayOrderId = razorpayOrderId || audit?.razorpay_order_id || `SUB-ORD-${s.id.slice(0, 8).toUpperCase()}`;
        const displayPaymentId = razorpayPaymentId || audit?.razorpay_payment_id || (isCouponCheckout ? "COUPON_APPLIED" : "-");
        const explicitInvoiceNo = audit?.invoice_number || audit?.invoice_no || (s as any)?.invoice_number || (s as any)?.invoice_no || "";

        const newRecord: SubscriptionInvoiceRecord = {
          id: s.id,
          subId: s.id,
          invoiceNumber: explicitInvoiceNo,
          orderId: displayOrderId,
          paymentId: displayPaymentId,
          paymentDate,
          orgId: s.org_id,
          companyName,
          gstin: resolvedGstin,
          customerName,
          customerEmail,
          customerPhone,
          billingAddress,
          billingState,
          planName: planDisplayName,
          planKey,
          billingCycle,
          periodStart: s.current_period_start || paymentDate,
          periodEnd: s.current_period_end || undefined,
          baseAmount,
          gstAmount,
          totalAmount: totalPaid,
          couponCode: couponCodeStr,
          discountAmount,
          status: "Paid",
          rawAuditNotes: audit,
        };

        if (rzpKey) {
          claimedRzpKeys.add(rzpKey);
          rzpRecordByKey.set(rzpKey, newRecord);
        }
        records.push(newRecord);
      });

      // 5b. Include any captured Razorpay payments whose subscription row was later overwritten (e.g. upgrades/renewals)
      const existingPaymentIds = new Set(records.map((r) => r.paymentId).filter((id) => id && id !== "-"));
      const existingOrderIds = new Set(records.map((r) => r.orderId).filter(Boolean));
      const cleanLast10 = (v: any) => String(v || "").replace(/\D/g, "").slice(-10);

      rzpPayments.forEach((p: any) => {
        if (!p?.id || existingPaymentIds.has(p.id) || (p.order_id && existingOrderIds.has(p.order_id))) {
          return;
        }
        const notes = p.notes || {};
        const pPhone = cleanLast10(p.contact);
        const pEmail = String(p.email || "").trim().toLowerCase();
        const matchedOrg =
          (notes.org_id ? orgMap.get(notes.org_id) : null) ||
          orgsList.find((o: any) => {
            if (pEmail && String(o.email || "").trim().toLowerCase() === pEmail) return true;
            if (pPhone && cleanLast10(o.phone) === pPhone) return true;
            return false;
          }) ||
          null;

        const rzpGstin =
          matchedOrg?.gst_number?.trim() ||
          matchedOrg?.tax_id?.trim() ||
          "Unregistered / N/A";

        const totalPaid = Number(p.amount_inr || 0);
        const baseAmount = totalPaid > 0 ? +(totalPaid / 1.18).toFixed(2) : 0;
        const gstAmount = totalPaid > 0 ? +(totalPaid - baseAmount).toFixed(2) : 0;
        const cycle: "monthly" | "yearly" = notes.billing_cycle === "monthly" ? "monthly" : "yearly";
        const planLabel = notes.plan_names || notes.plan_name || "Business Subscription";

        records.push({
          id: `rzp_${p.id}`,
          subId: `rzp_${p.id}`,
          invoiceNumber: "",
          orderId: p.order_id || `RZP-${p.id}`,
          paymentId: p.id,
          paymentDate: p.created_at || new Date().toISOString(),
          orgId: matchedOrg?.id || notes.org_id || "razorpay",
          companyName: matchedOrg?.name || notes.company_name || p.email || p.contact || "Razorpay Customer",
          gstin: rzpGstin.toUpperCase ? (rzpGstin.includes("Unregistered") ? rzpGstin : rzpGstin.toUpperCase()) : "Unregistered / N/A",
          customerName: matchedOrg?.owner?.name || matchedOrg?.name || p.email || "-",
          customerEmail: matchedOrg?.email || p.email || "-",
          customerPhone: matchedOrg?.phone || p.contact || "-",
          billingAddress: matchedOrg?.address || "-",
          billingState: "-",
          planName: Array.isArray(planLabel) ? planLabel.join(", ") : String(planLabel),
          planKey: String(Array.isArray(planLabel) ? planLabel[0] : planLabel).toLowerCase(),
          billingCycle: cycle,
          periodStart: p.created_at || new Date().toISOString(),
          baseAmount,
          gstAmount,
          totalAmount: totalPaid,
          couponCode: notes.coupon_code ? String(notes.coupon_code).toUpperCase() : (totalPaid < 50 ? "COUPON" : "None"),
          discountAmount: 0,
          status: "Paid",
          rawAuditNotes: notes,
        });
      });

      // Assign deterministic chronological Invoice No. (AB-INV-YYYY-0001) when not explicitly stored
      records.sort((a, b) => new Date(a.paymentDate).getTime() - new Date(b.paymentDate).getTime());
      const yearSeq: Record<string, number> = {};
      records.forEach((rec) => {
        if (!rec.invoiceNumber) {
          const yr = String(new Date(rec.paymentDate || Date.now()).getFullYear() || new Date().getFullYear());
          yearSeq[yr] = (yearSeq[yr] || 0) + 1;
          rec.invoiceNumber = `AB-INV-${yr}-${String(yearSeq[yr]).padStart(4, "0")}`;
        }
      });

      // Sort by paymentDate descending for display
      records.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
      setInvoices(records);
    } catch (err: any) {
      console.error("Failed to load invoice records:", err);
      toast({
        title: "Error loading invoices",
        description: err.message || "Failed to load subscription invoice records.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [initialOrganizations]);

  // Filtered Records
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      // Plan filter
      if (planFilter !== "all" && !inv.planKey.includes(planFilter)) {
        return false;
      }
      // Cycle filter
      if (cycleFilter !== "all" && inv.billingCycle !== cycleFilter) {
        return false;
      }
      // Date / Month / Custom Range filter
      if (dateFilterMode === "month" && selectedMonth) {
        const invMonth = inv.paymentDate ? toLocalYMD(new Date(inv.paymentDate)).slice(0, 7) : "";
        if (invMonth !== selectedMonth) return false;
      } else if (dateFilterMode === "custom") {
        const invDateStr = inv.paymentDate ? toLocalYMD(new Date(inv.paymentDate)) : "";
        if (customFrom && (!invDateStr || invDateStr < customFrom)) return false;
        if (customTo && (!invDateStr || invDateStr > customTo)) return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesCompany = inv.companyName.toLowerCase().includes(q);
        const matchesGstin = inv.gstin.toLowerCase().includes(q);
        const matchesInvNo = inv.invoiceNumber.toLowerCase().includes(q);
        const matchesOrderId = inv.orderId.toLowerCase().includes(q);
        const matchesPaymentId = inv.paymentId.toLowerCase().includes(q);
        const matchesEmail = inv.customerEmail.toLowerCase().includes(q);
        const matchesPlan = inv.planName.toLowerCase().includes(q);
        const matchesPhone = inv.customerPhone.toLowerCase().includes(q);
        return (
          matchesCompany ||
          matchesGstin ||
          matchesInvNo ||
          matchesOrderId ||
          matchesPaymentId ||
          matchesEmail ||
          matchesPlan ||
          matchesPhone
        );
      }
      return true;
    });
  }, [invoices, searchQuery, planFilter, cycleFilter, dateFilterMode, selectedMonth, customFrom, customTo]);

  // Summary Metrics
  const totalRevenue = useMemo(() => {
    return filteredInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
  }, [filteredInvoices]);

  const totalGst = useMemo(() => {
    return filteredInvoices.reduce((sum, inv) => sum + inv.gstAmount, 0);
  }, [filteredInvoices]);

  const totalBase = useMemo(() => {
    return filteredInvoices.reduce((sum, inv) => sum + inv.baseAmount, 0);
  }, [filteredInvoices]);

  // Export to Excel function
  const handleExportToExcel = () => {
    if (filteredInvoices.length === 0) {
      toast({
        title: "No Invoices to Export",
        description: "There are no invoice records matching the current filters.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Prepare clean formatted rows for Excel
      const excelData = filteredInvoices.map((inv, idx) => ({
        "S.No.": idx + 1,
        "Invoice No.": inv.invoiceNumber,
        "Order ID": inv.orderId,
        "Payment ID": inv.paymentId,
        "Payment Date": new Date(inv.paymentDate).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        "Company Name": inv.companyName,
        "GSTIN / Tax ID": inv.gstin,
        "Contact Person": inv.customerName,
        "Email Address": inv.customerEmail,
        "Mobile Number": inv.customerPhone,
        "Plan Purchased": inv.planName,
        "Billing Cycle": inv.billingCycle.toUpperCase(),
        "Taxable Amount (₹)": inv.baseAmount,
        "GST Paid (18%) (₹)": inv.gstAmount,
        "Total Amount Paid (₹)": inv.totalAmount,
        "Coupon Applied": inv.couponCode,
        "Discount (₹)": inv.discountAmount,
        "Billing State": inv.billingState,
        "Status": "PAID",
      }));

      const worksheet = XLSX.utils.json_to_sheet(excelData);

      // Auto-fit column widths
      const colWidths = [
        { wch: 6 },  // S.No
        { wch: 20 }, // Invoice No.
        { wch: 24 }, // Order ID
        { wch: 24 }, // Payment ID
        { wch: 20 }, // Date
        { wch: 28 }, // Company Name
        { wch: 20 }, // GSTIN
        { wch: 20 }, // Contact Person
        { wch: 26 }, // Email
        { wch: 15 }, // Phone
        { wch: 22 }, // Plan
        { wch: 14 }, // Cycle
        { wch: 18 }, // Taxable
        { wch: 18 }, // GST
        { wch: 20 }, // Total Paid
        { wch: 16 }, // Coupon
        { wch: 14 }, // Discount
        { wch: 18 }, // State
        { wch: 10 }, // Status
      ];
      worksheet["!cols"] = colWidths;

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Subscription Invoices");

      const todayStr = new Date().toISOString().slice(0, 10);
      const rangeSuffix =
        dateFilterMode === "month" && selectedMonth
          ? selectedMonth
          : dateFilterMode === "custom" && (customFrom || customTo)
            ? `${customFrom || "start"}_to_${customTo || todayStr}`
            : todayStr;
      XLSX.writeFile(workbook, `AassayBiz_Subscription_Invoices_${rangeSuffix}.xlsx`);

      toast({
        title: "Excel Export Downloaded",
        description: `Successfully exported ${filteredInvoices.length} business invoice records to Excel.`,
      });
    } catch (exportErr: any) {
      console.error("Excel export error:", exportErr);
      toast({
        title: "Export Failed",
        description: exportErr.message || "Could not generate Excel spreadsheet.",
        variant: "destructive",
      });
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast({ title: "Copied", description: `${text} copied to clipboard.` });
  };

  const handleDownloadInvoicePdf = (inv: SubscriptionInvoiceRecord) => {
    try {
      const pDate = inv.paymentDate ? new Date(inv.paymentDate) : new Date();
      const endDate = new Date(pDate);
      if (inv.billingCycle === "yearly") {
        endDate.setFullYear(endDate.getFullYear() + 1);
      } else {
        endDate.setMonth(endDate.getMonth() + 1);
      }
      const fmtDate = (d: Date) =>
        d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

      const billingAddrStr =
        typeof inv.billingAddress === "object" && inv.billingAddress !== null
          ? [
              (inv.billingAddress as any).street,
              (inv.billingAddress as any).city,
              (inv.billingAddress as any).state,
              (inv.billingAddress as any).zip,
            ]
              .filter(Boolean)
              .join(", ")
          : String(inv.billingAddress || "");

      const pdfPayload: SubscriptionInvoiceData = {
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: fmtDate(pDate),
        billingCycle: inv.billingCycle,
        planNames: [inv.planKey || "suite"],
        planDisplayName: inv.planName || "Aassay Biz Software Subscription",
        periodStart: fmtDate(pDate),
        periodEnd: fmtDate(endDate),
        customerName: inv.customerName !== "-" ? inv.customerName : inv.companyName,
        customerEmail: inv.customerEmail !== "-" ? inv.customerEmail : "",
        customerPhone: inv.customerPhone !== "-" ? inv.customerPhone : undefined,
        organizationName: inv.companyName,
        customerGstin:
          inv.gstin && !inv.gstin.includes("Unregistered") ? inv.gstin : undefined,
        customerState: inv.billingState !== "-" ? inv.billingState : undefined,
        billingAddress: billingAddrStr && billingAddrStr !== "-" ? billingAddrStr : undefined,
        totalAmount: inv.totalAmount,
        subtotal: inv.baseAmount,
        taxAmount: inv.gstAmount,
        discount: inv.discountAmount || undefined,
        paymentMethod: "Razorpay",
        razorpayPaymentId: inv.paymentId,
        razorpayOrderId: inv.orderId,
      };
      downloadSubscriptionInvoicePDF(pdfPayload);
      toast({
        title: "Invoice PDF Downloaded",
        description: `${inv.invoiceNumber}.pdf downloaded successfully.`,
      });
    } catch (err: any) {
      toast({
        title: "PDF Download Failed",
        description: err.message || "Could not generate PDF.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Description */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shadow-xs">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Subscription Invoices & Statutory Orders
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Real customer purchases made through Razorpay & promotional coupon redemptions with statutory GST breakdown.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            onClick={fetchInvoices}
            variant="outline"
            size="sm"
            disabled={loading}
            className="h-10 px-3.5 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50 shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin text-emerald-600" : ""}`} />
            Refresh
          </Button>

          <Button
            onClick={handleExportToExcel}
            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md shadow-emerald-600/20 flex items-center gap-2 cursor-pointer transition-all"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export to Excel ({filteredInvoices.length})</span>
          </Button>
        </div>
      </div>

      {/* 4 Summary KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Collected Revenue */}
        <Card className="border-slate-200 shadow-xs rounded-2xl bg-white overflow-hidden">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Total Revenue Collected
                </p>
                <h3 className="text-2xl sm:text-3xl font-black text-slate-900 font-mono mt-1">
                  ₹{totalRevenue.toLocaleString("en-IN")}
                </h3>
                <p className="text-[11px] text-emerald-600 font-semibold mt-1 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> From {filteredInvoices.length} paid transactions
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 shadow-inner">
                <IndianRupee className="w-6 h-6" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Total GST Collected */}
        <Card className="border-slate-200 shadow-xs rounded-2xl bg-white overflow-hidden">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Total GST Collected (18%)
                </p>
                <h3 className="text-2xl sm:text-3xl font-black text-purple-700 font-mono mt-1">
                  ₹{totalGst.toLocaleString("en-IN")}
                </h3>
                <p className="text-[11px] text-purple-600 font-medium mt-1">
                  Taxable Base: ₹{totalBase.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0 shadow-inner">
                <Receipt className="w-6 h-6" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Paid Purchases Count */}
        <Card className="border-slate-200 shadow-xs rounded-2xl bg-white overflow-hidden">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Paid Purchases / Invoices
                </p>
                <h3 className="text-2xl sm:text-3xl font-black text-slate-900 font-mono mt-1">
                  {filteredInvoices.length}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium mt-1">
                  {invoices.length > filteredInvoices.length
                    ? `${invoices.length - filteredInvoices.length} filtered out`
                    : "Zero manual trial accounts"}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 shadow-inner">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Average Order Value */}
        <Card className="border-slate-200 shadow-xs rounded-2xl bg-white overflow-hidden">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Average Order Value
                </p>
                <h3 className="text-2xl sm:text-3xl font-black text-slate-900 font-mono mt-1">
                  ₹
                  {filteredInvoices.length > 0
                    ? Math.round(totalRevenue / filteredInvoices.length).toLocaleString("en-IN")
                    : "0"}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium mt-1">
                  Annual + Monthly Blended
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 shadow-inner">
                <Building2 className="w-6 h-6" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <Card className="border-slate-200 shadow-xs rounded-2xl bg-white">
        <CardContent className="p-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative w-full md:w-96">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Search by company, GSTIN, payment ID, order ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9.5 pr-4 h-10 rounded-xl border-slate-200 text-xs sm:text-sm bg-slate-50/50 focus:bg-white"
              />
            </div>

            {/* Filter Dropdowns */}
            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              {/* Plan Filter */}
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <Filter className="w-3.5 h-3.5" />
                <span>Plan:</span>
                <select
                  value={planFilter}
                  onChange={(e) => setPlanFilter(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer focus:outline-none"
                >
                  <option value="all">All Plans</option>
                  <option value="suite">Business Suite</option>
                  <option value="accounting">Accounting</option>
                  <option value="hr">HR & Payroll</option>
                  <option value="crm">CRM</option>
                  <option value="promotion">Promotion</option>
                </select>
              </div>

              {/* Cycle Filter */}
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <span>Cycle:</span>
                <select
                  value={cycleFilter}
                  onChange={(e) => setCycleFilter(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer focus:outline-none"
                >
                  <option value="all">All Cycles</option>
                  <option value="yearly">Yearly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>

              {/* Unified Always-Visible Calendar / Date Range Filter */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 font-medium">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <select
                  value={dateFilterMode}
                  onChange={(e) => {
                    const mode = e.target.value as "all" | "month" | "custom";
                    setDateFilterMode(mode);
                    if (mode === "month" || mode === "custom") {
                      setCalendarOpen(true);
                    }
                  }}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer focus:outline-none"
                >
                  <option value="all">All Dates</option>
                  <option value="month">Month Wise</option>
                  <option value="custom">Custom Date</option>
                </select>

                <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      type="button"
                      className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                        dateFilterMode === "custom"
                          ? "border-blue-300 bg-blue-50/70 text-blue-800 hover:bg-blue-100/70"
                          : dateFilterMode === "month"
                            ? "border-blue-200 bg-white text-slate-800 hover:bg-slate-50"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span>{calendarDisplayLabel}</span>
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 rounded-2xl border-slate-200 shadow-xl bg-white" align="end">
                    {/* Mode Switcher Tabs inside Calendar Popover */}
                    <div className="p-2.5 border-b border-slate-100 bg-slate-50/80 rounded-t-2xl flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDateFilterMode("all");
                          setCustomFrom("");
                          setCustomTo("");
                          setCustomRange(undefined);
                        }}
                        className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          dateFilterMode === "all"
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-slate-600 hover:bg-slate-200/70"
                        }`}
                      >
                        All Dates
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateFilterMode("month")}
                        className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          dateFilterMode === "month"
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-slate-600 hover:bg-slate-200/70"
                        }`}
                      >
                        Month Wise
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateFilterMode("custom")}
                        className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          dateFilterMode === "custom"
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-slate-600 hover:bg-slate-200/70"
                        }`}
                      >
                        Custom Date
                      </button>
                    </div>

                    {/* Body: Month Grid OR Range Calendar */}
                    {dateFilterMode === "custom" ? (
                      <div className="p-2">
                        <CalendarPicker
                          mode="range"
                          selected={customRange}
                          onSelect={handleRangeSelect}
                          defaultMonth={customRange?.from || new Date()}
                          numberOfMonths={1}
                          classNames={{
                            cell: "h-9 w-9 text-center text-sm p-0 relative [&:has([aria-selected].day-range-end)]:rounded-r-md [&:has([aria-selected].day-outside)]:bg-blue-50 [&:has([aria-selected])]:bg-blue-100 first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
                            day_selected:
                              "bg-blue-600 text-white hover:bg-blue-600 hover:text-white focus:bg-blue-600 focus:text-white font-semibold",
                            day_range_end: "day-range-end bg-blue-600 text-white rounded-r-md",
                            day_range_middle:
                              "aria-selected:bg-blue-100 aria-selected:text-blue-900 hover:bg-blue-200 hover:text-blue-950 font-medium",
                            day_today: "bg-slate-100 text-slate-900 font-bold",
                          }}
                        />
                        <div className="px-2 pt-2 pb-1 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-600 font-medium">
                            {customRange?.from ? (
                              <>
                                <strong className="text-blue-700">
                                  {customRange.from.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                </strong>
                                {" → "}
                                <strong className="text-blue-700">
                                  {(customRange.to || customRange.from).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                </strong>
                              </>
                            ) : (
                              "Click start & end dates"
                            )}
                          </span>
                          <div className="flex items-center gap-1">
                            {customRange?.from && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-[11px] text-slate-500"
                                onClick={() => {
                                  setCustomRange(undefined);
                                  setCustomFrom("");
                                  setCustomTo("");
                                }}
                              >
                                Clear
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 px-3 text-[11px] bg-blue-600 hover:bg-blue-700 text-white"
                              onClick={() => setCalendarOpen(false)}
                            >
                              Apply
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 w-[272px]">
                        {/* Year Navigator */}
                        <div className="flex items-center justify-between mb-3">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-lg"
                            onClick={() => setPickerYear((y) => y - 1)}
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </Button>
                          <span className="text-sm font-bold text-slate-800">{pickerYear}</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-lg"
                            onClick={() => setPickerYear((y) => y + 1)}
                          >
                            <ChevronRight className="w-4 h-4" />
                          </Button>
                        </div>

                        {/* 12-Month Grid */}
                        <div className="grid grid-cols-3 gap-1.5">
                          {monthNamesShort.map((mName, idx) => {
                            const monthValue = `${pickerYear}-${String(idx + 1).padStart(2, "0")}`;
                            const isSelected = dateFilterMode === "month" && selectedMonth === monthValue;
                            return (
                              <button
                                key={monthValue}
                                type="button"
                                onClick={() => {
                                  setSelectedMonth(monthValue);
                                  setDateFilterMode("month");
                                  setCalendarOpen(false);
                                }}
                                className={`py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-blue-600 text-white shadow-xs"
                                    : "bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                                }`}
                              >
                                {mName}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              </div>

              {/* Clear Filters */}
              {(searchQuery || planFilter !== "all" || cycleFilter !== "all" || dateFilterMode !== "all") && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setPlanFilter("all");
                    setCycleFilter("all");
                    setDateFilterMode("all");
                    setCustomFrom("");
                    setCustomTo("");
                    setCustomRange(undefined);
                  }}
                  className="h-9 text-xs text-slate-500 hover:text-slate-800"
                >
                  Clear Filters
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Invoices Table Card */}
      <Card className="border-slate-200 shadow-xs rounded-2xl bg-white overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-slate-800">
              Purchased Invoices Records ({filteredInvoices.length})
            </span>
            <Badge variant="outline" className="text-[10px] bg-white border-slate-200 text-slate-600">
              Only Paid Accounts
            </Badge>
          </div>
          <span className="text-xs text-slate-500">
            Showing latest transactions
          </span>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="w-12 text-center text-xs font-bold text-slate-600">#</TableHead>
                <TableHead className="text-xs font-bold text-slate-600">Invoice No.</TableHead>
                <TableHead className="text-xs font-bold text-slate-600">Date & Order ID</TableHead>
                <TableHead className="text-xs font-bold text-slate-600">Company & GSTIN</TableHead>
                <TableHead className="text-xs font-bold text-slate-600">Customer Contact</TableHead>
                <TableHead className="text-xs font-bold text-slate-600">Plan & Cycle</TableHead>
                <TableHead className="text-right text-xs font-bold text-slate-600">Taxable (₹)</TableHead>
                <TableHead className="text-right text-xs font-bold text-slate-600">GST (18%) (₹)</TableHead>
                <TableHead className="text-right text-xs font-bold text-slate-600">Total Paid (₹)</TableHead>
                <TableHead className="text-xs font-bold text-slate-600">Payment ID / Coupon</TableHead>
                <TableHead className="text-center text-xs font-bold text-slate-600">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={11} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-600" />
                    <p className="text-sm font-medium">Loading subscription invoices...</p>
                  </TableCell>
                </TableRow>
              ) : filteredInvoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={11} className="py-16 text-center text-slate-500">
                    <Receipt className="w-10 h-10 mx-auto mb-3 text-slate-300" />
                    <p className="text-base font-bold text-slate-700">No Purchased Invoices Found</p>
                    <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                      Only businesses that completed a plan purchase via Razorpay or promotional coupon are shown here. Free trial accounts and manual admin grants without payment are excluded.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                filteredInvoices.map((inv, idx) => {
                  const isCoupon = inv.couponCode && inv.couponCode !== "None";
                  return (
                    <TableRow
                      key={inv.id}
                      onClick={() => setSelectedInvoice(inv)}
                      className="hover:bg-emerald-50/40 transition-colors cursor-pointer"
                      title="Click to view full invoice details & download PDF"
                    >
                      {/* S.No */}
                      <TableCell className="text-center text-xs text-slate-400 font-mono">
                        {idx + 1}
                      </TableCell>

                      {/* Invoice No. */}
                      <TableCell className="whitespace-nowrap">
                        <div className="font-mono text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                          <span>{inv.invoiceNumber}</span>
                          <button
                            onClick={(e) => { e.stopPropagation(); copyToClipboard(inv.invoiceNumber, `invno-${inv.id}`); }}
                            className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                            title="Copy Invoice No."
                          >
                            {copiedId === `invno-${inv.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </TableCell>

                      {/* Date & Order ID */}
                      <TableCell className="whitespace-nowrap">
                        <div className="font-mono text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{inv.orderId}</span>
                          <button
                            onClick={(e) => { e.stopPropagation(); copyToClipboard(inv.orderId, `ord-${inv.id}`); }}
                            className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                            title="Copy Order ID"
                          >
                            {copiedId === `ord-${inv.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {new Date(inv.paymentDate).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </div>
                      </TableCell>

                      {/* Company Name & GSTIN */}
                      <TableCell>
                        <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{inv.companyName}</span>
                        </div>
                        <div className="mt-1">
                          {inv.gstin && !inv.gstin.includes("Unregistered") ? (
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px] bg-slate-50 text-slate-800 border-slate-300 font-semibold"
                            >
                              GST: {inv.gstin}
                            </Badge>
                          ) : (
                            <span className="text-[10px] text-amber-600 font-medium">
                              Unregistered / No GST
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Customer Contact */}
                      <TableCell className="whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-800">{inv.customerName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{inv.customerEmail}</div>
                        {inv.customerPhone && inv.customerPhone !== "-" && (
                          <div className="text-[10px] text-slate-400">{inv.customerPhone}</div>
                        )}
                      </TableCell>

                      {/* Plan & Cycle */}
                      <TableCell className="whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Badge className="bg-[#1c0842] hover:bg-[#1c0842] text-white text-[10px] font-bold">
                            {inv.planName}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-bold uppercase ${
                              inv.billingCycle === "yearly"
                                ? "bg-amber-50 text-amber-700 border-amber-300"
                                : "bg-slate-50 text-slate-600 border-slate-200"
                            }`}
                          >
                            {inv.billingCycle}
                          </Badge>
                        </div>
                      </TableCell>

                      {/* Taxable Amount */}
                      <TableCell className="text-right font-mono text-xs text-slate-700">
                        ₹{inv.baseAmount.toLocaleString("en-IN")}
                      </TableCell>

                      {/* GST Amount */}
                      <TableCell className="text-right font-mono text-xs text-purple-700 font-semibold">
                        +₹{inv.gstAmount.toLocaleString("en-IN")}
                      </TableCell>

                      {/* Total Amount Paid */}
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="font-mono text-xs font-black text-emerald-700">
                          ₹{inv.totalAmount.toLocaleString("en-IN")}
                        </div>
                        {isCoupon && (
                          <div className="text-[10px] text-amber-600 font-semibold mt-0.5">
                            Coupon Applied
                          </div>
                        )}
                      </TableCell>

                      {/* Payment ID & Coupon */}
                      <TableCell className="whitespace-nowrap">
                        <div className="flex items-center gap-1 font-mono text-[11px] text-slate-700">
                          <span className="truncate max-w-[130px]">{inv.paymentId}</span>
                          {inv.paymentId !== "-" && (
                            <button
                              onClick={(e) => { e.stopPropagation(); copyToClipboard(inv.paymentId, `pay-${inv.id}`); }}
                              className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                              title="Copy Payment ID"
                            >
                              {copiedId === `pay-${inv.id}` ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                        {isCoupon && (
                          <div className="flex items-center gap-1 mt-0.5">
                            <Tag className="w-3 h-3 text-amber-600" />
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded">
                              {inv.couponCode}
                            </span>
                          </div>
                        )}
                      </TableCell>

                      {/* Status */}
                      <TableCell className="text-center whitespace-nowrap">
                        <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[10px] font-bold">
                          ● {inv.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Invoice Full Details Popup Modal */}
      <Dialog open={!!selectedInvoice} onOpenChange={(open) => !open && setSelectedInvoice(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selectedInvoice && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between gap-3 pr-6">
                  <div>
                    <DialogTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
                      <Receipt className="w-5 h-5 text-emerald-600" />
                      <span>Invoice {selectedInvoice.invoiceNumber}</span>
                    </DialogTitle>
                    <DialogDescription className="text-xs mt-1">
                      Issued on{" "}
                      {new Date(selectedInvoice.paymentDate).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </DialogDescription>
                  </div>
                  <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                    ● {selectedInvoice.status}
                  </Badge>
                </div>
              </DialogHeader>

              <div className="space-y-4 py-2 text-xs">
                {/* Plan & Payment Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 uppercase">Plan Purchased</div>
                    <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                      <Badge className="bg-[#1c0842] text-white font-bold">{selectedInvoice.planName}</Badge>
                      <Badge variant="outline" className="uppercase font-bold">
                        {selectedInvoice.billingCycle}
                      </Badge>
                    </div>
                    {(() => {
                      const startDt = new Date(selectedInvoice.periodStart || selectedInvoice.paymentDate);
                      if (Number.isNaN(startDt.getTime())) return null;
                      const endDt = selectedInvoice.periodEnd
                        ? new Date(selectedInvoice.periodEnd)
                        : (() => {
                            const d = new Date(startDt);
                            if (selectedInvoice.billingCycle === "yearly") {
                              d.setFullYear(d.getFullYear() + 1);
                            } else {
                              d.setMonth(d.getMonth() + 1);
                            }
                            return d;
                          })();
                      const fmt = (d: Date) =>
                        d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
                      return (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600 font-medium">
                          <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>
                            Valid:{" "}
                            <strong className="text-slate-800">{fmt(startDt)}</strong>
                            {" – "}
                            <strong className="text-slate-800">{fmt(endDt)}</strong>
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 uppercase">Payment &amp; Order IDs</div>
                    <div className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-800">
                      <div>Order: {selectedInvoice.orderId}</div>
                      <div>Payment: {selectedInvoice.paymentId}</div>
                    </div>
                  </div>
                </div>

                {/* Company & Contact Details */}
                <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Company &amp; Customer Contact Details
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>{selectedInvoice.companyName}</span>
                      </div>
                      <div className="text-slate-600">
                        GSTIN:{" "}
                        <span className="font-mono font-semibold text-slate-800">
                          {selectedInvoice.gstin}
                        </span>
                      </div>
                      <div className="text-slate-600">
                        Contact Person:{" "}
                        <span className="font-semibold text-slate-800">{selectedInvoice.customerName}</span>
                      </div>
                    </div>
                    <div className="space-y-1.5 text-slate-700">
                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{selectedInvoice.customerEmail}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{selectedInvoice.customerPhone}</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>
                          {typeof selectedInvoice.billingAddress === "object" && selectedInvoice.billingAddress !== null
                            ? [
                                (selectedInvoice.billingAddress as any).street,
                                (selectedInvoice.billingAddress as any).city,
                                (selectedInvoice.billingAddress as any).state,
                                (selectedInvoice.billingAddress as any).zip,
                              ]
                                .filter(Boolean)
                                .join(", ") || "-"
                            : selectedInvoice.billingAddress}
                          {selectedInvoice.billingState && selectedInvoice.billingState !== "-"
                            ? ` (${selectedInvoice.billingState})`
                            : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Statutory GST Breakdown */}
                <div className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Amount &amp; Statutory GST Breakdown
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Taxable Base Amount</span>
                      <span className="font-mono font-semibold">₹{selectedInvoice.baseAmount.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="flex justify-between text-purple-700">
                      <span>GST (18%)</span>
                      <span className="font-mono font-semibold">+₹{selectedInvoice.gstAmount.toLocaleString("en-IN")}</span>
                    </div>
                    {selectedInvoice.couponCode && selectedInvoice.couponCode !== "None" && (
                      <div className="flex justify-between text-amber-700">
                        <span>Coupon Applied ({selectedInvoice.couponCode})</span>
                        <span className="font-mono font-semibold">
                          {selectedInvoice.discountAmount > 0
                            ? `-₹${selectedInvoice.discountAmount.toLocaleString("en-IN")}`
                            : "Applied"}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-black text-emerald-700">
                      <span>Total Amount Paid</span>
                      <span className="font-mono">₹{selectedInvoice.totalAmount.toLocaleString("en-IN")}</span>
                    </div>
                  </div>
                </div>
              </div>

              <DialogFooter className="gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => setSelectedInvoice(null)}>
                  Close
                </Button>
                <Button
                  onClick={() => handleDownloadInvoicePdf(selectedInvoice)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <Download className="w-4 h-4 mr-1.5" />
                  Download Invoice PDF
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
