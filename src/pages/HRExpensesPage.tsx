import React, { useEffect, useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { useFeatureStore } from "@/store/feature-store";
import { AddonPurchaseGate } from "@/components/shared/AddonPurchaseGate";
import { resolveOrgModuleAccess } from "@/lib/subscription";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { 
  Receipt, 
  Bike, 
  Car, 
  Bus,
  Plane,
  Hotel,
  Utensils,
  Shirt,
  Coins, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Filter, 
  Download, 
  Eye, 
  Save, 
  IndianRupee, 
  Calendar, 
  User, 
  FileText, 
  AlertCircle,
  ExternalLink,
  ChevronRight,
  TrendingUp,
  MapPin,
  Check,
  X,
  CreditCard,
  Tag,
  History,
  Navigation,
  Search,
  Hash,
  SlidersHorizontal,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
  AlertTriangle
} from "lucide-react";
import { format, parseISO } from "date-fns";
import {
  type ClaimReceiptItem,
  collectClaimReceipts,
  collectOutstationTripReceipts,
  extractReceiptUrls,
  getReceiptFieldTheme,
} from "@/lib/expense-receipts";
import { ReceiptViewerDialog, InlineReceiptStrip } from "@/components/expenses/ReceiptViewerDialog";

export interface ExpenseItem {
  id: string;
  org_id: string;
  employee_id: string;
  claim_number?: string | null;
  category_id?: string;
  category_name: string;
  expense_type: string; // 'travel_km', 'manual', 'ticket'
  expense_date: string;
  amount: number;
  approved_amount?: number;
  vehicle_type?: string;
  distance_km?: number;
  rate_per_km?: number;
  travel_from?: string;
  travel_to?: string;
  trip_start_date?: string;
  trip_end_date?: string;
  outstation_details?: any;
  entries?: any[];
  description?: string;
  merchant_name?: string;
  invoice_number?: string;
  receipt_url?: string;
  receipt_mime_type?: string;
  status: "draft" | "submitted" | "approved" | "rejected" | "paid";
  rejection_reason?: string;
  reviewed_at?: string;
  paid_at?: string;
  payment_method?: string;
  payment_ref_no?: string;
  created_at: string;
  updated_at?: string;
  activity_history?: Array<{ at: string; actor: string; role: string; action: string; details?: string }>;
  employees?: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    department?: string;
    designation?: string;
  };
}

export interface VehicleRate {
  id?: string;
  org_id: string;
  vehicle_type: string;
  rate_per_km: number;
  is_active: boolean;
}

export default function HRExpensesPage() {
  const org = useAppStore((s) => s.organization);
  const featureStore = useFeatureStore();
  const currentOrg = org || (() => {
    try {
      const raw = localStorage.getItem("app-storage");
      if (raw) return JSON.parse(raw)?.state?.organization || null;
    } catch {}
    return null;
  })();
  const { toast } = useToast();

  const { isExpenseEnabled: isExpenseModuleEnabled } = resolveOrgModuleAccess(currentOrg, featureStore);

  const [activeTab, setActiveTab] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [vehicleRates, setVehicleRates] = useState<Record<string, number>>({
    bike: 3.50,
    car: 8.00,
    auto: 5.00,
  });
  const [savingRates, setSavingRates] = useState(false);

  // Disbursement Workflow Statuses
  const DEFAULT_DISBURSE_STATUSES = [
    "Send to Accounts",
    "Approved by Accounts",
    "Settled"
  ];

  const [disbursementStatuses, setDisbursementStatuses] = useState<string[]>(() => {
    try {
      const orgId = currentOrg?.id || "default";
      const saved = localStorage.getItem(`hr_disburse_statuses_${orgId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_DISBURSE_STATUSES;
  });
  const [newStatusInput, setNewStatusInput] = useState("");

  // Employee Advance Payment / Budget Allotment
  const ADVANCE_DISBURSE_CATEGORY = "Advance Payment";
  interface AdvanceAllotment {
    employee_id: string;
    employee_name: string;
    allotted_amount: number;
    remaining_balance: number;
    threshold_amount: number;
    updated_at: string;
  }
  const [advancePaymentEnabled, setAdvancePaymentEnabled] = useState(false);
  const [advanceAllotments, setAdvanceAllotments] = useState<Record<string, AdvanceAllotment>>({});
  const [advEmployeeId, setAdvEmployeeId] = useState("");
  const [advAmount, setAdvAmount] = useState("");
  const [advThreshold, setAdvThreshold] = useState("");
  const [savingAdvance, setSavingAdvance] = useState(false);
  const [selectedBudgetEmp, setSelectedBudgetEmp] = useState<AdvanceAllotment | null>(null);

  // Table Column Sorting
  type SortField =
    | "date"
    | "employee"
    | "category"
    | "description"
    | "claim_amount"
    | "approved_amount"
    | "status"
    | "receipt"
    | "disburse";

  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // Filters
  const [selectedMonth, setSelectedMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const [fromDateFilter, setFromDateFilter] = useState("");
  const [toDateFilter, setToDateFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Dialogs
  const [selectedExpense, setSelectedExpense] = useState<ExpenseItem | null>(null);
  const [viewerState, setViewerState] = useState<{
    open: boolean;
    receipts: ClaimReceiptItem[];
    index: number;
    claimNumber?: string | null;
    employeeName?: string | null;
  }>({ open: false, receipts: [], index: 0 });

  const openClaimReceipts = (
    exp: ExpenseItem,
    targetUrl?: string,
    targetFieldKey?: string,
    targetTripIdx?: number
  ) => {
    const list = collectClaimReceipts(exp, getNormalizedEntries(exp));
    if (list.length === 0) return;
    let idx = 0;
    if (targetUrl) {
      const exact = list.findIndex(
        (r) =>
          r.url === targetUrl &&
          (targetFieldKey === undefined || r.fieldKey === targetFieldKey) &&
          (targetTripIdx === undefined || r.tripIndex === targetTripIdx)
      );
      if (exact >= 0) idx = exact;
      else {
        const byUrl = list.findIndex((r) => r.url === targetUrl);
        if (byUrl >= 0) idx = byUrl;
      }
    }
    setViewerState({
      open: true,
      receipts: list,
      index: idx,
      claimNumber: exp.claim_number || null,
      employeeName: exp.employees?.name || "Employee",
    });
  };
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Payment Settlement Dialog
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState("bank_transfer");
  const [payoutRef, setPayoutRef] = useState("");

  // Partial Approval
  const [partialApproveOpen, setPartialApproveOpen] = useState(false);
  const [customApprovedAmount, setCustomApprovedAmount] = useState<string>("");

  // Outstation Breakdown Modal
  const [selectedOutstationItem, setSelectedOutstationItem] = useState<ExpenseItem | null>(null);

  useEffect(() => {
    if (currentOrg?.id) {
      loadAllData();

      const channel = supabase
        .channel("hr-expenses-live-" + currentOrg.id)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "employee_expenses", filter: `org_id=eq.${currentOrg.id}` },
          () => {
            loadAllData();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [currentOrg?.id, selectedMonth]);

  const loadAllData = async () => {
    if (!currentOrg?.id) return;
    setLoading(true);
    try {
      // 1. Fetch Employees
      const { data: emps } = await supabase
        .from("employees")
        .select("id, name, email, phone, designation")
        .eq("org_id", currentOrg.id)
        .order("name");
      const empMap = new Map((emps || []).map((e: any) => [e.id, e]));
      setEmployees(emps || []);

      // 2. Fetch Vehicle Rates
      const { data: rates } = await supabase
        .from("vehicle_rate_configs")
        .select("*")
        .eq("org_id", currentOrg.id);
      if (rates && rates.length > 0) {
        const rateMap: Record<string, number> = { bike: 3.50, car: 8.00, auto: 5.00 };
        rates.forEach((r: any) => {
          rateMap[r.vehicle_type] = Number(r.rate_per_km);
        });
        setVehicleRates(rateMap);
      }

      // 2b. Fetch Disbursement Workflow Statuses & Advance Payment Config from Org Preferences
      try {
        const { data: orgData } = await supabase
          .from("organizations")
          .select("invoice_preferences")
          .eq("id", currentOrg.id)
          .maybeSingle();
        const prefs = (orgData?.invoice_preferences as any) || {};
        const advEnabled = Boolean(prefs.advance_payment_enabled);
        setAdvancePaymentEnabled(advEnabled);
        setAdvanceAllotments(
          prefs.advance_payment_allotments && typeof prefs.advance_payment_allotments === "object"
            ? prefs.advance_payment_allotments
            : {}
        );

        let loadedStatuses =
          Array.isArray(prefs.disbursement_statuses) && prefs.disbursement_statuses.length > 0
            ? [...prefs.disbursement_statuses]
            : [...DEFAULT_DISBURSE_STATUSES];

        if (advEnabled && !loadedStatuses.includes(ADVANCE_DISBURSE_CATEGORY)) {
          loadedStatuses.push(ADVANCE_DISBURSE_CATEGORY);
        } else if (!advEnabled) {
          loadedStatuses = loadedStatuses.filter((s) => s !== ADVANCE_DISBURSE_CATEGORY);
        }

        setDisbursementStatuses(loadedStatuses);
        localStorage.setItem(
          `hr_disburse_statuses_${currentOrg.id}`,
          JSON.stringify(loadedStatuses)
        );
      } catch (prefErr) {
        console.warn("Could not load disbursement statuses from org preferences:", prefErr);
      }

      // 3. Fetch Expenses (exclude employee unsent daily drafts)
      let expList: any[] = [];
      const { data: expData, error: expErr } = await supabase
        .from("employee_expenses")
        .select(`
          *,
          employees:employees!employee_expenses_employee_id_fkey (
            id,
            name,
            email,
            phone,
            designation
          )
        `)
        .eq("org_id", currentOrg.id)
        .neq("status", "draft")
        .order("expense_date", { ascending: false });

      if (expErr || !expData) {
        console.warn("Direct joined query had issue, falling back to basic query:", expErr);
        const { data: fallbackData, error: fbErr } = await supabase
          .from("employee_expenses")
          .select("*")
          .eq("org_id", currentOrg.id)
          .neq("status", "draft")
          .order("expense_date", { ascending: false });
        if (fbErr) throw fbErr;
        expList = fallbackData || [];
      } else {
        expList = expData;
      }

      // Ensure every expense item has employee details attached
      const enriched = expList.map((item: any) => {
        const emp = item.employees || empMap.get(item.employee_id);
        return {
          ...item,
          employees: emp ? {
            id: emp.id,
            name: emp.name || "Employee",
            email: emp.email || "",
            phone: emp.phone || "",
            designation: emp.designation || "Staff",
          } : {
            id: item.employee_id,
            name: "Employee",
            email: "",
            phone: "",
            designation: "Staff",
          }
        };
      });

      setExpenses(enriched);
    } catch (err: any) {
      console.error("Error loading expenses data:", err);
      toast({
        title: "Failed to load expenses",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  // Column Sorting Handler
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
  };

  // Save Disbursement Workflow Statuses
  const saveDisbursementStatuses = async (newList: string[]) => {
    setDisbursementStatuses(newList);
    const orgId = currentOrg?.id || "default";
    try {
      localStorage.setItem(`hr_disburse_statuses_${orgId}`, JSON.stringify(newList));
    } catch {}

    if (currentOrg?.id) {
      try {
        const currentPrefs = currentOrg.invoice_preferences || {};
        const updatedPrefs = { ...currentPrefs, disbursement_statuses: newList };
        await supabase
          .from("organizations")
          .update({ invoice_preferences: updatedPrefs })
          .eq("id", currentOrg.id);
      } catch (e) {
        console.warn("Could not sync disburse statuses to org prefs:", e);
      }
    }
  };

  const handleAddDisbursementStatus = () => {
    const trimmed = newStatusInput.trim();
    if (!trimmed) return;
    if (disbursementStatuses.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      toast({
        title: "Already Exists",
        description: `"${trimmed}" is already present in the status list.`,
        variant: "destructive",
      });
      return;
    }
    const updated = [...disbursementStatuses, trimmed];
    saveDisbursementStatuses(updated);
    setNewStatusInput("");
    toast({
      title: "Status Option Added",
      description: `"${trimmed}" added to disbursement workflow options.`,
    });
  };

  // Handle Disburse Status Change from Table Row Dropdown
  const handleDisburseStatusChange = async (exp: ExpenseItem, newStatus: string) => {
    if (!exp?.id) return;

    if (newStatus === "Settled" || newStatus === "paid") {
      setSelectedExpense(exp);
      setPayoutModalOpen(true);
      return;
    }

    const nowIso = new Date().toISOString();
    const nextHistory = [
      ...getExpenseTimeline(exp),
      {
        at: nowIso,
        actor: "Business HR",
        role: "hr",
        action: `Status: ${newStatus}`,
        details: `Disbursement workflow updated to "${newStatus}"`,
      },
    ];

    try {
      const { error } = await supabase
        .from("employee_expenses")
        .update({
          status: newStatus,
          updated_at: nowIso,
          activity_history: nextHistory,
        } as any)
        .eq("id", exp.id);

      if (error) throw error;

      toast({
        title: "Disburse Status Updated",
        description: `Claim #${exp.claim_number || exp.id.slice(0, 6)} updated to "${newStatus}".`,
      });

      setExpenses((prev) =>
        prev.map((item) =>
          item.id === exp.id
            ? { ...item, status: newStatus as any, updated_at: nowIso, activity_history: nextHistory }
            : item
        )
      );
      setSelectedOutstationItem((prev) =>
        prev && prev.id === exp.id
          ? { ...prev, status: newStatus as any, updated_at: nowIso, activity_history: nextHistory }
          : prev
      );
    } catch (err: any) {
      console.error("Failed to update disburse status:", err);
      toast({
        title: "Update Failed",
        description: err.message || "Could not update expense status.",
        variant: "destructive",
      });
    }
  };

  // Toggle Advance Payment feature in Settings (auto-creates/removes "Advance Payment" disburse category)
  const handleToggleAdvancePayment = async (enabled: boolean) => {
    if (!currentOrg?.id) return;
    setSavingAdvance(true);
    try {
      let nextStatuses = [...disbursementStatuses];
      if (enabled && !nextStatuses.includes(ADVANCE_DISBURSE_CATEGORY)) {
        nextStatuses.push(ADVANCE_DISBURSE_CATEGORY);
      } else if (!enabled) {
        nextStatuses = nextStatuses.filter((s) => s !== ADVANCE_DISBURSE_CATEGORY);
      }

      const { data: orgRow } = await supabase
        .from("organizations")
        .select("invoice_preferences")
        .eq("id", currentOrg.id)
        .maybeSingle();
      const currPrefs = (orgRow?.invoice_preferences as any) || {};
      const updatedPrefs = {
        ...currPrefs,
        advance_payment_enabled: enabled,
        disbursement_statuses: nextStatuses,
      };

      const { error } = await supabase
        .from("organizations")
        .update({ invoice_preferences: updatedPrefs })
        .eq("id", currentOrg.id);
      if (error) throw error;

      setAdvancePaymentEnabled(enabled);
      if (!enabled && activeTab === "budget") {
        setActiveTab("pending");
      }
      setDisbursementStatuses(nextStatuses);
      localStorage.setItem(`hr_disburse_statuses_${currentOrg.id}`, JSON.stringify(nextStatuses));
      useAppStore.getState().setOrganization({ ...currentOrg, invoice_preferences: updatedPrefs });

      toast({
        title: enabled ? "Advance Payment Enabled" : "Advance Payment Disabled",
        description: enabled
          ? '"Advance Payment" category has been automatically created for allotted employees.'
          : '"Advance Payment" category removed from disbursement options.',
      });
    } catch (err: any) {
      toast({ title: "Update Failed", description: err.message, variant: "destructive" });
    } finally {
      setSavingAdvance(false);
    }
  };

  // Allot or Update Employee Advance Amount & Threshold
  const handleSaveEmployeeAdvance = async () => {
    if (!currentOrg?.id) return;
    const amt = parseFloat(advAmount) || 0;
    const thresh = parseFloat(advThreshold) || 0;
    if (!advEmployeeId) {
      toast({ title: "Select Employee", description: "Please select an employee first.", variant: "destructive" });
      return;
    }
    if (amt <= 0) {
      toast({ title: "Invalid Amount", description: "Please enter an advance amount greater than ₹0.", variant: "destructive" });
      return;
    }
    if (thresh < 0) {
      toast({ title: "Invalid Threshold", description: "Threshold amount cannot be negative.", variant: "destructive" });
      return;
    }

    setSavingAdvance(true);
    try {
      const empObj = employees.find((e) => e.id === advEmployeeId);
      const empName = empObj?.name || advanceAllotments[advEmployeeId]?.employee_name || "Employee";
      const existing = advanceAllotments[advEmployeeId];
      const delta = existing ? amt - Number(existing.allotted_amount || 0) : amt;
      const newRemaining = existing
        ? Math.max(0, Math.round((Number(existing.remaining_balance || 0) + delta) * 100) / 100)
        : amt;

      const nextAllotments: Record<string, AdvanceAllotment> = {
        ...advanceAllotments,
        [advEmployeeId]: {
          employee_id: advEmployeeId,
          employee_name: empName,
          allotted_amount: amt,
          remaining_balance: newRemaining,
          threshold_amount: thresh,
          updated_at: new Date().toISOString(),
        },
      };

      const { data: orgRow } = await supabase
        .from("organizations")
        .select("invoice_preferences")
        .eq("id", currentOrg.id)
        .maybeSingle();
      const currPrefs = (orgRow?.invoice_preferences as any) || {};
      const updatedPrefs = { ...currPrefs, advance_payment_allotments: nextAllotments };

      const { error } = await supabase
        .from("organizations")
        .update({ invoice_preferences: updatedPrefs })
        .eq("id", currentOrg.id);
      if (error) throw error;

      setAdvanceAllotments(nextAllotments);
      useAppStore.getState().setOrganization({ ...currentOrg, invoice_preferences: updatedPrefs });
      setAdvEmployeeId("");
      setAdvAmount("");
      setAdvThreshold("");

      toast({
        title: existing ? "Advance Budget Updated" : "Advance Budget Allotted",
        description: `${empName}: Allotted ₹${amt.toLocaleString("en-IN")} (Remaining: ₹${newRemaining.toLocaleString("en-IN")}, Alert below: ₹${thresh.toLocaleString("en-IN")}).`,
      });
    } catch (err: any) {
      toast({ title: "Save Failed", description: err.message, variant: "destructive" });
    } finally {
      setSavingAdvance(false);
    }
  };

  // Remove Employee Advance Allotment
  const handleRemoveEmployeeAdvance = async (empId: string) => {
    if (!currentOrg?.id) return;
    setSavingAdvance(true);
    try {
      const nextAllotments = { ...advanceAllotments };
      const removedName = nextAllotments[empId]?.employee_name || "Employee";
      delete nextAllotments[empId];

      const { data: orgRow } = await supabase
        .from("organizations")
        .select("invoice_preferences")
        .eq("id", currentOrg.id)
        .maybeSingle();
      const currPrefs = (orgRow?.invoice_preferences as any) || {};
      const updatedPrefs = { ...currPrefs, advance_payment_allotments: nextAllotments };

      const { error } = await supabase
        .from("organizations")
        .update({ invoice_preferences: updatedPrefs })
        .eq("id", currentOrg.id);
      if (error) throw error;

      setAdvanceAllotments(nextAllotments);
      useAppStore.getState().setOrganization({ ...currentOrg, invoice_preferences: updatedPrefs });
      toast({ title: "Advance Removed", description: `Advance allotment removed for ${removedName}.` });
    } catch (err: any) {
      toast({ title: "Remove Failed", description: err.message, variant: "destructive" });
    } finally {
      setSavingAdvance(false);
    }
  };

  // Save Vehicle Rates
  const handleSaveRates = async () => {
    if (!currentOrg?.id) return;
    setSavingRates(true);
    try {
      const updates = [
        { org_id: currentOrg.id, vehicle_type: "bike", rate_per_km: Number(vehicleRates.bike) || 3.50 },
        { org_id: currentOrg.id, vehicle_type: "car", rate_per_km: Number(vehicleRates.car) || 8.00 },
      ];

      for (const item of updates) {
        const { error } = await supabase
          .from("vehicle_rate_configs")
          .upsert(item, { onConflict: "org_id,vehicle_type" });
        if (error) throw error;
      }

      toast({
        title: "Per-KM Rates Updated",
        description: "Vehicle reimbursement rates saved successfully for your business.",
      });
    } catch (err: any) {
      toast({
        title: "Error saving rates",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setSavingRates(false);
    }
  };

  const getExpenseTimeline = (exp: ExpenseItem) => {
    if (Array.isArray(exp.activity_history) && exp.activity_history.length > 0) {
      return exp.activity_history;
    }
    const items: Array<{ at: string; actor: string; role: string; action: string; details?: string }> = [];
    if (exp.created_at) {
      items.push({
        at: exp.created_at,
        actor: exp.employees?.name || "Employee",
        role: "employee",
        action: "Claim Submitted",
        details: `${exp.expense_type === "outstation" ? "Outstation Tour" : exp.expense_type === "travel_km" ? "Local Travel" : exp.category_name || "Expense"} • ₹${Number(exp.amount || 0).toLocaleString("en-IN")}`,
      });
    }
    if (exp.updated_at && exp.updated_at !== exp.created_at && !exp.reviewed_at) {
      items.push({
        at: exp.updated_at,
        actor: exp.employees?.name || "Employee",
        role: "employee",
        action: "Edited Before Approval",
        details: `Updated claim amount ₹${Number(exp.amount || 0).toLocaleString("en-IN")}`,
      });
    }
    if (exp.reviewed_at) {
      if (exp.status === "rejected") {
        items.push({
          at: exp.reviewed_at,
          actor: "Business HR",
          role: "hr",
          action: "Rejected by HR",
          details: exp.rejection_reason || "Claim rejected",
        });
      } else {
        const isPartial = exp.approved_amount != null && Number(exp.approved_amount) < Number(exp.amount);
        items.push({
          at: exp.reviewed_at,
          actor: "Business HR",
          role: "hr",
          action: isPartial ? "Partially Approved by HR" : "Approved by HR",
          details: `Approved ₹${Number(exp.approved_amount ?? exp.amount).toLocaleString("en-IN")} of ₹${Number(exp.amount).toLocaleString("en-IN")}`,
        });
      }
    }
    if (exp.paid_at) {
      items.push({
        at: exp.paid_at,
        actor: "Business HR",
        role: "hr",
        action: "Paid / Settled",
        details: [exp.payment_method, exp.payment_ref_no ? `Ref: ${exp.payment_ref_no}` : ""].filter(Boolean).join(" • ") || "Reimbursement settled",
      });
    }
    return items;
  };

  // Approve single expense (with automatic Advance Payment deduction & threshold alert)
  const handleApprove = async (exp: ExpenseItem, approvedAmt?: number) => {
    setActionLoading(true);
    try {
      const finalAmt = approvedAmt !== undefined ? approvedAmt : exp.amount;
      const nowIso = new Date().toISOString();
      const isPartial = Number(finalAmt) < Number(exp.amount);
      const nextHistory: any[] = [
        ...getExpenseTimeline(exp),
        {
          at: nowIso,
          actor: "Business HR",
          role: "hr",
          action: isPartial ? "Partially Approved by HR" : "Approved by HR",
          details: `Approved ₹${Number(finalAmt).toLocaleString("en-IN")} of ₹${Number(exp.amount).toLocaleString("en-IN")}`,
        },
      ];

      // Check if employee has Advance Payment allotted
      const empAllot = advancePaymentEnabled && exp.employee_id ? advanceAllotments[exp.employee_id] : undefined;
      let advanceNote = "";
      let lowBalanceAlertMsg = "";

      if (empAllot && currentOrg?.id) {
        const prevBal = Number(empAllot.remaining_balance || 0);
        const deducted = Math.min(prevBal, Number(finalAmt));
        const newBal = Math.max(0, Math.round((prevBal - Number(finalAmt)) * 100) / 100);

        nextHistory.push({
          at: nowIso,
          actor: "System (Advance Ledger)",
          role: "system",
          action: "Deducted from Employee Advance",
          details: `Deducted ₹${deducted.toLocaleString("en-IN")} from advance balance • Remaining: ₹${newBal.toLocaleString("en-IN")}`,
        });

        const nextAllotments: Record<string, AdvanceAllotment> = {
          ...advanceAllotments,
          [exp.employee_id]: {
            ...empAllot,
            remaining_balance: newBal,
            updated_at: nowIso,
          },
        };

        const { data: orgRow } = await supabase
          .from("organizations")
          .select("invoice_preferences")
          .eq("id", currentOrg.id)
          .maybeSingle();
        const currPrefs = (orgRow?.invoice_preferences as any) || {};
        const updatedPrefs = { ...currPrefs, advance_payment_allotments: nextAllotments };
        await supabase
          .from("organizations")
          .update({ invoice_preferences: updatedPrefs })
          .eq("id", currentOrg.id);

        setAdvanceAllotments(nextAllotments);
        useAppStore.getState().setOrganization({ ...currentOrg, invoice_preferences: updatedPrefs });
        advanceNote = ` • Advance remaining: ₹${newBal.toLocaleString("en-IN")}`;

        if (empAllot.threshold_amount > 0 && newBal <= empAllot.threshold_amount) {
          const empName = exp.employees?.name || empAllot.employee_name || "Employee";
          lowBalanceAlertMsg = `${empName}'s advance balance is ₹${newBal.toLocaleString("en-IN")} (below threshold ₹${empAllot.threshold_amount.toLocaleString("en-IN")}).`;
          try {
            await supabase.from("notifications").insert({
              org_id: currentOrg.id,
              title: "Low Advance Balance Alert",
              message: lowBalanceAlertMsg,
              type: "warning",
              is_read: false,
            } as any);
          } catch (notifErr) {
            console.warn("Low advance balance notification insert error:", notifErr);
          }
        }
      }

      const { error } = await supabase
        .from("employee_expenses")
        .update({
          status: "approved",
          approved_amount: finalAmt,
          reviewed_at: nowIso,
          updated_at: nowIso,
          activity_history: nextHistory,
        } as any)
        .eq("id", exp.id);

      if (error) throw error;

      toast({
        title: "Expense Approved",
        description: `₹${finalAmt.toLocaleString("en-IN")} approved for ${exp.employees?.name || "employee"}${advanceNote}.`,
      });

      if (lowBalanceAlertMsg) {
        toast({
          title: "⚠️ Low Advance Balance Alert",
          description: lowBalanceAlertMsg,
          variant: "destructive",
        });
      }

      // Local state update
      setExpenses((prev) =>
        prev.map((item) =>
          item.id === exp.id
            ? { ...item, status: "approved", approved_amount: finalAmt, reviewed_at: nowIso, updated_at: nowIso, activity_history: nextHistory }
            : item
        )
      );
      setSelectedOutstationItem((prev) =>
        prev && prev.id === exp.id
          ? { ...prev, status: "approved", approved_amount: finalAmt, reviewed_at: nowIso, updated_at: nowIso, activity_history: nextHistory }
          : prev
      );
      setPartialApproveOpen(false);
      setSelectedExpense(null);
    } catch (err: any) {
      toast({
        title: "Approval Failed",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Reject single expense
  const handleReject = async () => {
    if (!selectedExpense) return;
    if (!rejectReason.trim()) {
      toast({
        title: "Reason Required",
        description: "Please specify why this claim is being rejected so the employee is informed.",
        variant: "destructive",
      });
      return;
    }

    setActionLoading(true);
    try {
      const nowIso = new Date().toISOString();
      const reason = rejectReason.trim();
      const nextHistory = [
        ...getExpenseTimeline(selectedExpense),
        {
          at: nowIso,
          actor: "Business HR",
          role: "hr",
          action: "Rejected by HR",
          details: reason,
        },
      ];
      const { error } = await supabase
        .from("employee_expenses")
        .update({
          status: "rejected",
          rejection_reason: reason,
          reviewed_at: nowIso,
          updated_at: nowIso,
          activity_history: nextHistory,
        } as any)
        .eq("id", selectedExpense.id);

      if (error) throw error;

      toast({
        title: "Expense Rejected",
        description: "The claim has been marked as rejected with reason.",
      });

      setExpenses((prev) =>
        prev.map((item) =>
          item.id === selectedExpense.id
            ? { ...item, status: "rejected", rejection_reason: reason, reviewed_at: nowIso, updated_at: nowIso, activity_history: nextHistory }
            : item
        )
      );
      setSelectedOutstationItem((prev) =>
        prev && prev.id === selectedExpense.id
          ? { ...prev, status: "rejected", rejection_reason: reason, reviewed_at: nowIso, updated_at: nowIso, activity_history: nextHistory }
          : prev
      );
      setRejectModalOpen(false);
      setSelectedExpense(null);
      setRejectReason("");
    } catch (err: any) {
      toast({
        title: "Rejection Failed",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Mark as Paid / Disbursed
  const handleMarkPaid = async () => {
    if (!selectedExpense) return;
    setActionLoading(true);
    try {
      const nowIso = new Date().toISOString();
      const refNo = payoutRef.trim() || null;
      const nextHistory = [
        ...getExpenseTimeline(selectedExpense),
        {
          at: nowIso,
          actor: "Business HR",
          role: "hr",
          action: "Paid / Settled",
          details: [payoutMethod, refNo ? `Ref: ${refNo}` : ""].filter(Boolean).join(" • ") || "Reimbursement settled",
        },
      ];
      const { error } = await supabase
        .from("employee_expenses")
        .update({
          status: "paid",
          paid_at: nowIso,
          updated_at: nowIso,
          payment_method: payoutMethod,
          payment_ref_no: refNo,
          activity_history: nextHistory,
        } as any)
        .eq("id", selectedExpense.id);

      if (error) throw error;

      toast({
        title: "Claim Settled",
        description: "Marked as paid and disbursed successfully.",
      });

      setExpenses((prev) =>
        prev.map((item) =>
          item.id === selectedExpense.id
            ? {
                ...item,
                status: "paid",
                paid_at: nowIso,
                updated_at: nowIso,
                payment_method: payoutMethod,
                payment_ref_no: refNo || undefined,
                activity_history: nextHistory,
              }
            : item
        )
      );
      setSelectedOutstationItem((prev) =>
        prev && prev.id === selectedExpense.id
          ? {
              ...prev,
              status: "paid",
              paid_at: nowIso,
              updated_at: nowIso,
              payment_method: payoutMethod,
              payment_ref_no: refNo || undefined,
              activity_history: nextHistory,
            }
          : prev
      );
      setPayoutModalOpen(false);
      setSelectedExpense(null);
      setPayoutRef("");
    } catch (err: any) {
      toast({
        title: "Settlement Failed",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Bulk Approve all currently filtered pending
  const handleBulkApprove = async () => {
    const pendingList = filteredExpenses.filter((e) => e.status === "submitted");
    if (pendingList.length === 0) return;

    if (!confirm(`Are you sure you want to approve all ${pendingList.length} pending expense claims?`)) return;

    setActionLoading(true);
    try {
      const nowIso = new Date().toISOString();
      const ids = pendingList.map((e) => e.id);
      const nextHistMap: Record<string, any[]> = {};
      const results = await Promise.all(
        pendingList.map((exp) => {
          const hist = [
            ...getExpenseTimeline(exp),
            {
              at: nowIso,
              actor: "Business HR",
              role: "hr",
              action: "Approved by HR",
              details: `Bulk approved ₹${Number(exp.amount).toLocaleString("en-IN")}`,
            },
          ];
          nextHistMap[exp.id] = hist;
          return supabase
            .from("employee_expenses")
            .update({
              status: "approved",
              approved_amount: exp.amount,
              reviewed_at: nowIso,
              updated_at: nowIso,
              activity_history: hist,
            } as any)
            .eq("id", exp.id);
        })
      );
      const error = results.find((r) => r.error)?.error;

      if (error) throw error;

      toast({
        title: "Bulk Approval Complete",
        description: `Successfully approved ${pendingList.length} claims.`,
      });

      setExpenses((prev) =>
        prev.map((item) =>
          ids.includes(item.id)
            ? { ...item, status: "approved", approved_amount: item.amount, reviewed_at: nowIso, updated_at: nowIso, activity_history: nextHistMap[item.id] }
            : item
        )
      );
    } catch (err: any) {
      toast({
        title: "Bulk Approval Failed",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    const headers = [
      "Claim No",
      "Date",
      "Employee Name",
      "Designation",
      "Type",
      "Category",
      "Distance (KM)",
      "Rate/KM",
      "From - To",
      "Claim Amount (INR)",
      "Approved Amount (INR)",
      "Status",
      "Description",
      "Receipt URL",
      "Payment Ref",
    ];

    const rows = searchedLedgerExpenses.map((e) => [
      e.claim_number || "",
      e.expense_date,
      `"${e.employees?.name || ""}"`,
      `"${e.employees?.designation || ""}"`,
      e.expense_type,
      `"${e.category_name}"`,
      e.distance_km || "",
      e.rate_per_km || "",
      `"${e.travel_from || ""} - ${e.travel_to || ""}"`,
      e.amount,
      e.approved_amount || e.amount,
      e.status,
      `"${(e.description || "").replace(/"/g, '""')}"`,
      `"${collectClaimReceipts(e, getNormalizedEntries(e))
        .map((r) => `[${r.tripLabel} - ${r.fieldLabel}] ${r.url}`)
        .join(" | ")
        .replace(/"/g, '""')}"`,
      `"${e.payment_ref_no || ""}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Expenses_Report_${selectedMonth || "all"}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export All Employee Budgets to CSV
  const handleExportAllBudgetsCSV = () => {
    const list = Object.values(advanceAllotments);
    const headers = [
      "Employee Name",
      "Allotted Budget (INR)",
      "Used / Deducted (INR)",
      "Remaining Balance (INR)",
      "Alert Threshold (INR)",
      "Status",
      "Total Claims Count",
    ];
    const rows = list.map((a) => {
      const used = Math.max(0, Math.round((Number(a.allotted_amount || 0) - Number(a.remaining_balance || 0)) * 100) / 100);
      const isLow = a.threshold_amount > 0 && a.remaining_balance <= a.threshold_amount;
      const empClaimsCount = expenses.filter((e) => e.employee_id === a.employee_id).length;
      return [
        `"${(a.employee_name || "").replace(/"/g, '""')}"`,
        a.allotted_amount,
        used,
        a.remaining_balance,
        a.threshold_amount,
        isLow ? "Low Balance" : "Healthy",
        empClaimsCount,
      ];
    });
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", `Employee_Advance_Budgets_${format(new Date(), "yyyy-MM-dd")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export Single Employee Budget & Claims to CSV
  const handleExportEmployeeBudgetCSV = (allot: AdvanceAllotment) => {
    const empClaims = expenses.filter((e) => e.employee_id === allot.employee_id);
    const used = Math.max(0, Math.round((Number(allot.allotted_amount || 0) - Number(allot.remaining_balance || 0)) * 100) / 100);
    const headers = [
      "Employee Name",
      "Allotted Budget (INR)",
      "Used (INR)",
      "Remaining Balance (INR)",
      "Threshold (INR)",
      "Claim No",
      "Expense Date",
      "Category",
      "Type",
      "Claim Amount (INR)",
      "Approved Amount (INR)",
      "Status",
      "Description",
    ];
    const rows =
      empClaims.length > 0
        ? empClaims.map((c) => [
            `"${(allot.employee_name || "").replace(/"/g, '""')}"`,
            allot.allotted_amount,
            used,
            allot.remaining_balance,
            allot.threshold_amount,
            c.claim_number || "",
            c.expense_date,
            `"${(c.category_name || "").replace(/"/g, '""')}"`,
            c.expense_type,
            c.amount,
            c.approved_amount !== undefined && c.approved_amount !== null ? c.approved_amount : "",
            c.status,
            `"${(c.description || "").replace(/"/g, '""')}"`,
          ])
        : [
            [
              `"${(allot.employee_name || "").replace(/"/g, '""')}"`,
              allot.allotted_amount,
              used,
              allot.remaining_balance,
              allot.threshold_amount,
              "",
              "",
              "",
              "",
              0,
              0,
              "No Claims Yet",
              "",
            ],
          ];
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    const safeName = (allot.employee_name || "Employee").replace(/[^a-zA-Z0-9_-]/g, "_");
    link.setAttribute("download", `${safeName}_Budget_Claims_${format(new Date(), "yyyy-MM-dd")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Normalize sub-entries inside a monthly Local or Outstation card (with legacy 1-entry fallback)
  const getNormalizedEntries = (exp: ExpenseItem | null | undefined): any[] => {
    if (!exp) return [];
    if (Array.isArray(exp.entries) && exp.entries.length > 0) return exp.entries;
    return [
      {
        id: `legacy_${exp.id}`,
        expense_date: exp.expense_date,
        vehicle_type: exp.vehicle_type,
        distance_km: exp.distance_km,
        rate_per_km: exp.rate_per_km,
        travel_from: exp.travel_from,
        travel_to: exp.travel_to,
        trip_start_date: exp.trip_start_date,
        trip_end_date: exp.trip_end_date,
        amount: exp.amount,
        description: exp.description,
        receipt_url: exp.receipt_url,
        receipt_mime_type: exp.receipt_mime_type,
        outstation_details: exp.outstation_details,
      },
    ];
  };

  // Search helper (supports Claim # like 185412 or #185412, employee name, route, description, and sub-entries)
  const normalizedSearch = searchQuery.trim().toLowerCase().replace(/^#/, "");
  const matchesSearch = (e: ExpenseItem) => {
    if (!normalizedSearch) return true;
    const directMatch =
      (e.claim_number || "").toLowerCase().includes(normalizedSearch) ||
      (e.employees?.name || "").toLowerCase().includes(normalizedSearch) ||
      (e.category_name || "").toLowerCase().includes(normalizedSearch) ||
      (e.travel_from || "").toLowerCase().includes(normalizedSearch) ||
      (e.travel_to || "").toLowerCase().includes(normalizedSearch) ||
      (e.outstation_details?.trip_from || "").toLowerCase().includes(normalizedSearch) ||
      (e.outstation_details?.trip_to || "").toLowerCase().includes(normalizedSearch) ||
      (e.description || "").toLowerCase().includes(normalizedSearch);
    if (directMatch) return true;
    return getNormalizedEntries(e).some(
      (sub: any) =>
        (sub.travel_from || "").toLowerCase().includes(normalizedSearch) ||
        (sub.travel_to || "").toLowerCase().includes(normalizedSearch) ||
        (sub.description || "").toLowerCase().includes(normalizedSearch) ||
        (sub.vehicle_type || "").toLowerCase().includes(normalizedSearch) ||
        (sub.outstation_details?.trip_from || "").toLowerCase().includes(normalizedSearch) ||
        (sub.outstation_details?.trip_to || "").toLowerCase().includes(normalizedSearch) ||
        (sub.outstation_details?.purpose || "").toLowerCase().includes(normalizedSearch)
    );
  };

  // Filter Logic (always ignore unsent employee drafts)
  const submittedOnlyExpenses = expenses.filter((e) => e.status !== "draft");
  const filteredExpenses = submittedOnlyExpenses.filter((e) => {
    // Dedicated Date Range filter
    if (fromDateFilter && e.expense_date < fromDateFilter) return false;
    if (toDateFilter && e.expense_date > toDateFilter) return false;

    // Month filter (only applied if explicit from/to dates are not set)
    if (!fromDateFilter && !toDateFilter && selectedMonth && !e.expense_date.startsWith(selectedMonth)) {
      return false;
    }
    // Employee filter
    if (employeeFilter !== "all" && e.employee_id !== employeeFilter) return false;
    // Status filter
    if (statusFilter !== "all") {
      if (statusFilter === "paid" || statusFilter === "Settled" || statusFilter === "settled") {
        if (e.status !== "paid" && e.status !== "Settled" && e.status !== "settled") return false;
      } else if (statusFilter === "submitted") {
        if (e.status !== "submitted") return false;
      } else if (statusFilter === "approved") {
        if (e.status !== "approved") return false;
      } else if (statusFilter === "rejected") {
        if (e.status !== "rejected") return false;
      } else {
        if (e.status !== statusFilter) return false;
      }
    }
    // Category filter
    if (categoryFilter !== "all" && e.category_name !== categoryFilter) return false;
    return true;
  });

  // Sortable searched ledger expenses
  const searchedLedgerExpenses = useMemo(() => {
    const list = filteredExpenses.filter(matchesSearch);
    return list.slice().sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case "date": {
          const dateA = a.expense_date || "";
          const dateB = b.expense_date || "";
          comparison = dateA.localeCompare(dateB);
          if (comparison === 0) {
            comparison = (a.claim_number || "").localeCompare(b.claim_number || "");
          }
          break;
        }
        case "employee": {
          const nameA = (a.employees?.name || "").toLowerCase();
          const nameB = (b.employees?.name || "").toLowerCase();
          comparison = nameA.localeCompare(nameB);
          break;
        }
        case "category": {
          const catA = `${a.expense_type} ${a.category_name || ""}`.toLowerCase();
          const catB = `${b.expense_type} ${b.category_name || ""}`.toLowerCase();
          comparison = catA.localeCompare(catB);
          break;
        }
        case "description": {
          const descA = `${a.travel_from || ""} ${a.travel_to || ""} ${a.description || ""}`.toLowerCase();
          const descB = `${b.travel_from || ""} ${b.travel_to || ""} ${b.description || ""}`.toLowerCase();
          comparison = descA.localeCompare(descB);
          break;
        }
        case "claim_amount": {
          const amtA = Number(a.amount || 0);
          const amtB = Number(b.amount || 0);
          comparison = amtA - amtB;
          break;
        }
        case "approved_amount": {
          const amtA = Number(a.approved_amount !== undefined ? a.approved_amount : (a.status === "approved" || a.status === "paid" || a.status === "Settled" ? a.amount : 0));
          const amtB = Number(b.approved_amount !== undefined ? b.approved_amount : (b.status === "approved" || b.status === "paid" || b.status === "Settled" ? b.amount : 0));
          comparison = amtA - amtB;
          break;
        }
        case "status": {
          const stA = (a.status || "").toLowerCase();
          const stB = (b.status || "").toLowerCase();
          comparison = stA.localeCompare(stB);
          break;
        }
        case "receipt": {
          const recA = collectClaimReceipts(a, getNormalizedEntries(a)).length;
          const recB = collectClaimReceipts(b, getNormalizedEntries(b)).length;
          comparison = recA - recB;
          break;
        }
        case "disburse": {
          const disA = (a.status || "").toLowerCase();
          const disB = (b.status || "").toLowerCase();
          comparison = disA.localeCompare(disB);
          break;
        }
        default:
          comparison = 0;
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [filteredExpenses, searchQuery, sortField, sortDirection]);

  const pendingExpenses = submittedOnlyExpenses.filter((e) => e.status === "submitted");
  const searchedPendingExpenses = pendingExpenses.filter(matchesSearch);

  // Summary Metrics
  const totalClaimed = filteredExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalApproved = filteredExpenses
    .filter((e) => e.status === "approved" || e.status === "paid")
    .reduce((sum, e) => sum + Number(e.approved_amount !== undefined ? e.approved_amount : e.amount), 0);
  const totalPaid = filteredExpenses
    .filter((e) => e.status === "paid")
    .reduce((sum, e) => sum + Number(e.approved_amount !== undefined ? e.approved_amount : e.amount), 0);
  const totalDistanceKM = filteredExpenses
    .filter((e) => e.expense_type === "travel_km")
    .reduce((sum, e) => sum + Number(e.distance_km || 0), 0);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "submitted":
        return <Badge className="bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-100 font-medium">Pending Review</Badge>;
      case "approved":
        return <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-100 font-medium">Approved</Badge>;
      case "paid":
      case "settled":
      case "Settled":
        return <Badge className="bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-100 font-medium">Paid / Settled</Badge>;
      case "rejected":
        return <Badge className="bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-100 font-medium">Rejected</Badge>;
      case "Send to Accounts":
      case "Sent to Accounts":
        return <Badge className="bg-purple-100 text-purple-800 border-purple-300 hover:bg-purple-100 font-medium">Send to Accounts</Badge>;
      case "Approved by Accounts":
        return <Badge className="bg-sky-100 text-sky-800 border-sky-300 hover:bg-sky-100 font-medium">Approved by Accounts</Badge>;
      default:
        return <Badge variant="outline" className="bg-indigo-50/70 text-indigo-700 border-indigo-200 font-medium">{status}</Badge>;
    }
  };

  if (!isExpenseModuleEnabled) {
    return <AddonPurchaseGate module="expense" />;
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 border border-indigo-200 rounded-lg text-indigo-700">
              <Receipt className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Employee Expenses & Claims</h1>
              <p className="text-sm text-slate-500">
                Review daily claims, configure travel per-km rates, approve bills, and track monthly disbursements.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-44 bg-white shadow-sm"
          />
          <Button variant="outline" onClick={handleExportCSV} className="gap-2 shadow-sm">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white shadow-sm border-slate-200">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Claimed</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1">₹{totalClaimed.toLocaleString("en-IN")}</h3>
              <p className="text-xs text-slate-500 mt-1">{filteredExpenses.length} claims in {format(parseISO(`${selectedMonth}-01`), "MMMM yyyy")}</p>
            </div>
            <div className="p-3 bg-slate-100 rounded-xl text-slate-700">
              <IndianRupee className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white shadow-sm border-slate-200">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Approved Amount</p>
              <h3 className="text-2xl font-bold text-emerald-700 mt-1">₹{totalApproved.toLocaleString("en-IN")}</h3>
              <p className="text-xs text-slate-500 mt-1">Ready for settlement</p>
            </div>
            <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white shadow-sm border-slate-200">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider">Disbursed / Paid</p>
              <h3 className="text-2xl font-bold text-blue-700 mt-1">₹{totalPaid.toLocaleString("en-IN")}</h3>
              <p className="text-xs text-slate-500 mt-1">Settled to bank/cash</p>
            </div>
            <div className="p-3 bg-blue-50 rounded-xl text-blue-600">
              <CreditCard className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white shadow-sm border-slate-200">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-amber-600 uppercase tracking-wider">Travel Logged</p>
              <h3 className="text-2xl font-bold text-amber-700 mt-1">{totalDistanceKM.toFixed(1)} <span className="text-sm font-semibold">KM</span></h3>
              <p className="text-xs text-slate-500 mt-1">Bike & Car distance logged</p>
            </div>
            <div className="p-3 bg-amber-50 rounded-xl text-amber-600">
              <Bike className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Low Advance Balance Threshold Alert Banner */}
      {advancePaymentEnabled && (() => {
        const lowList = Object.values(advanceAllotments).filter(
          (a) => a.threshold_amount > 0 && a.remaining_balance <= a.threshold_amount
        );
        if (lowList.length === 0) return null;
        return (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950">
                <span className="font-bold block">Low Advance Balance Alert ({lowList.length})</span>
                <span>
                  {lowList
                    .map((a) => `${a.employee_name}: ₹${a.remaining_balance.toLocaleString("en-IN")} left (Threshold: ₹${a.threshold_amount.toLocaleString("en-IN")})`)
                    .join(" • ")}
                </span>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setActiveTab("budget")}
              className="h-8 text-xs border-amber-400 bg-white text-amber-900 hover:bg-amber-100 shrink-0 font-semibold"
            >
              View in Budget Tab
            </Button>
          </div>
        );
      })()}

      {/* Main Content Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="pending" className="gap-2 relative">
            <Clock className="h-4 w-4" />
            Pending Approvals
            {pendingExpenses.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-xs font-bold bg-amber-500 text-white rounded-full">
                {pendingExpenses.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="all" className="gap-2">
            <FileText className="h-4 w-4" />
            All Expenses Ledger
          </TabsTrigger>
          {advancePaymentEnabled && (
            <TabsTrigger value="budget" className="gap-2">
              <Wallet className="h-4 w-4" />
              Budget
            </TabsTrigger>
          )}
          <TabsTrigger value="settings" className="gap-2">
            <SlidersHorizontal className="h-4 w-4" />
            Settings
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PENDING APPROVALS */}
        <TabsContent value="pending" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg font-semibold text-slate-900">Pending Expense Claims</CardTitle>
                <CardDescription>
                  Review submitted bills, 6-digit claim tracking numbers, travel distances, and approve or reject.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-64">
                  <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Claim # or employee..."
                    className="pl-8 h-9 text-xs bg-white"
                  />
                </div>
                {pendingExpenses.length > 0 && (
                  <Button 
                    onClick={handleBulkApprove} 
                    disabled={actionLoading}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 shadow-sm h-9"
                  >
                    <Check className="h-4 w-4" /> Approve All ({pendingExpenses.length})
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {searchedPendingExpenses.length === 0 ? (
                <div className="py-16 text-center text-slate-500">
                  <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto mb-3" />
                  <h4 className="text-base font-semibold text-slate-700">
                    {normalizedSearch ? "No Matching Pending Claims" : "All Caught Up!"}
                  </h4>
                  <p className="text-sm text-slate-500">
                    {normalizedSearch
                      ? `No pending claims match "${searchQuery}". Try clearing the search filter.`
                      : "There are no pending expense claims awaiting HR review."}
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead className="w-32">Date / Claim #</TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Type & Category</TableHead>
                      <TableHead>Claim Details</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-center w-20">Receipt</TableHead>
                      <TableHead className="text-right w-44">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {searchedPendingExpenses.map((exp) => {
                      const rowEntries = getNormalizedEntries(exp);
                      const entryCount = rowEntries.length;
                      return (
                      <TableRow key={exp.id} onClick={() => setSelectedOutstationItem(exp)} className="hover:bg-slate-50/70 cursor-pointer" title="Click to view all entries, details & history">
                        <TableCell className="font-medium text-xs text-slate-600">
                          <div>{format(parseISO(exp.expense_date), "dd MMM yyyy")}</div>
                          {exp.claim_number && (
                            <span className="inline-flex items-center gap-0.5 mt-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[11px] font-bold">
                              #{exp.claim_number}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-slate-900 text-sm">{exp.employees?.name}</div>
                          <div className="text-xs text-slate-500">{exp.employees?.designation || "Staff"}</div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 flex-wrap font-medium text-slate-800 text-sm">
                            {exp.expense_type === "outstation" ? (
                              <Badge variant="outline" className="gap-1 border-indigo-300 text-indigo-800 bg-indigo-50 font-semibold text-xs">
                                <Plane className="h-3 w-3" /> Outstation {entryCount > 1 ? "Monthly" : "Trip"}
                              </Badge>
                            ) : exp.expense_type === "travel_km" ? (
                              <Badge variant="outline" className="gap-1 border-amber-300 text-amber-800 bg-amber-50 font-semibold text-xs">
                                {exp.vehicle_type === 'car' ? <Car className="h-3 w-3" /> : exp.vehicle_type === 'auto' ? <Bus className="h-3 w-3" /> : <Bike className="h-3 w-3" />}
                                {entryCount > 1 ? "Local Monthly" : `Local (${exp.vehicle_type === 'car' ? 'Car' : exp.vehicle_type === 'auto' ? 'Public Transport' : 'Bike'})`}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="border-slate-300">
                                {exp.category_name}
                              </Badge>
                            )}
                            {entryCount > 1 && (
                              <Badge className="bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-100 text-[10px] font-bold">
                                {entryCount} {exp.expense_type === "outstation" ? "Trips" : "Daily Entries"}
                              </Badge>
                            )}
                          </div>
                          {exp.merchant_name && (
                            <div className="text-xs text-slate-500 mt-0.5">Vendor: {exp.merchant_name}</div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-xs">
                          {exp.expense_type === "outstation" ? (
                            <div className="text-xs space-y-1">
                              <div className="font-semibold text-slate-900 flex items-center gap-1 flex-wrap">
                                <MapPin className="h-3 w-3 shrink-0 text-indigo-500" />
                                <span>
                                  {entryCount > 1
                                    ? `${rowEntries[0]?.travel_from || exp.travel_from} → ${rowEntries[0]?.travel_to || exp.travel_to} + ${entryCount - 1} more`
                                    : `${exp.outstation_details?.trip_from || exp.travel_from} → ${exp.outstation_details?.trip_to || exp.travel_to}`}
                                </span>
                                <Badge className="bg-indigo-100 text-indigo-700 text-[10px] px-1 py-0 hover:bg-indigo-100 ml-1">
                                  {entryCount > 1 ? `${entryCount} Trips` : `${exp.outstation_details?.trip_days || 1} Days`}
                                </Badge>
                              </div>
                              <div className="text-slate-500 line-clamp-1 text-[11px]">
                                {exp.outstation_details?.purpose || exp.description || "Official tour"}
                              </div>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => { e.stopPropagation(); setSelectedOutstationItem(exp); }}
                                className="h-6 text-[11px] px-2 gap-1 text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100"
                              >
                                <Eye className="h-3 w-3" /> {entryCount > 1 ? `View All Trips (${entryCount})` : "View Tour Breakdown"}
                              </Button>
                            </div>
                          ) : exp.expense_type === "travel_km" ? (
                            <div className="text-xs space-y-1">
                              <span className="font-semibold text-slate-800 block">
                                {entryCount > 1
                                  ? `Total ${exp.distance_km} KM across ${entryCount} daily entries`
                                  : `${exp.distance_km} KM @ ₹${exp.rate_per_km}/KM (${exp.vehicle_type?.toUpperCase()})`}
                              </span>
                              {exp.travel_from && exp.travel_to && entryCount <= 1 && (
                                <div className="text-slate-500 flex items-center gap-1 truncate">
                                  <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                                  <span>{exp.travel_from} → {exp.travel_to}</span>
                                </div>
                              )}
                              {entryCount > 1 && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => { e.stopPropagation(); setSelectedOutstationItem(exp); }}
                                  className="h-6 text-[11px] px-2 gap-1 text-amber-800 border-amber-200 bg-amber-50/70 hover:bg-amber-100"
                                >
                                  <Eye className="h-3 w-3" /> View All Entries ({entryCount})
                                </Button>
                              )}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-600 line-clamp-2">
                              {exp.description || "No description provided"}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <span className="font-bold text-slate-900 text-base">₹{Number(exp.amount).toLocaleString("en-IN")}</span>
                        </TableCell>
                        <TableCell className="text-center">
                          {(() => {
                            const recs = collectClaimReceipts(exp, rowEntries);
                            if (recs.length === 0) return <span className="text-xs text-slate-400">—</span>;
                            const fieldsSummary = Array.from(new Set(recs.map((r) => r.shortLabel))).join(", ");
                            return (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => { e.stopPropagation(); openClaimReceipts(exp); }}
                                className="h-7 px-2 text-[11px] gap-1 text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 font-semibold whitespace-nowrap"
                                title={`View ${recs.length} bill${recs.length > 1 ? "s" : ""}: ${fieldsSummary}`}
                              >
                                <Eye className="h-3 w-3" /> {recs.length} {recs.length === 1 ? "Bill" : "Bills"}
                              </Button>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              onClick={(e) => { e.stopPropagation(); handleApprove(exp); }}
                              disabled={actionLoading}
                              className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2.5 gap-1"
                              title="Full Approve"
                            >
                              <Check className="h-3.5 w-3.5" /> Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedExpense(exp);
                                setCustomApprovedAmount(String(exp.amount));
                                setPartialApproveOpen(true);
                              }}
                              className="h-8 text-xs px-2"
                              title="Partial Approve"
                            >
                              ₹
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedExpense(exp);
                                setRejectModalOpen(true);
                              }}
                              className="h-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50 text-xs px-2"
                              title="Reject"
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: ALL EXPENSES LEDGER */}
        <TabsContent value="all" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 border-b">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Filter className="h-4 w-4 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-600 uppercase">Filters:</span>
                </div>

                <div className="relative w-64">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Claim # (e.g. 185412), name..."
                    className="pl-8 h-8 text-xs bg-white"
                  />
                </div>

                <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
                  <SelectTrigger className="w-44 h-8 text-xs bg-white">
                    <SelectValue placeholder="All Employees" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Employees</SelectItem>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-32 h-8 text-xs bg-white">
                    <SelectValue placeholder="All" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="submitted">Pending Review</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="paid">Paid / Settled</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    {/* Configurable Workflow Statuses */}
                    {disbursementStatuses.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Dedicated Date Range Filter */}
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/90 border border-slate-200">
                  <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  <span className="text-[11px] font-semibold text-slate-600">From:</span>
                  <Input
                    type="date"
                    value={fromDateFilter}
                    onChange={(e) => setFromDateFilter(e.target.value)}
                    className="h-7 w-32 px-1 text-xs bg-white border-slate-300 shadow-none"
                  />
                  <span className="text-[11px] font-semibold text-slate-600">To:</span>
                  <Input
                    type="date"
                    value={toDateFilter}
                    onChange={(e) => setToDateFilter(e.target.value)}
                    className="h-7 w-32 px-1 text-xs bg-white border-slate-300 shadow-none"
                  />
                  {(fromDateFilter || toDateFilter) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setFromDateFilter("");
                        setToDateFilter("");
                      }}
                      className="h-7 px-1.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                      title="Clear Date Filter"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>

                <div className="ml-auto text-xs text-slate-500">
                  Showing <b>{searchedLedgerExpenses.length}</b> records
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {searchedLedgerExpenses.length === 0 ? (
                <div className="py-16 text-center text-slate-500">
                  <p className="text-sm">No expense records found matching selected filters or Claim #.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      {/* 1. Date / Claim # */}
                      <TableHead
                        className="w-32 cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("date")}
                      >
                        <div className="flex items-center gap-1 font-semibold text-slate-700">
                          Date / Claim #
                          {sortField === "date" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 2. Employee */}
                      <TableHead
                        className="cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("employee")}
                      >
                        <div className="flex items-center gap-1 font-semibold text-slate-700">
                          Employee
                          {sortField === "employee" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 3. Category / Type */}
                      <TableHead
                        className="cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("category")}
                      >
                        <div className="flex items-center gap-1 font-semibold text-slate-700">
                          Category / Type
                          {sortField === "category" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 4. Description / Trip */}
                      <TableHead
                        className="cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("description")}
                      >
                        <div className="flex items-center gap-1 font-semibold text-slate-700">
                          Description / Trip
                          {sortField === "description" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 5. Claim Amount */}
                      <TableHead
                        className="text-right cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("claim_amount")}
                      >
                        <div className="flex items-center justify-end gap-1 font-semibold text-slate-700">
                          Claim Amount
                          {sortField === "claim_amount" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 6. Approved Amount */}
                      <TableHead
                        className="text-right cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("approved_amount")}
                      >
                        <div className="flex items-center justify-end gap-1 font-semibold text-slate-700">
                          Approved Amount
                          {sortField === "approved_amount" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 7. Status */}
                      <TableHead
                        className="text-center cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("status")}
                      >
                        <div className="flex items-center justify-center gap-1 font-semibold text-slate-700">
                          Status
                          {sortField === "status" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 8. Receipt */}
                      <TableHead
                        className="text-center w-20 cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("receipt")}
                      >
                        <div className="flex items-center justify-center gap-1 font-semibold text-slate-700">
                          Receipt
                          {sortField === "receipt" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>

                      {/* 9. Disburse */}
                      <TableHead
                        className="text-right w-36 cursor-pointer hover:bg-slate-100 transition-colors select-none"
                        onClick={() => handleSort("disburse")}
                      >
                        <div className="flex items-center justify-end gap-1 font-semibold text-slate-700">
                          Disburse
                          {sortField === "disburse" ? (
                            sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5 text-indigo-600" /> : <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-400 opacity-60" />
                          )}
                        </div>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {searchedLedgerExpenses.map((exp) => {
                      const rowEntries = getNormalizedEntries(exp);
                      const entryCount = rowEntries.length;
                      return (
                      <TableRow key={exp.id} onClick={() => setSelectedOutstationItem(exp)} className="hover:bg-slate-50/70 cursor-pointer" title="Click to view all entries, details & history">
                        <TableCell className="font-medium text-xs text-slate-600">
                          <div>{format(parseISO(exp.expense_date), "dd MMM yyyy")}</div>
                          {exp.claim_number && (
                            <span className="inline-flex items-center gap-0.5 mt-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[11px] font-bold">
                              #{exp.claim_number}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-slate-900 text-sm">{exp.employees?.name}</div>
                          <div className="text-xs text-slate-500">{exp.employees?.designation || "Staff"}</div>
                        </TableCell>
                        <TableCell>
                          {exp.expense_type === "outstation" ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              <Badge variant="outline" className="gap-1 border-indigo-300 text-indigo-800 bg-indigo-50 font-semibold text-xs">
                                <Plane className="h-3 w-3" /> Outstation
                              </Badge>
                              {entryCount > 1 && (
                                <Badge className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                                  {entryCount} Trips
                                </Badge>
                              )}
                            </div>
                          ) : exp.expense_type === "travel_km" ? (
                            <div>
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="text-xs font-semibold text-slate-800">
                                  {entryCount > 1
                                    ? "Local Monthly"
                                    : `Local (${exp.vehicle_type === 'car' ? 'Car' : exp.vehicle_type === 'auto' ? 'Cab/Auto' : 'Bike'})`}
                                </span>
                                {entryCount > 1 && (
                                  <Badge className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                                    {entryCount} Entries
                                  </Badge>
                                )}
                              </div>
                              <span className="block text-[11px] text-amber-700 font-medium">
                                {entryCount > 1
                                  ? `Total ${exp.distance_km} KM logged`
                                  : `${exp.distance_km} KM @ ₹${exp.rate_per_km}/KM`}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-slate-800">{exp.category_name}</span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-xs text-xs text-slate-600">
                          {exp.expense_type === "outstation" ? (
                            <div className="space-y-1">
                              <div className="font-semibold text-slate-900 flex items-center gap-1 flex-wrap">
                                <MapPin className="h-3 w-3 shrink-0 text-indigo-500" />
                                <span>
                                  {entryCount > 1
                                    ? `${rowEntries[0]?.travel_from || exp.travel_from} → ${rowEntries[0]?.travel_to || exp.travel_to} + ${entryCount - 1} more`
                                    : `${exp.outstation_details?.trip_from || exp.travel_from} → ${exp.outstation_details?.trip_to || exp.travel_to}`}
                                </span>
                                <Badge className="bg-indigo-100 text-indigo-700 text-[10px] px-1 py-0 hover:bg-indigo-100 ml-1">
                                  {entryCount > 1 ? `${entryCount} Trips` : `${exp.outstation_details?.trip_days || 1} Days`}
                                </Badge>
                              </div>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => { e.stopPropagation(); setSelectedOutstationItem(exp); }}
                                className="h-6 text-[11px] px-2 gap-1 text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100"
                              >
                                <Eye className="h-3 w-3" /> {entryCount > 1 ? `View All Trips (${entryCount})` : "View Tour Breakdown"}
                              </Button>
                            </div>
                          ) : exp.expense_type === "travel_km" ? (
                            <div className="space-y-1">
                              <span className="block truncate">
                                {entryCount > 1
                                  ? `${rowEntries[0]?.travel_from || 'Start'} → ${rowEntries[0]?.travel_to || 'End'} + ${entryCount - 1} more`
                                  : `${exp.travel_from} → ${exp.travel_to}`}
                              </span>
                              {entryCount > 1 && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => { e.stopPropagation(); setSelectedOutstationItem(exp); }}
                                  className="h-6 text-[11px] px-2 gap-1 text-amber-800 border-amber-200 bg-amber-50/70 hover:bg-amber-100"
                                >
                                  <Eye className="h-3 w-3" /> View All Entries ({entryCount})
                                </Button>
                              )}
                            </div>
                          ) : (
                            <span className="truncate block">{exp.description || exp.merchant_name || "—"}</span>
                          )}
                          {exp.rejection_reason && (
                            <span className="block text-rose-600 text-[11px] font-medium mt-0.5">
                              Rejected: {exp.rejection_reason}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-medium text-slate-900">
                          ₹{Number(exp.amount).toLocaleString("en-IN")}
                        </TableCell>
                        <TableCell className="text-right font-bold text-emerald-700">
                          {exp.status === "approved" || exp.status === "paid" ? (
                            `₹${Number(exp.approved_amount !== undefined ? exp.approved_amount : exp.amount).toLocaleString("en-IN")}`
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          {getStatusBadge(exp.status)}
                        </TableCell>
                        <TableCell className="text-center">
                          {(() => {
                            const recs = collectClaimReceipts(exp, rowEntries);
                            if (recs.length === 0) return <span className="text-xs text-slate-300">—</span>;
                            const fieldsSummary = Array.from(new Set(recs.map((r) => r.shortLabel))).join(", ");
                            return (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => { e.stopPropagation(); openClaimReceipts(exp); }}
                                className="h-7 px-2 text-[11px] gap-1 text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 font-semibold whitespace-nowrap"
                                title={`View ${recs.length} bill${recs.length > 1 ? "s" : ""}: ${fieldsSummary}`}
                              >
                                <Eye className="h-3 w-3" /> {recs.length}
                              </Button>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          {exp.status === "rejected" ? (
                            <span className="text-xs text-slate-300">—</span>
                          ) : exp.status === "submitted" ? (
                            <span className="text-xs text-slate-400 italic">Pending Approval</span>
                          ) : (
                            <div className="flex items-center justify-end">
                              <Select
                                value={
                                  exp.status === "paid" || exp.status === "settled"
                                    ? "Settled"
                                    : disbursementStatuses.includes(exp.status)
                                    ? exp.status
                                    : exp.status === "approved"
                                    ? "approved_default"
                                    : exp.status
                                }
                                onValueChange={(val) => {
                                  if (val === "approved_default") return;
                                  handleDisburseStatusChange(exp, val);
                                }}
                              >
                                <SelectTrigger className="h-7 w-[142px] text-[11px] font-semibold bg-white border-slate-300 shadow-none">
                                  <SelectValue placeholder="Disburse Action" />
                                </SelectTrigger>
                                <SelectContent align="end">
                                  {exp.status === "approved" && (
                                    <SelectItem value="approved_default" disabled className="text-xs text-slate-400">
                                      Select Disburse Action
                                    </SelectItem>
                                  )}
                                  {disbursementStatuses
                                    .filter((st) => st !== ADVANCE_DISBURSE_CATEGORY || (advancePaymentEnabled && Boolean(advanceAllotments[exp.employee_id])))
                                    .map((st) => (
                                    <SelectItem key={st} value={st} className="text-xs font-medium">
                                      {st}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: SETTINGS (Vehicle Per-KM Rates & Disbursement Workflow Statuses) */}
        <TabsContent value="settings" className="space-y-6">
          {/* SECTION 1: Vehicle & Travel Per-KM Rates */}
          <Card className="max-w-3xl border-slate-200 shadow-sm">
            <CardHeader className="p-5 border-b">
              <CardTitle className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Bike className="h-5 w-5 text-indigo-600" />
                Vehicle & Travel Per-KM Rates
              </CardTitle>
              <CardDescription>
                Configure reimbursement rates per kilometer for employee travel using personal vehicles (Bike, Car).
                When an employee logs travel distance (KM), the payable amount calculates automatically using these rates. Cab / Auto / Public Transport claims use direct fare entered by the employee.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* Two-Wheeler / Bike */}
                <div className="p-4 border rounded-xl bg-slate-50/50 space-y-3">
                  <div className="flex items-center gap-2 text-indigo-700 font-semibold text-sm">
                    <Bike className="h-5 w-5" /> Two-Wheeler / Bike
                  </div>
                  <div>
                    <Label className="text-xs text-slate-500">Rate per Kilometer (₹ / KM)</Label>
                    <div className="relative mt-1">
                      <span className="absolute left-3 top-2.5 text-slate-500 text-sm">₹</span>
                      <Input
                        type="number"
                        step="0.25"
                        min="0"
                        value={vehicleRates.bike}
                        onChange={(e) => setVehicleRates({ ...vehicleRates, bike: parseFloat(e.target.value) || 0 })}
                        className="pl-7 bg-white font-bold"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">Standard rate: ₹3.00 - ₹4.50 / KM</p>
                </div>

                {/* Four-Wheeler / Car */}
                <div className="p-4 border rounded-xl bg-slate-50/50 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                    <Car className="h-5 w-5" /> Four-Wheeler / Car
                  </div>
                  <div>
                    <Label className="text-xs text-slate-500">Rate per Kilometer (₹ / KM)</Label>
                    <div className="relative mt-1">
                      <span className="absolute left-3 top-2.5 text-slate-500 text-sm">₹</span>
                      <Input
                        type="number"
                        step="0.50"
                        min="0"
                        value={vehicleRates.car}
                        onChange={(e) => setVehicleRates({ ...vehicleRates, car: parseFloat(e.target.value) || 0 })}
                        className="pl-7 bg-white font-bold"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">Standard rate: ₹7.00 - ₹10.00 / KM</p>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button 
                  onClick={handleSaveRates} 
                  disabled={savingRates} 
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2 shadow-sm"
                >
                  <Save className="h-4 w-4" />
                  {savingRates ? "Saving Rates..." : "Save Vehicle Rates"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* SECTION 2: Disbursement Workflow Statuses */}
          <Card className="max-w-3xl border-slate-200 shadow-sm">
            <CardHeader className="p-5 border-b">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-emerald-600" />
                    Disbursement Workflow Statuses
                  </CardTitle>
                  <CardDescription>
                    Customize the options displayed in the Disburse column dropdown (e.g. Send to Accounts, Approved by Accounts, Settled).
                    Admins can add new custom statuses or remove existing ones to match internal financial workflows.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    saveDisbursementStatuses(DEFAULT_DISBURSE_STATUSES);
                    toast({
                      title: "Workflow Reset",
                      description: "Disbursement statuses reset to standard defaults.",
                    });
                  }}
                  className="gap-1.5 text-xs text-slate-600 hover:text-slate-900 shrink-0 self-start sm:self-auto"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset to Defaults
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-6 space-y-6">
              {/* Existing statuses list */}
              <div>
                <Label className="text-xs font-semibold text-slate-600 uppercase mb-3 block">
                  Active Disburse Workflow Options ({disbursementStatuses.length})
                </Label>
                <div className="flex flex-wrap gap-2.5">
                  {disbursementStatuses.map((statusName, index) => (
                    <div
                      key={index}
                      className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 border border-slate-300 rounded-lg text-xs font-medium text-slate-800 transition-colors shadow-xs"
                    >
                      <span className="flex h-2 w-2 rounded-full bg-emerald-500" />
                      <span>{statusName}</span>
                      {disbursementStatuses.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = disbursementStatuses.filter((_, i) => i !== index);
                            saveDisbursementStatuses(updated);
                            toast({
                              title: "Status Option Removed",
                              description: `"${statusName}" removed from disbursement workflow.`,
                            });
                          }}
                          className="text-slate-400 hover:text-rose-600 transition-colors ml-1 p-0.5 rounded"
                          title={`Remove "${statusName}"`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Add New Status Option */}
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 space-y-3">
                <Label className="text-xs font-semibold text-slate-700">Add Custom Disbursement Workflow Status</Label>
                <div className="flex gap-2">
                  <Input
                    value={newStatusInput}
                    onChange={(e) => setNewStatusInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddDisbursementStatus();
                      }
                    }}
                    placeholder="e.g. Sent to Accounts, Approved by Accounts, Settled..."
                    className="bg-white text-xs h-9"
                  />
                  <Button
                    type="button"
                    onClick={handleAddDisbursementStatus}
                    disabled={!newStatusInput.trim()}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 h-9 text-xs shrink-0 shadow-sm"
                  >
                    <Plus className="h-4 w-4" /> Add Option
                  </Button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Newly added statuses will immediately show in the table's Disburse dropdown, the Status badges, and the Status filter dropdown.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* SECTION 3: Employee Advance Payment Toggle */}
          <Card className="max-w-3xl border-slate-200 shadow-sm">
            <CardHeader className="p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <Wallet className="h-5 w-5 text-indigo-600" />
                    Employee Advance Payment &amp; Budget
                  </CardTitle>
                  <CardDescription>
                    Enable Advance Payment to unlock the Budget tab, auto-create the &quot;Advance Payment&quot; disbursement category for allotted employees, and auto-deduct approved claims from their advance balance.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <Label className="text-xs font-bold text-slate-700">
                    {advancePaymentEnabled ? "Enabled" : "Disabled"}
                  </Label>
                  <Switch
                    checked={advancePaymentEnabled}
                    disabled={savingAdvance}
                    onCheckedChange={handleToggleAdvancePayment}
                  />
                </div>
              </div>
              {advancePaymentEnabled && (
                <div className="pt-3 flex items-center justify-between border-t mt-3">
                  <span className="text-xs text-indigo-700 font-medium">
                    Allot employee budgets, thresholds, view employee claims, and export CSV in the Budget tab.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTab("budget")}
                    className="h-8 text-xs border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 font-semibold gap-1.5"
                  >
                    <Wallet className="h-3.5 w-3.5" /> Open Budget Tab
                  </Button>
                </div>
              )}
            </CardHeader>
          </Card>
        </TabsContent>

        {/* TAB 4: BUDGET & ADVANCE PAYMENT (Visible only when Advance Payment is Enabled in Settings) */}
        {advancePaymentEnabled && (
          <TabsContent value="budget" className="space-y-4">
            {/* Summary Strip */}
            {(() => {
              const allList = Object.values(advanceAllotments);
              const totalAllotted = allList.reduce((s, a) => s + Number(a.allotted_amount || 0), 0);
              const totalRemaining = allList.reduce((s, a) => s + Number(a.remaining_balance || 0), 0);
              const totalUsed = Math.max(0, totalAllotted - totalRemaining);
              const lowCount = allList.filter((a) => a.threshold_amount > 0 && a.remaining_balance <= a.threshold_amount).length;
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Card className="bg-white border-slate-200 shadow-sm">
                    <CardContent className="p-4">
                      <p className="text-[11px] font-semibold text-indigo-600 uppercase">Total Budget Allotted</p>
                      <h3 className="text-xl font-bold text-slate-900 mt-1">₹{totalAllotted.toLocaleString("en-IN")}</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">{allList.length} employee{allList.length === 1 ? "" : "s"}</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-white border-slate-200 shadow-sm">
                    <CardContent className="p-4">
                      <p className="text-[11px] font-semibold text-amber-600 uppercase">Used / Deducted</p>
                      <h3 className="text-xl font-bold text-amber-700 mt-1">₹{totalUsed.toLocaleString("en-IN")}</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">Auto-deducted on approval</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-white border-slate-200 shadow-sm">
                    <CardContent className="p-4">
                      <p className="text-[11px] font-semibold text-emerald-600 uppercase">Total Remaining</p>
                      <h3 className="text-xl font-bold text-emerald-700 mt-1">₹{totalRemaining.toLocaleString("en-IN")}</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">Available across team</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-white border-slate-200 shadow-sm">
                    <CardContent className="p-4">
                      <p className="text-[11px] font-semibold text-rose-600 uppercase">Low Balance Alerts</p>
                      <h3 className="text-xl font-bold text-rose-600 mt-1">{lowCount}</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">At or below threshold</p>
                    </CardContent>
                  </Card>
                </div>
              );
            })()}

            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <Wallet className="h-5 w-5 text-indigo-600" />
                    Advance Payment &amp; Employee Budgets
                  </CardTitle>
                  <CardDescription>
                    Allot budgets &amp; alert thresholds, click any employee to view all their submitted claims, or export budgets to CSV.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportAllBudgetsCSV}
                  disabled={Object.keys(advanceAllotments).length === 0}
                  className="gap-2 shadow-sm shrink-0"
                >
                  <Download className="h-4 w-4" /> Export Budgets CSV
                </Button>
              </CardHeader>

              <CardContent className="p-6 space-y-6">
                {/* Allot / Update Form */}
                <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-4">
                  <Label className="text-xs font-bold text-indigo-950 uppercase tracking-wider block">
                    Allot or Update Employee Advance Budget
                  </Label>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div className="sm:col-span-2">
                      <Label className="text-xs font-semibold text-slate-700">Select Employee *</Label>
                      <Select value={advEmployeeId} onValueChange={(val) => {
                        setAdvEmployeeId(val);
                        const existing = advanceAllotments[val];
                        if (existing) {
                          setAdvAmount(String(existing.allotted_amount));
                          setAdvThreshold(String(existing.threshold_amount));
                        } else {
                          setAdvAmount("");
                          setAdvThreshold("");
                        }
                      }}>
                        <SelectTrigger className="mt-1 bg-white h-9 text-xs">
                          <SelectValue placeholder="Choose employee..." />
                        </SelectTrigger>
                        <SelectContent>
                          {employees.map((emp) => (
                            <SelectItem key={emp.id} value={emp.id} className="text-xs">
                              {emp.name} {emp.designation ? `(${emp.designation})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">Advance Amount (₹) *</Label>
                      <Input
                        type="number"
                        min="1"
                        placeholder="e.g. 25000"
                        value={advAmount}
                        onChange={(e) => setAdvAmount(e.target.value)}
                        className="mt-1 bg-white h-9 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">Alert Threshold (₹)</Label>
                      <Input
                        type="number"
                        min="0"
                        placeholder="e.g. 5000"
                        value={advThreshold}
                        onChange={(e) => setAdvThreshold(e.target.value)}
                        className="mt-1 bg-white h-9 text-xs font-bold"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      onClick={handleSaveEmployeeAdvance}
                      disabled={savingAdvance}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 h-9 text-xs font-semibold"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {advEmployeeId && advanceAllotments[advEmployeeId] ? "Update Advance Budget" : "Allot Advance Budget"}
                    </Button>
                  </div>
                </div>

                {/* Employee-wise Budget Table */}
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Employee-wise Budget Summary ({Object.keys(advanceAllotments).length}) — Click any employee to view claims
                  </Label>
                  {Object.keys(advanceAllotments).length === 0 ? (
                    <div className="p-6 text-center border rounded-xl bg-slate-50 text-xs text-slate-500">
                      No employees have been allotted an advance budget yet. Select an employee above to get started.
                    </div>
                  ) : (
                    <div className="border rounded-xl overflow-hidden">
                      <Table>
                        <TableHeader className="bg-slate-50">
                          <TableRow>
                            <TableHead className="text-xs">Employee</TableHead>
                            <TableHead className="text-xs text-right">Allotted Budget</TableHead>
                            <TableHead className="text-xs text-right">Used / Deducted</TableHead>
                            <TableHead className="text-xs text-right">Remaining</TableHead>
                            <TableHead className="text-xs text-right">Threshold</TableHead>
                            <TableHead className="text-xs text-center">Claims</TableHead>
                            <TableHead className="text-xs text-center">Status</TableHead>
                            <TableHead className="text-xs text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {Object.values(advanceAllotments).map((allot) => {
                            const isLow = allot.threshold_amount > 0 && allot.remaining_balance <= allot.threshold_amount;
                            const usedAmt = Math.max(0, Math.round((Number(allot.allotted_amount || 0) - Number(allot.remaining_balance || 0)) * 100) / 100);
                            const empClaimsCount = expenses.filter((e) => e.employee_id === allot.employee_id).length;
                            return (
                              <TableRow
                                key={allot.employee_id}
                                onClick={() => setSelectedBudgetEmp(allot)}
                                className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                              >
                                <TableCell className="text-xs font-semibold text-indigo-700 underline-offset-2 hover:underline">
                                  {allot.employee_name}
                                </TableCell>
                                <TableCell className="text-xs text-right font-medium">
                                  ₹{Number(allot.allotted_amount || 0).toLocaleString("en-IN")}
                                </TableCell>
                                <TableCell className="text-xs text-right text-amber-700 font-medium">
                                  ₹{usedAmt.toLocaleString("en-IN")}
                                </TableCell>
                                <TableCell className={`text-xs text-right font-bold ${isLow ? "text-rose-600" : "text-emerald-700"}`}>
                                  ₹{Number(allot.remaining_balance || 0).toLocaleString("en-IN")}
                                </TableCell>
                                <TableCell className="text-xs text-right text-slate-600">
                                  ₹{Number(allot.threshold_amount || 0).toLocaleString("en-IN")}
                                </TableCell>
                                <TableCell className="text-center">
                                  <Badge variant="outline" className="text-[10px] font-bold">
                                    {empClaimsCount}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-center">
                                  {isLow ? (
                                    <Badge className="bg-rose-100 text-rose-700 border-rose-200 text-[10px]">
                                      Low Balance
                                    </Badge>
                                  ) : (
                                    <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-[10px]">
                                      Healthy
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                  <div className="flex items-center justify-end gap-1">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setSelectedBudgetEmp(allot)}
                                      className="h-7 px-2 text-xs text-slate-700 hover:bg-slate-100"
                                      title="View claims"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        setAdvEmployeeId(allot.employee_id);
                                        setAdvAmount(String(allot.allotted_amount));
                                        setAdvThreshold(String(allot.threshold_amount));
                                      }}
                                      className="h-7 px-2 text-xs text-indigo-600 hover:bg-indigo-50"
                                    >
                                      Edit
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleExportEmployeeBudgetCSV(allot)}
                                      className="h-7 px-2 text-xs text-emerald-700 hover:bg-emerald-50"
                                      title="Export CSV"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleRemoveEmployeeAdvance(allot.employee_id)}
                                      className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* MODAL 1: FULL-BILL RECEIPT VIEWER (Grouped by Trip & Field with Zoom, Prev/Next & Download) */}
      <ReceiptViewerDialog
        open={viewerState.open}
        onClose={() => setViewerState((prev) => ({ ...prev, open: false }))}
        receipts={viewerState.receipts}
        activeIndex={viewerState.index}
        onChangeIndex={(idx) => setViewerState((prev) => ({ ...prev, index: idx }))}
        claimNumber={viewerState.claimNumber}
        employeeName={viewerState.employeeName}
      />

      {/* MODAL 2: REJECT REASON */}
      <Dialog open={rejectModalOpen} onOpenChange={setRejectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-rose-700 flex items-center gap-2">
              <AlertCircle className="h-5 w-5" /> Reject Expense Claim
            </DialogTitle>
            <DialogDescription>
              Please explain why this claim for ₹{selectedExpense?.amount} is rejected. The employee will see this reason in their portal.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 space-y-2">
            <Label className="text-xs font-semibold">Rejection Reason *</Label>
            <Textarea
              rows={3}
              placeholder="e.g. Bill is blurry, claim exceeded allowed food cap, distance doesn't match client route..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="text-sm"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRejectModalOpen(false)}>Cancel</Button>
            <Button 
              variant="destructive" 
              onClick={handleReject} 
              disabled={actionLoading}
            >
              {actionLoading ? "Rejecting..." : "Confirm Rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: PARTIAL APPROVE */}
      <Dialog open={partialApproveOpen} onOpenChange={setPartialApproveOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Partial Approval</DialogTitle>
            <DialogDescription>
              Original claim amount: <b>₹{selectedExpense?.amount}</b>. Enter the approved amount below.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 space-y-2">
            <Label className="text-xs font-semibold">Approved Amount (₹) *</Label>
            <Input
              type="number"
              min="0"
              max={selectedExpense?.amount}
              value={customApprovedAmount}
              onChange={(e) => setCustomApprovedAmount(e.target.value)}
              className="text-base font-bold"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPartialApproveOpen(false)}>Cancel</Button>
            <Button 
              onClick={() => selectedExpense && handleApprove(selectedExpense, Number(customApprovedAmount))} 
              disabled={actionLoading || !customApprovedAmount}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              Confirm ₹{customApprovedAmount} Approval
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: PAYOUT SETTLEMENT */}
      <Dialog open={payoutModalOpen} onOpenChange={setPayoutModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-blue-600" /> Disburse & Settle Claim
            </DialogTitle>
            <DialogDescription>
              Marking this claim of <b>₹{selectedExpense?.approved_amount || selectedExpense?.amount}</b> as paid to {selectedExpense?.employees?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 space-y-4">
            <div>
              <Label className="text-xs font-semibold">Payment Mode</Label>
              <Select value={payoutMethod} onValueChange={setPayoutMethod}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank_transfer">Bank Transfer (NEFT/IMPS)</SelectItem>
                  <SelectItem value="upi">UPI / GPay / PhonePe</SelectItem>
                  <SelectItem value="cash">Petty Cash</SelectItem>
                  <SelectItem value="payroll_addition">Included with Salary / Payroll</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-semibold">Payment Reference / UTR Number (Optional)</Label>
              <Input
                placeholder="e.g. UTR12984029482 or UPI Txn ID"
                value={payoutRef}
                onChange={(e) => setPayoutRef(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPayoutModalOpen(false)}>Cancel</Button>
            <Button 
              onClick={handleMarkPaid} 
              disabled={actionLoading}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              {actionLoading ? "Processing..." : "Confirm Settlement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* MODAL 5: UNIFIED CLAIM DETAILS, BREAKDOWN & ACTIVITY HISTORY */}
      <Dialog open={!!selectedOutstationItem} onOpenChange={(open) => !open && setSelectedOutstationItem(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2 text-indigo-950">
              {selectedOutstationItem?.expense_type === "outstation" ? (
                <Plane className="h-5 w-5 text-indigo-600" />
              ) : selectedOutstationItem?.expense_type === "travel_km" ? (
                <Navigation className="h-5 w-5 text-amber-600" />
              ) : (
                <Receipt className="h-5 w-5 text-slate-700" />
              )}
              {selectedOutstationItem?.expense_type === "outstation"
                ? "Outstation Monthly Card & History"
                : selectedOutstationItem?.expense_type === "travel_km"
                ? "Local Monthly Card & History"
                : "Expense Claim Details & History"}
            </DialogTitle>
            <DialogDescription>
              Full claim particulars, itemized entries/trips, attached receipts, HR status, and activity history timeline.
            </DialogDescription>
          </DialogHeader>

          {selectedOutstationItem && (() => {
            const modalEntries = getNormalizedEntries(selectedOutstationItem);
            const allClaimReceipts = collectClaimReceipts(selectedOutstationItem, modalEntries);
            return (
            <div className="space-y-4 pt-2">
              {/* Employee Summary */}
              <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{selectedOutstationItem.employees?.name || "Employee"}</h4>
                    <p className="text-xs text-slate-500">
                      {selectedOutstationItem.employees?.designation || "Staff"} • Latest Date:{" "}
                      {selectedOutstationItem.expense_date ? format(parseISO(selectedOutstationItem.expense_date), "dd MMM yyyy") : "—"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge className="bg-white text-slate-800 border border-slate-200 hover:bg-white text-xs font-bold">
                      {modalEntries.length} {selectedOutstationItem.expense_type === "outstation" ? (modalEntries.length === 1 ? "Trip" : "Trips") : (modalEntries.length === 1 ? "Entry" : "Entries")}
                    </Badge>
                    {selectedOutstationItem.claim_number && (
                      <Badge className="bg-slate-900 text-white hover:bg-slate-900 font-mono text-xs px-2.5 py-0.5 tracking-wider gap-1">
                        <Hash className="h-3 w-3" /> {selectedOutstationItem.claim_number}
                      </Badge>
                    )}
                    {getStatusBadge(selectedOutstationItem.status)}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-indigo-100 text-xs">
                  <div>
                    <span className="text-slate-500 block">Total Claimed Amount:</span>
                    <span className="font-bold text-slate-900 text-sm">
                      ₹{Number(selectedOutstationItem.amount || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  {selectedOutstationItem.expense_type === "travel_km" && (
                    <div>
                      <span className="text-slate-500 block">Total Distance Logged:</span>
                      <span className="font-bold text-slate-800">
                        {selectedOutstationItem.distance_km || 0} KM
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500 block">Card Type:</span>
                    <span className="font-bold text-slate-800">
                      {selectedOutstationItem.expense_type === "outstation"
                        ? "Outstation Monthly Card"
                        : selectedOutstationItem.expense_type === "travel_km"
                        ? "Local Travel Monthly Card"
                        : selectedOutstationItem.category_name || "Expense"}
                    </span>
                  </div>
                  <div className="col-span-2 sm:col-span-3 flex items-center justify-between gap-2 pt-2 border-t border-indigo-100 flex-wrap">
                    <span className="text-slate-600 font-semibold">
                      Total Attached Bills: <b className="text-indigo-900">{allClaimReceipts.length}</b>{" "}
                      {allClaimReceipts.length === 0 ? "(No bills uploaded)" : "— each shown under its exact Trip / Field below"}
                    </span>
                    {allClaimReceipts.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openClaimReceipts(selectedOutstationItem)}
                        className="h-7 text-xs px-2.5 gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                      >
                        <Eye className="h-3.5 w-3.5" /> View All Bills ({allClaimReceipts.length})
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {selectedOutstationItem.expense_type !== "outstation" ? (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Daily Entries Inside Card ({modalEntries.length})
                  </div>
                  {modalEntries.map((entry: any, idx: number) => {
                    const vLabel =
                      entry.vehicle_type === "car"
                        ? "Car"
                        : entry.vehicle_type === "auto"
                        ? "Public Transport"
                        : "Bike (2-Wheeler)";
                    return (
                      <div key={entry.id || idx} className="p-3 border rounded-xl bg-white space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge className="bg-amber-50 text-amber-800 border-amber-200 font-bold text-[10px]">
                              #{idx + 1} • {entry.expense_date ? format(parseISO(entry.expense_date), "dd MMM yyyy") : "—"}
                            </Badge>
                            {selectedOutstationItem.expense_type === "travel_km" ? (
                              <span className="font-semibold text-slate-800">
                                {entry.vehicle_type === "auto"
                                  ? `${vLabel}${entry.transport_mode ? ` (${entry.transport_mode})` : ""}${entry.distance_km ? ` • ${entry.distance_km} KM` : " • Direct Fare"}`
                                  : `${vLabel} • ${entry.distance_km || 0} KM @ ₹${entry.rate_per_km || 0}/KM`}
                              </span>
                            ) : (
                              <span className="font-semibold text-slate-800">
                                {entry.title || entry.category_name || selectedOutstationItem.category_name}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-sm">
                              ₹{Number(entry.amount || 0).toLocaleString("en-IN")}
                            </span>
                            {(() => {
                              const eRecs = allClaimReceipts.filter((r) => r.tripIndex === idx);
                              if (eRecs.length === 0) {
                                return (
                                  <Badge variant="outline" className="text-[10px] text-slate-400 border-slate-200">
                                    No Bill
                                  </Badge>
                                );
                              }
                              return (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openClaimReceipts(selectedOutstationItem, eRecs[0].url, eRecs[0].fieldKey, idx)}
                                  className="h-7 text-xs gap-1 text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                                >
                                  <Eye className="h-3.5 w-3.5" /> {eRecs.length} {eRecs.length === 1 ? "Bill" : "Bills"}
                                </Button>
                              );
                            })()}
                          </div>
                        </div>
                        {(entry.travel_from || entry.travel_to) && (
                          <div className="text-slate-700 font-medium flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                            <span>{entry.travel_from || "Start"} → {entry.travel_to || "End"}</span>
                          </div>
                        )}
                        {entry.description && (
                          <div className="bg-slate-50 p-2 rounded-lg border text-slate-700">
                            <span className="font-semibold">Purpose / Description: </span>
                            {entry.description}
                          </div>
                        )}
                        <InlineReceiptStrip
                          receipts={allClaimReceipts.filter((r) => r.tripIndex === idx)}
                          onOpenReceipt={(item) => openClaimReceipts(selectedOutstationItem, item.url, item.fieldKey, item.tripIndex)}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Outstation Trips Inside Card ({modalEntries.length})
                  </div>
                  {modalEntries.map((trip: any, tripIdx: number) => {
                    const details = trip.outstation_details || {};
                    const items = details.items || {};
                    return (
                      <div key={trip.id || tripIdx} className="p-3.5 border border-indigo-200 rounded-xl bg-indigo-50/20 space-y-2.5">
                        <div className="flex items-start justify-between gap-2 pb-2 border-b border-indigo-100 flex-wrap">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge className="bg-indigo-600 text-white text-[10px] font-bold">
                                Trip #{tripIdx + 1}
                              </Badge>
                              <span className="font-bold text-slate-900 text-sm">
                                {details.trip_from || trip.travel_from || "Origin"} → {details.trip_to || trip.travel_to || "Destination"}
                              </span>
                              <Badge className="bg-indigo-100 text-indigo-700 text-[10px] px-1.5 py-0">
                                {details.trip_days || 1} Days
                              </Badge>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1">
                              {trip.trip_start_date ? format(parseISO(trip.trip_start_date), "dd MMM yyyy") : (trip.expense_date ? format(parseISO(trip.expense_date), "dd MMM yyyy") : "")}
                              {trip.trip_end_date ? ` - ${format(parseISO(trip.trip_end_date), "dd MMM yyyy")}` : ""}
                              {(details.purpose || trip.description) ? ` • ${details.purpose || trip.description}` : ""}
                            </p>
                          </div>
                          <span className="font-bold text-indigo-950 text-base">
                            ₹{Number(trip.amount || 0).toLocaleString("en-IN")}
                          </span>
                        </div>

                        {(() => {
                          const tripReceipts = collectOutstationTripReceipts(trip, tripIdx);
                          const byField = (fk: ClaimReceiptItem["fieldKey"], exactLabel?: string) =>
                            tripReceipts.filter(
                              (r) => r.fieldKey === fk && (!exactLabel || r.fieldLabel === exactLabel)
                            );
                          const travelRecs = byField("travel");
                          const hotelRecs = byField("hotel");
                          const foodRecs = byField("food");
                          const otherRecs = byField("other");
                          const extraLegacyRecs = tripReceipts.filter((r) => r.fieldKey === "legacy");
                          return (
                        <div className="space-y-2.5">
                          {/* 1. Travel Fare */}
                          <div className="p-3 border border-blue-200/80 rounded-xl bg-white space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-blue-50 text-blue-700 rounded-lg">
                                  <Plane className="h-4 w-4" />
                                </div>
                                <div>
                                  <span className="font-bold text-slate-800">1. Travel Fare / Tickets</span>
                                  <p className="text-[11px] text-slate-500">
                                    Mode: {items?.travel?.mode || "Travel"}
                                    {items?.travel?.booking_ref ? ` • Ref: ${items.travel.booking_ref}` : ""}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5">
                                <Badge className={travelRecs.length > 0 ? "bg-blue-100 text-blue-800 border-blue-200 text-[10px]" : "bg-slate-100 text-slate-500 border-slate-200 text-[10px]"}>
                                  {travelRecs.length > 0 ? `${travelRecs.length} ${travelRecs.length === 1 ? "Bill Attached" : "Bills Attached"}` : "No Bill"}
                                </Badge>
                                <span className="font-bold text-slate-900 text-sm">
                                  ₹{(items?.travel?.amount || 0).toLocaleString("en-IN")}
                                </span>
                              </div>
                            </div>
                            <InlineReceiptStrip
                              receipts={travelRecs}
                              onOpenReceipt={(item) => openClaimReceipts(selectedOutstationItem, item.url, item.fieldKey, item.tripIndex)}
                            />
                          </div>

                          {/* 2. Hotel Lodging */}
                          <div className="p-3 border border-purple-200/80 rounded-xl bg-white space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-purple-50 text-purple-700 rounded-lg">
                                  <Hotel className="h-4 w-4" />
                                </div>
                                <div>
                                  <span className="font-bold text-slate-800">2. Hotel / Lodging</span>
                                  <p className="text-[11px] text-slate-500">
                                    {items?.hotel?.hotel_name || "Hotel Stay"}
                                    {items?.hotel?.nights ? ` • ${items.hotel.nights} Nights` : ""}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5">
                                <Badge className={hotelRecs.length > 0 ? "bg-purple-100 text-purple-800 border-purple-200 text-[10px]" : "bg-slate-100 text-slate-500 border-slate-200 text-[10px]"}>
                                  {hotelRecs.length > 0 ? `${hotelRecs.length} ${hotelRecs.length === 1 ? "Bill Attached" : "Bills Attached"}` : "No Bill"}
                                </Badge>
                                <span className="font-bold text-slate-900 text-sm">
                                  ₹{(items?.hotel?.amount || 0).toLocaleString("en-IN")}
                                </span>
                              </div>
                            </div>
                            <InlineReceiptStrip
                              receipts={hotelRecs}
                              onOpenReceipt={(item) => openClaimReceipts(selectedOutstationItem, item.url, item.fieldKey, item.tripIndex)}
                            />
                          </div>

                          {/* 3. Food & Meals */}
                          <div className="p-3 border border-emerald-200/80 rounded-xl bg-white space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
                                  <Utensils className="h-4 w-4" />
                                </div>
                                <div>
                                  <span className="font-bold text-slate-800">3. Food / Meals</span>
                                  <p className="text-[11px] text-slate-500">
                                    {items?.food?.description || "Tour food & meals"}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5">
                                <Badge className={foodRecs.length > 0 ? "bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]" : "bg-slate-100 text-slate-500 border-slate-200 text-[10px]"}>
                                  {foodRecs.length > 0 ? `${foodRecs.length} ${foodRecs.length === 1 ? "Bill Attached" : "Bills Attached"}` : "No Bill"}
                                </Badge>
                                <span className="font-bold text-slate-900 text-sm">
                                  ₹{(items?.food?.amount || 0).toLocaleString("en-IN")}
                                </span>
                              </div>
                            </div>
                            <InlineReceiptStrip
                              receipts={foodRecs}
                              onOpenReceipt={(item) => openClaimReceipts(selectedOutstationItem, item.url, item.fieldKey, item.tripIndex)}
                            />
                          </div>

                          {/* 4. Other Expenses */}
                          <div className="p-3 border border-cyan-200/80 rounded-xl bg-white space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-cyan-50 text-cyan-700 rounded-lg">
                                  <Shirt className="h-4 w-4" />
                                </div>
                                <div>
                                  <span className="font-bold text-slate-800">4. Other (Laundry & Miscellaneous)</span>
                                  <p className="text-[11px] text-slate-500">
                                    {items?.other?.description || "Incidentals, laundry, transit"}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5">
                                <Badge className={otherRecs.length > 0 ? "bg-cyan-100 text-cyan-800 border-cyan-200 text-[10px]" : "bg-slate-100 text-slate-500 border-slate-200 text-[10px]"}>
                                  {otherRecs.length > 0 ? `${otherRecs.length} ${otherRecs.length === 1 ? "Bill Attached" : "Bills Attached"}` : "No Bill"}
                                </Badge>
                                <span className="font-bold text-slate-900 text-sm">
                                  ₹{(items?.other?.amount || 0).toLocaleString("en-IN")}
                                </span>
                              </div>
                            </div>
                            <InlineReceiptStrip
                              receipts={otherRecs}
                              onOpenReceipt={(item) => openClaimReceipts(selectedOutstationItem, item.url, item.fieldKey, item.tripIndex)}
                            />
                          </div>

                          {/* Custom Created Expense Items */}
                          {Array.isArray(items?.custom_items) &&
                            items.custom_items.map((cItem: any, idx: number) => {
                              const cLabel = `Custom: ${(cItem.name || `Custom Option #${idx + 1}`).trim()}`;
                              const cRecs = byField("custom", cLabel);
                              return (
                                <div key={cItem.id || idx} className="p-3 border border-orange-200 rounded-xl bg-orange-50/40 space-y-2">
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2.5">
                                      <div className="p-2 bg-orange-100 text-orange-700 rounded-lg">
                                        <Tag className="h-4 w-4" />
                                      </div>
                                      <div>
                                        <span className="font-bold text-slate-800">{cItem.name}</span>
                                        {cItem.description && (
                                          <p className="text-[11px] text-slate-500">{cItem.description}</p>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2.5">
                                      <Badge className={cRecs.length > 0 ? "bg-orange-100 text-orange-800 border-orange-200 text-[10px]" : "bg-slate-100 text-slate-500 border-slate-200 text-[10px]"}>
                                        {cRecs.length > 0 ? `${cRecs.length} ${cRecs.length === 1 ? "Bill Attached" : "Bills Attached"}` : "No Bill"}
                                      </Badge>
                                      <span className="font-bold text-slate-900 text-sm">
                                        ₹{Number(cItem.amount || 0).toLocaleString("en-IN")}
                                      </span>
                                    </div>
                                  </div>
                                  <InlineReceiptStrip
                                    receipts={cRecs}
                                    onOpenReceipt={(item) => openClaimReceipts(selectedOutstationItem, item.url, item.fieldKey, item.tripIndex)}
                                  />
                                </div>
                              );
                            })}

                          {extraLegacyRecs.length > 0 && (
                            <div className="p-3 border border-slate-200 rounded-xl bg-slate-50 space-y-2">
                              <span className="font-bold text-slate-800 text-xs">Additional Attached Bills</span>
                              <InlineReceiptStrip
                                receipts={extraLegacyRecs}
                                onOpenReceipt={(item) => openClaimReceipts(selectedOutstationItem, item.url, item.fieldKey, item.tripIndex)}
                              />
                            </div>
                          )}

                          {/* 5. Daily Allowance (DA) */}
                          <div className="p-2.5 border rounded-xl bg-white flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="p-2 bg-amber-50 text-amber-700 rounded-lg">
                                <Coins className="h-4 w-4" />
                              </div>
                              <div>
                                <span className="font-bold text-slate-800">5. DA (Daily Allowance)</span>
                                <p className="text-[11px] text-slate-500">
                                  {items?.da?.days || details?.trip_days || 1} Days
                                  {items?.da?.daily_rate ? ` @ ₹${items.da.daily_rate}/day` : ""}
                                </p>
                              </div>
                            </div>
                            <span className="font-bold text-slate-900 text-sm">
                              ₹{(items?.da?.amount || 0).toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Quick All-Bills Summary Index (shows exact Trip + Field for every uploaded file) */}
              {allClaimReceipts.length > 0 && (
                <div className="p-3.5 rounded-xl border border-indigo-200/80 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      All Uploaded Bills Summary ({allClaimReceipts.length})
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openClaimReceipts(selectedOutstationItem)}
                      className="h-7 text-[11px] px-2.5 gap-1 border-indigo-200 text-indigo-700 bg-white"
                    >
                      <Eye className="h-3 w-3" /> Open Full-Screen Gallery
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {allClaimReceipts.map((r, idx) => {
                      const t = getReceiptFieldTheme(r.fieldKey);
                      return (
                        <button
                          key={r.id || idx}
                          type="button"
                          onClick={() => openClaimReceipts(selectedOutstationItem, r.url, r.fieldKey, r.tripIndex)}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-semibold hover:opacity-90 ${t.badge}`}
                        >
                          <Eye className="h-3 w-3 shrink-0" />
                          <span>
                            {selectedOutstationItem.expense_type === "outstation" ? `Trip #${r.tripIndex + 1} • ` : ""}
                            {r.shortLabel}
                            {r.totalInField > 1 ? ` (${r.fileIndex}/${r.totalInField})` : ""}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedOutstationItem.rejection_reason && (
                <div className="text-xs bg-rose-50 p-3 rounded-lg border border-rose-200 text-rose-700">
                  <span className="font-semibold">Rejection Reason: </span>{selectedOutstationItem.rejection_reason}
                </div>
              )}

              {selectedOutstationItem.status === "paid" && (
                <div className="text-xs bg-blue-50 p-3 rounded-lg border border-blue-200 text-blue-800">
                  <span className="font-semibold">Payout Details: </span>
                  {selectedOutstationItem.payment_method || "Settled"}
                  {selectedOutstationItem.payment_ref_no ? ` • Ref: ${selectedOutstationItem.payment_ref_no}` : ""}
                </div>
              )}

              {/* Activity History Timeline */}
              {(() => {
                const timeline = getExpenseTimeline(selectedOutstationItem);
                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                      <History className="h-3.5 w-3.5 text-indigo-600" />
                      Claim Activity History ({timeline.length})
                    </div>
                    {timeline.length === 0 ? (
                      <div className="text-xs text-slate-400">No history events recorded yet.</div>
                    ) : (
                      <div className="space-y-2.5 border-l-2 border-slate-200 pl-3 ml-1">
                        {timeline.map((ev, idx) => (
                          <div key={idx} className="relative text-xs">
                            <span className="absolute -left-[17px] top-1 h-2.5 w-2.5 rounded-full bg-indigo-500 ring-2 ring-white" />
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="font-semibold text-slate-800">{ev.action}</span>
                              <span className="text-[11px] text-slate-400">
                                {ev.at ? format(parseISO(ev.at), "dd MMM yyyy, hh:mm a") : ""}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              By {ev.actor}{ev.details ? ` — ${ev.details}` : ""}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Total & Action Footer */}
              <div className="p-4 bg-slate-900 text-white rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-slate-400 block">Total Claimed Amount</span>
                  <span className="text-xl font-bold">₹{Number(selectedOutstationItem.amount).toLocaleString("en-IN")}</span>
                </div>
                {selectedOutstationItem.status === "approved" || selectedOutstationItem.status === "paid" ? (
                  <div className="text-right">
                    <span className="text-xs text-slate-400 block">Approved Amount</span>
                    <span className="text-xl font-bold text-emerald-400">
                      ₹{Number(selectedOutstationItem.approved_amount !== undefined ? selectedOutstationItem.approved_amount : selectedOutstationItem.amount).toLocaleString("en-IN")}
                    </span>
                  </div>
                ) : selectedOutstationItem.status === "submitted" ? (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        const itm = selectedOutstationItem;
                        setSelectedOutstationItem(null);
                        handleApprove(itm);
                      }}
                      disabled={actionLoading}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs"
                    >
                      <Check className="h-3.5 w-3.5 mr-1" /> Approve Full (₹{Number(selectedOutstationItem.amount).toLocaleString("en-IN")})
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const itm = selectedOutstationItem;
                        setSelectedOutstationItem(null);
                        setSelectedExpense(itm);
                        setCustomApprovedAmount(String(itm.amount));
                        setPartialApproveOpen(true);
                      }}
                      className="bg-white/10 hover:bg-white/20 text-white text-xs border-white/20"
                    >
                      Partial ₹
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        const itm = selectedOutstationItem;
                        setSelectedOutstationItem(null);
                        setSelectedExpense(itm);
                        setRejectModalOpen(true);
                      }}
                      className="text-xs"
                    >
                      Reject
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* MODAL 5: EMPLOYEE BUDGET & CLAIMS DRILL-DOWN */}
      <Dialog open={!!selectedBudgetEmp} onOpenChange={(open) => !open && setSelectedBudgetEmp(null)}>
        <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <Wallet className="h-5 w-5 text-indigo-600" />
                  {selectedBudgetEmp?.employee_name} — Advance Budget &amp; Claims
                </DialogTitle>
                <DialogDescription>
                  Complete breakdown of allotted budget, threshold, remaining balance, and all submitted expense claims.
                </DialogDescription>
              </div>
              {selectedBudgetEmp && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleExportEmployeeBudgetCSV(selectedBudgetEmp)}
                  className="gap-1.5 text-xs shrink-0 border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-semibold"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
              )}
            </div>
          </DialogHeader>

          {selectedBudgetEmp && (() => {
            const usedAmt = Math.max(0, Math.round((Number(selectedBudgetEmp.allotted_amount || 0) - Number(selectedBudgetEmp.remaining_balance || 0)) * 100) / 100);
            const isLow = selectedBudgetEmp.threshold_amount > 0 && selectedBudgetEmp.remaining_balance <= selectedBudgetEmp.threshold_amount;
            const empClaims = expenses.filter((e) => e.employee_id === selectedBudgetEmp.employee_id);
            return (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border bg-slate-50">
                    <span className="text-[11px] text-slate-500 block">Allotted Budget</span>
                    <span className="text-base font-bold text-slate-900">
                      ₹{Number(selectedBudgetEmp.allotted_amount || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border bg-amber-50/60 border-amber-200">
                    <span className="text-[11px] text-amber-700 block">Used / Deducted</span>
                    <span className="text-base font-bold text-amber-800">
                      ₹{usedAmt.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className={`p-3 rounded-xl border ${isLow ? "bg-rose-50 border-rose-200" : "bg-emerald-50 border-emerald-200"}`}>
                    <span className={`text-[11px] block ${isLow ? "text-rose-700" : "text-emerald-700"}`}>Remaining Balance</span>
                    <span className={`text-base font-bold ${isLow ? "text-rose-700" : "text-emerald-800"}`}>
                      ₹{Number(selectedBudgetEmp.remaining_balance || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border bg-slate-50">
                    <span className="text-[11px] text-slate-500 block">Alert Threshold</span>
                    <span className="text-base font-bold text-slate-800">
                      ₹{Number(selectedBudgetEmp.threshold_amount || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Submitted Expense Claims ({empClaims.length})
                  </Label>
                  {empClaims.length === 0 ? (
                    <div className="p-6 text-center border rounded-xl bg-slate-50 text-xs text-slate-500">
                      No expense claims have been submitted by {selectedBudgetEmp.employee_name} yet.
                    </div>
                  ) : (
                    <div className="border rounded-xl overflow-hidden">
                      <Table>
                        <TableHeader className="bg-slate-50">
                          <TableRow>
                            <TableHead className="text-xs">Date / Claim #</TableHead>
                            <TableHead className="text-xs">Category</TableHead>
                            <TableHead className="text-xs">Description</TableHead>
                            <TableHead className="text-xs text-right">Claimed</TableHead>
                            <TableHead className="text-xs text-right">Approved</TableHead>
                            <TableHead className="text-xs text-center">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {empClaims.map((c) => (
                            <TableRow
                              key={c.id}
                              onClick={() => {
                                setSelectedBudgetEmp(null);
                                setSelectedOutstationItem(c);
                              }}
                              className="hover:bg-slate-50 cursor-pointer"
                            >
                              <TableCell className="text-xs whitespace-nowrap">
                                <div className="font-medium">{format(parseISO(c.expense_date), "dd MMM yyyy")}</div>
                                {c.claim_number && (
                                  <span className="text-[10px] font-mono text-slate-500">#{c.claim_number}</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs font-medium">{c.category_name}</TableCell>
                              <TableCell className="text-xs text-slate-600 max-w-[200px] truncate">{c.description || "—"}</TableCell>
                              <TableCell className="text-xs text-right font-semibold">
                                ₹{Number(c.amount || 0).toLocaleString("en-IN")}
                              </TableCell>
                              <TableCell className="text-xs text-right font-bold text-emerald-700">
                                {c.approved_amount !== undefined && c.approved_amount !== null
                                  ? `₹${Number(c.approved_amount).toLocaleString("en-IN")}`
                                  : "—"}
                              </TableCell>
                              <TableCell className="text-center">{getStatusBadge(c.status)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
