import React, { useRef, useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription as DDesc } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";
import {
  format,
  parseISO,
  startOfMonth,
  endOfMonth,
  subMonths,
  addMonths,
  addDays,
  subDays,
  differenceInCalendarDays,
  eachDayOfInterval,
} from "date-fns";
import {
  Calculator,
  Calendar,
  Sparkles,
  FileText,
  Settings2,
  CheckCircle2,
  AlertCircle,
  Plus,
  ArrowRight,
  TrendingUp,
  ShieldCheck,
  Building2,
  Pencil,
  Eye,
  Sliders,
  IndianRupee,
  Download,
  Clock,
  HardHat,
  Printer,
  CalendarDays,
  Check,
  Edit3,
  PenLine,
  Trash2,
  FileSpreadsheet,
  Wallet,
} from "lucide-react";
import { PayrollSignatureDialog } from "./PayrollSignatureDialog";
import {
  SalaryStructure,
  AdvancePaymentEntry,
  EmployeeCalculatedSalary,
  calculateEmployeeSalaryForPeriod,
  generateStandardIndianSalaryStructure,
  parseEmployeeSalaryStructure,
  getTotalAdvanceAmount,
  getMonthlyAdvanceDeduction,
  getUpcomingMonthKeys,
  formatMonthKeyLabel,
  WagerCalculatedSalary,
  WagerDayRecord,
  calculateWagerSalaryForPeriod,
  PayrollRulesConfig,
  DEFAULT_PAYROLL_RULES_CONFIG,
} from "@/lib/salary-calculator";
import { PayrollSettingsTab } from "./PayrollSettingsTab";
import { SalaryStructureDialog } from "./SalaryStructureDialog";
import { PayslipModal } from "./PayslipModal";
import { WagerSlipModal } from "./WagerSlipModal";
import { postPayrollJournal, postWagerPaymentJournal, PayrollJournalData } from "@/lib/accounting";
import { safeFormatTime, toHHmm, safeFormatDate } from "@/lib/utils";

export function SalariesTab() {
  const navigate = useNavigate();
  const org = useAppStore((s) => s.organization);
  const setOrganization = useAppStore((s) => s.setOrganization);

  // Digital Signatures State
  const [employerSigModalOpen, setEmployerSigModalOpen] = useState(false);
  const [selectedEmpForSig, setSelectedEmpForSig] = useState<any | null>(null);
  const [empSigModalOpen, setEmpSigModalOpen] = useState(false);

  const employerSigUrl = (org as any)?.address?.payroll_employer_signature || (org as any)?.address?.signature_image_url || "";
  const employerSignatoryName = (org as any)?.address?.payroll_employer_signatory_name || "Authorized Signatory";
  const { toast } = useToast();
  const currency = (org as any)?.currency || "INR";
  const dailyWagesEnabled = !!(org as any)?.daily_wages_enabled;

  // Date Range Selection (Flexible Start & End Date)
  const [startDate, setStartDate] = useState<string>(() => {
    const now = new Date();
    return format(startOfMonth(now), "yyyy-MM-dd");
  });
  const [endDate, setEndDate] = useState<string>(() => {
    const now = new Date();
    return format(endOfMonth(now), "yyyy-MM-dd");
  });

  // Data states
  const [employees, setEmployees] = useState<any[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [payrollRuns, setPayrollRuns] = useState<any[]>([]);
  const [employeeShifts, setEmployeeShifts] = useState<Record<string, string>>({});
  const [shifts, setShifts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRun, setSavingRun] = useState(false);
  const [savingRules, setSavingRules] = useState(false);

  const payrollRulesConfig: PayrollRulesConfig = useMemo(() => {
    const raw =
      (org as any)?.address?.payroll_rules_config ||
      (org as any)?.invoice_preferences?.payroll_rules_config;
    if (raw && typeof raw === "object") {
      return {
        default_rule: { ...DEFAULT_PAYROLL_RULES_CONFIG.default_rule, ...(raw.default_rule || {}) },
        custom_rules: Array.isArray(raw.custom_rules) ? raw.custom_rules : [],
        employee_rule_map: raw.employee_rule_map && typeof raw.employee_rule_map === "object" ? raw.employee_rule_map : {},
      };
    }
    return DEFAULT_PAYROLL_RULES_CONFIG;
  }, [org]);

  const handleSavePayrollRules = async (nextConfig: PayrollRulesConfig) => {
    if (!org?.id) return;
    setSavingRules(true);
    try {
      const existingAddr =
        (org as any)?.address && typeof (org as any).address === "object"
          ? (org as any).address
          : {};
      const updatedAddress = {
        ...existingAddr,
        payroll_rules_config: nextConfig,
      };
      const { error } = await (supabase as any)
        .from("organizations")
        .update({ address: updatedAddress })
        .eq("id", org.id);
      if (error) throw error;
      setOrganization({ ...(org as any), address: updatedAddress });
      toast({ title: "Payroll Rules Saved", description: "Deduction & Sandwich Leave rules saved to database." });
    } catch (err: any) {
      toast({ title: "Failed to save payroll rules", description: err.message, variant: "destructive" });
    } finally {
      setSavingRules(false);
    }
  };

  // Sub-tab view: 'calc' | 'wagers' | 'master' | 'history'
  const [subTab, setSubTab] = useState<string>("calc");

  // Search filter
  const [searchQuery, setSearchQuery] = useState("");

  // Overrides map for monthly calculation: empId -> { bonus, overtime, overtime_hours, overtime_rate, tds, other_deductions, notes }
  const [overrides, setOverrides] = useState<Record<string, any>>({});

  // Wager Overrides map: empId -> { rate, overtime_rate, bonus, deductions, notes }
  const [wagerOverrides, setWagerOverrides] = useState<Record<string, any>>({});

  // Modals for Monthly
  const [selectedEmpForStructure, setSelectedEmpForStructure] = useState<any | null>(null);
  const [structureModalOpen, setStructureModalOpen] = useState(false);

  const handleSaveEmployerSignature = async (url: string, signatoryName?: string) => {
    if (!org?.id) return;
    try {
      const updatedAddress = {
        ...((org as any).address || {}),
        payroll_employer_signature: url,
        payroll_employer_signatory_name: signatoryName || "Authorized Signatory",
      };
      const { error } = await (supabase as any)
        .from("organizations")
        .update({ address: updatedAddress })
        .eq("id", org.id);

      if (error) throw error;

      setOrganization({ ...(org as any), address: updatedAddress });
      toast({
        title: "Employer Signature Saved",
        description: "Company signature & seal will now automatically appear on all staff payslips.",
      });
    } catch (err: any) {
      toast({ title: "Failed to save employer signature", description: err.message, variant: "destructive" });
    }
  };

  const handleRemoveEmployerSignature = async () => {
    if (!org?.id) return;
    try {
      const updatedAddress = {
        ...((org as any).address || {}),
        payroll_employer_signature: "",
      };
      const { error } = await (supabase as any)
        .from("organizations")
        .update({ address: updatedAddress })
        .eq("id", org.id);

      if (error) throw error;

      setOrganization({ ...(org as any), address: updatedAddress });
      toast({
        title: "Employer Signature Removed",
      });
    } catch (err: any) {
      toast({ title: "Failed to remove signature", description: err.message, variant: "destructive" });
    }
  };

  const handleOpenEmployeeSignature = (emp: any) => {
    setSelectedEmpForSig(emp);
    setEmpSigModalOpen(true);
  };

  const handleSaveEmployeeSignature = async (url: string) => {
    if (!selectedEmpForSig?.id) return;
    try {
      const struct = parseEmployeeSalaryStructure(selectedEmpForSig);
      const updatedStruct = {
        ...struct,
        signature_url: url,
        signature_date: new Date().toISOString(),
      };

      const { error } = await (supabase as any)
        .from("employees")
        .update({
          salary_structure: updatedStruct,
        })
        .eq("id", selectedEmpForSig.id);

      if (error) throw error;

      setEmployees((prev) =>
        prev.map((e) => (e.id === selectedEmpForSig.id ? { ...e, salary_structure: updatedStruct } : e))
      );

      toast({
        title: "Employee Signature Saved",
        description: `Digital signature saved for ${selectedEmpForSig.name}. It will automatically apply to every month's payslip.`,
      });
    } catch (err: any) {
      toast({ title: "Failed to save employee signature", description: err.message, variant: "destructive" });
    }
  };

  const [selectedSlipForView, setSelectedSlipForView] = useState<EmployeeCalculatedSalary | null>(null);
  const [slipModalOpen, setSlipModalOpen] = useState(false);

  // Overtime Details Breakdown Modal
  const [selectedOtBreakdown, setSelectedOtBreakdown] = useState<EmployeeCalculatedSalary | null>(null);
  const [otBreakdownModalOpen, setOtBreakdownModalOpen] = useState(false);

  // Adjustments modal for monthly
  const [overrideModalEmp, setOverrideModalEmp] = useState<any | null>(null);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideForm, setOverrideForm] = useState<any>({
    bonus: 0,
    overtime_rate: 0,
    overtime_hours: 0,
    overtime: 0,
    tds: 0,
    other_deductions: 0,
    notes: "",
  });
  const [saveOtPermanently, setSaveOtPermanently] = useState(true);

  // Wager Time Punch Editor Modal
  const [selectedWagerForPunches, setSelectedWagerForPunches] = useState<any | null>(null);
  const [wagerPunchModalOpen, setWagerPunchModalOpen] = useState(false);
  const [editingDayDate, setEditingDayDate] = useState<string | null>(null);
  const [editingDayIn, setEditingDayIn] = useState("09:00");
  const [editingDayOut, setEditingDayOut] = useState("18:00");
  const [editingDayStatus, setEditingDayStatus] = useState("present");
  const [savingDayPunch, setSavingDayPunch] = useState(false);

  // Wager Adjustments Modal
  const [wagerAdjustEmp, setWagerAdjustEmp] = useState<WagerCalculatedSalary | null>(null);
  const [wagerAdjustModalOpen, setWagerAdjustModalOpen] = useState(false);
  const [wagerAdjustForm, setWagerAdjustForm] = useState({
    rate: 0,
    overtime_rate: 0,
    bonus: 0,
    deductions: 0,
    notes: "",
  });
  const [wagerAdvEntries, setWagerAdvEntries] = useState<AdvancePaymentEntry[]>([]);
  const [wagerNewAdvAmount, setWagerNewAdvAmount] = useState("");
  const [wagerNewAdvDate, setWagerNewAdvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [wagerNewAdvNote, setWagerNewAdvNote] = useState("");

  // Dedicated Advance Payment Modal (Multi-Entry + Monthly Divide / Full)
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [advanceModalEmp, setAdvanceModalEmp] = useState<any | null>(null);
  const [advanceEntries, setAdvanceEntries] = useState<AdvancePaymentEntry[]>([]);
  const [advanceMode, setAdvanceMode] = useState<"full_this_month" | "monthly_divide" | "custom_schedule">("full_this_month");
  const [advanceDivideMonths, setAdvanceDivideMonths] = useState<number>(2);
  const [advanceDivideMonthsInput, setAdvanceDivideMonthsInput] = useState<string>("2");
  const [advanceCustomMonths, setAdvanceCustomMonths] = useState<string[]>([]);
  const [advanceCustomSchedule, setAdvanceCustomSchedule] = useState<Record<string, string>>({});
  const [newAdvAmount, setNewAdvAmount] = useState("");
  const [newAdvDate, setNewAdvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newAdvNote, setNewAdvNote] = useState("");
  const [savingAdvance, setSavingAdvance] = useState(false);

  // Wager Slip View Modal
  const [selectedWagerSlip, setSelectedWagerSlip] = useState<WagerCalculatedSalary | null>(null);
  const [wagerSlipModalOpen, setWagerSlipModalOpen] = useState(false);

  // Monthly Staff Salary Excel Export Modal
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportPeriodMode, setExportPeriodMode] = useState<"month" | "custom">("month");
  const [exportMonth, setExportMonth] = useState<string>(() => format(new Date(), "yyyy-MM"));
  const [exportStartDate, setExportStartDate] = useState<string>(() => format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [exportEndDate, setExportEndDate] = useState<string>(() => format(endOfMonth(new Date()), "yyyy-MM-dd"));
  const [exportingExcel, setExportingExcel] = useState(false);

  // Saved Payroll Runs Filters & Payslips State
  const [payrollRunPayslips, setPayrollRunPayslips] = useState<any[]>([]);
  const [runEmpFilter, setRunEmpFilter] = useState<string>("all");
  const [runMonthFilter, setRunMonthFilter] = useState<string>("");
  const [runAmountMin, setRunAmountMin] = useState<string>("");
  const [runAmountMax, setRunAmountMax] = useState<string>("");

  // Load all foundational data
  const loadData = async () => {
    if (!org?.id) return;
    setLoading(true);
    try {
      const [
        empRes,
        attRes,
        attOverviewRes,
        leavesRes,
        holRes,
        runsRes,
        psRes,
        empShiftsRes,
        shiftsRes,
        orgFreshRes,
      ] = await Promise.all([
        (supabase as any).from("employees").select("*").eq("org_id", org.id).order("name"),
        (supabase as any).from("attendances").select("*").eq("org_id", org.id).gte("date", startDate).lte("date", endDate),
        (supabase as any).from("attendance").select("*").eq("org_id", org.id).gte("attendance_date", startDate).lte("attendance_date", endDate),
        (supabase as any).from("leaves").select("*").eq("org_id", org.id),
        (supabase as any).from("holidays").select("*").eq("org_id", org.id),
        (supabase as any).from("payroll_runs").select("*").eq("org_id", org.id).order("created_at", { ascending: false }),
        (supabase as any).from("payslips").select("id, run_id, employee_id, gross_salary, pf_employee, esic_employee, tds, other_deductions, net_pay, payment_status, working_days, present_days, paid_leave_days, lop_days").eq("org_id", org.id),
        (supabase as any).from("employee_shifts").select("*").eq("org_id", org.id),
        (supabase as any).from("shifts").select("*").eq("org_id", org.id),
        (supabase as any).from("organizations").select("address").eq("id", org.id).maybeSingle(),
      ]);

      if (orgFreshRes?.data?.address) {
        const freshRules = orgFreshRes.data.address?.payroll_rules_config;
        const curRules = (org as any)?.address?.payroll_rules_config;
        if (JSON.stringify(freshRules || null) !== JSON.stringify(curRules || null)) {
          setOrganization({ ...(org as any), address: orgFreshRes.data.address });
        }
      }

      const combinedAttendance = [...(attRes.data || []), ...(attOverviewRes.data || [])];

      const empShiftMap: Record<string, string> = {};
      (empShiftsRes.data || []).forEach((es: any) => {
        if (es.employee_id && es.shift_id) {
          empShiftMap[es.employee_id] = es.shift_id;
        }
      });

      const attEmpIds = new Set(combinedAttendance.map((a: any) => a.employee_id).filter(Boolean));
      const orgCreatedDate = (org as any)?.created_at ? String((org as any).created_at).slice(0, 10) : "";
      const todayStr = format(new Date(), "yyyy-MM-dd");
      setEmployees((empRes.data || []).filter((e: any) => {
        if (attEmpIds.has(e.id)) return true;
        const empStart = (e.joining_date || e.created_at || orgCreatedDate || "").slice(0, 10);
        if (empStart && empStart > endDate) return false;
        if (e.is_active === false) {
          const empEnd = (e.salary_structure?.left_date || e.updated_at || todayStr).slice(0, 10);
          if (empEnd && empEnd < startDate) return false;
        }
        return true;
      }));
      setAttendanceLogs(combinedAttendance);
      setLeaves(leavesRes.data || []);
      setHolidays(holRes.data || []);
      setPayrollRuns(runsRes.data || []);
      setPayrollRunPayslips(psRes?.data || []);
      setEmployeeShifts(empShiftMap);
      setShifts(shiftsRes.data || []);
    } catch (err: any) {
      toast({ title: "Failed to load payroll data", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [org?.id, startDate, endDate]);

  // Quick Preset Handlers
  const handleSetPreset = (type: "this_month" | "last_month" | "this_week" | "last_week" | "21_to_20" | "26_to_25" | "16_to_15") => {
    const now = new Date();
    if (type === "this_month") {
      setStartDate(format(startOfMonth(now), "yyyy-MM-dd"));
      setEndDate(format(endOfMonth(now), "yyyy-MM-dd"));
    } else if (type === "last_month") {
      const last = subMonths(now, 1);
      setStartDate(format(startOfMonth(last), "yyyy-MM-dd"));
      setEndDate(format(endOfMonth(last), "yyyy-MM-dd"));
    } else if (type === "this_week") {
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1); // Monday
      const monday = new Date(now.setDate(diff));
      const sunday = addDays(monday, 6);
      setStartDate(format(monday, "yyyy-MM-dd"));
      setEndDate(format(sunday, "yyyy-MM-dd"));
    } else if (type === "last_week") {
      const day = now.getDay();
      const diff = now.getDate() - day - 6; // Last Monday
      const monday = new Date(now.setDate(diff));
      const sunday = addDays(monday, 6);
      setStartDate(format(monday, "yyyy-MM-dd"));
      setEndDate(format(sunday, "yyyy-MM-dd"));
    } else if (type === "21_to_20") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 21);
      const end = new Date(now.getFullYear(), now.getMonth(), 20);
      setStartDate(format(start, "yyyy-MM-dd"));
      setEndDate(format(end, "yyyy-MM-dd"));
    } else if (type === "26_to_25") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 26);
      const end = new Date(now.getFullYear(), now.getMonth(), 25);
      setStartDate(format(start, "yyyy-MM-dd"));
      setEndDate(format(end, "yyyy-MM-dd"));
    } else if (type === "16_to_15") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 16);
      const end = new Date(now.getFullYear(), now.getMonth(), 15);
      setStartDate(format(start, "yyyy-MM-dd"));
      setEndDate(format(end, "yyyy-MM-dd"));
    }
  };

  // Perform Calculations for Monthly Staff
  const monthlyEmployees = useMemo(() => {
    return employees.filter((e) => !e.wage_type || e.wage_type === "monthly");
  }, [employees]);

  const calculatedSalaries: EmployeeCalculatedSalary[] = useMemo(() => {
    if (!monthlyEmployees.length || !startDate || !endDate) return [];
    return calculateEmployeeSalaryForPeriod({
      employees: monthlyEmployees,
      startDate,
      endDate,
      attendanceLogs,
      leaves,
      holidays,
      weeklyOffs: (org as any)?.weekly_offs || [0],
      employeeShifts,
      shifts,
      payrollRules: payrollRulesConfig,
      org,
      overrides,
    });
  }, [monthlyEmployees, startDate, endDate, attendanceLogs, leaves, holidays, employeeShifts, shifts, overrides, org, payrollRulesConfig]);

  // Perform Calculations for Daily & Hourly Wagers
  const wagerEmployees = useMemo(() => {
    return employees.filter((e) => e.wage_type === "daily" || e.wage_type === "hourly");
  }, [employees]);

  const calculatedWagers: WagerCalculatedSalary[] = useMemo(() => {
    if (!wagerEmployees.length || !startDate || !endDate) return [];
    return calculateWagerSalaryForPeriod({
      employees: wagerEmployees,
      startDate,
      endDate,
      attendanceLogs,
      holidays,
      weeklyOffs: (org as any)?.weekly_offs || [0],
      shifts,
      employeeShifts,
      org,
      overrides: wagerOverrides,
    });
  }, [wagerEmployees, startDate, endDate, attendanceLogs, holidays, shifts, employeeShifts, wagerOverrides, org]);

  // Filtered Payroll Runs (Employee Wise, Month Wise, Amount Range)
  const filteredPayrollRuns = useMemo(() => {
    const minAmt = runAmountMin.trim() !== "" ? Number(runAmountMin) : null;
    const maxAmt = runAmountMax.trim() !== "" ? Number(runAmountMax) : null;

    return payrollRuns.filter((run) => {
      // Month wise filter (matches YYYY-MM)
      if (runMonthFilter) {
        const runMo = (run.month || (run.period_month ? String(run.period_month).slice(0, 7) : "") || (run.start_date ? String(run.start_date).slice(0, 7) : "")).slice(0, 7);
        if (runMo !== runMonthFilter) return false;
      }

      // Employee wise filter
      let targetAmount = Number(run.total_net || 0);
      if (runEmpFilter !== "all") {
        const matchingSlip = payrollRunPayslips.find(
          (ps) => ps.run_id === run.id && ps.employee_id === runEmpFilter
        );
        if (!matchingSlip) return false;
        targetAmount = Number(matchingSlip.net_pay || 0);
      }

      // Amount range filter
      if (minAmt !== null && !Number.isNaN(minAmt) && targetAmount < minAmt) return false;
      if (maxAmt !== null && !Number.isNaN(maxAmt) && targetAmount > maxAmt) return false;

      return true;
    });
  }, [payrollRuns, payrollRunPayslips, runEmpFilter, runMonthFilter, runAmountMin, runAmountMax]);

  const handleExportPayrollRunsExcel = () => {
    if (filteredPayrollRuns.length === 0) {
      toast({ title: "No Payroll Runs to Export", description: "No saved runs match your active filters.", variant: "destructive" });
      return;
    }
    try {
      const empNameMap = new Map<string, any>();
      employees.forEach((e) => empNameMap.set(e.id, e));

      const runsSheetData = filteredPayrollRuns.map((run, idx) => {
        const slip = runEmpFilter !== "all"
          ? payrollRunPayslips.find((ps) => ps.run_id === run.id && ps.employee_id === runEmpFilter)
          : null;
        return {
          "S.No.": idx + 1,
          "Cycle Title": run.title,
          "Month": run.month || String(run.period_month || "").slice(0, 7),
          "Start Date": run.start_date,
          "End Date": run.end_date,
          ...(runEmpFilter !== "all"
            ? {
                "Employee": empNameMap.get(runEmpFilter)?.name || runEmpFilter,
                "Employee Gross (₹)": Number(slip?.gross_salary || 0),
                "Employee Net Pay (₹)": Number(slip?.net_pay || 0),
              }
            : {
                "Employees Count": run.total_employees,
                "Total Gross (₹)": Number(run.total_gross || 0),
                "Total Deductions (₹)": Number(run.total_deductions || 0),
                "Total Net Paid (₹)": Number(run.total_net || 0),
              }),
          "Status": (run.status || "completed").toUpperCase(),
          "Created At": safeFormatDate(run.created_at, "dd MMM yyyy, hh:mm a"),
        };
      });

      const filteredRunIds = new Set(filteredPayrollRuns.map((r) => r.id));
      const runById = new Map(filteredPayrollRuns.map((r) => [r.id, r]));
      const slipsSheetData = payrollRunPayslips
        .filter((ps) => filteredRunIds.has(ps.run_id) && (runEmpFilter === "all" || ps.employee_id === runEmpFilter))
        .map((ps, idx) => {
          const emp = empNameMap.get(ps.employee_id);
          const run = runById.get(ps.run_id);
          return {
            "S.No.": idx + 1,
            "Payroll Cycle": run?.title || "-",
            "Month": run?.month || "-",
            "Employee Code": emp?.employee_code || "-",
            "Employee Name": emp?.name || "-",
            "Working Days": ps.working_days,
            "Present Days": ps.present_days,
            "Paid Leave Days": ps.paid_leave_days,
            "LOP Days": ps.lop_days,
            "Gross Salary (₹)": Number(ps.gross_salary || 0),
            "PF (₹)": Number(ps.pf_employee || 0),
            "ESIC (₹)": Number(ps.esic_employee || 0),
            "TDS (₹)": Number(ps.tds || 0),
            "Other / Advance Deductions (₹)": Number(ps.other_deductions || 0),
            "Net Pay (₹)": Number(ps.net_pay || 0),
            "Payment Status": (ps.payment_status || "unpaid").toUpperCase(),
          };
        });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(runsSheetData), "Payroll Runs");
      if (slipsSheetData.length > 0) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(slipsSheetData), "Employee Payslips");
      }
      const suffix = runMonthFilter || "All_Months";
      XLSX.writeFile(wb, `AassayBiz_Payroll_Runs_${suffix}.xlsx`);
      toast({ title: "Payroll Runs Exported", description: `Exported ${filteredPayrollRuns.length} run(s) to Excel.` });
    } catch (err: any) {
      toast({ title: "Export Failed", description: err.message, variant: "destructive" });
    }
  };

  // Filtered Monthly
  const filteredSalaries = useMemo(() => {
    if (!searchQuery.trim()) return calculatedSalaries;
    const q = searchQuery.toLowerCase();
    return calculatedSalaries.filter(
      (s) =>
        s.employee_name.toLowerCase().includes(q) ||
        (s.employee_code && s.employee_code.toLowerCase().includes(q)) ||
        (s.designation && s.designation.toLowerCase().includes(q))
    );
  }, [calculatedSalaries, searchQuery]);

  // Filtered Wagers
  const filteredWagers = useMemo(() => {
    if (!searchQuery.trim()) return calculatedWagers;
    const q = searchQuery.toLowerCase();
    return calculatedWagers.filter(
      (w) =>
        w.employee_name.toLowerCase().includes(q) ||
        (w.employee_code && w.employee_code.toLowerCase().includes(q)) ||
        (w.designation && w.designation.toLowerCase().includes(q))
    );
  }, [calculatedWagers, searchQuery]);

  // Monthly Totals
  const totals = useMemo(() => {
    return calculatedSalaries.reduce(
      (acc, s) => {
        acc.gross += s.total_earned_gross;
        acc.deductions += s.total_deductions;
        acc.net += s.net_pay;
        acc.payableDays += s.payable_days;
        acc.lopDays += s.lop_days;
        acc.overtimeHours += s.overtime_hours;
        acc.overtimePay += s.overtime_pay;
        return acc;
      },
      { gross: 0, deductions: 0, net: 0, payableDays: 0, lopDays: 0, overtimeHours: 0, overtimePay: 0 }
    );
  }, [calculatedSalaries]);

  // Wager Totals
  const wagerTotals = useMemo(() => {
    return calculatedWagers.reduce(
      (acc, w) => {
        acc.base += w.base_wage_amount;
        acc.overtime += w.overtime_amount;
        acc.bonus += w.bonus_amount;
        acc.deductions += w.advances_deductions;
        acc.net += w.net_payable;
        acc.daysWorked += w.days_worked;
        acc.hoursWorked += w.total_hours_worked;
        acc.otHours += w.total_overtime_hours;
        return acc;
      },
      { base: 0, overtime: 0, bonus: 0, deductions: 0, net: 0, daysWorked: 0, hoursWorked: 0, otHours: 0 }
    );
  }, [calculatedWagers]);

  const totalPeriodDays = useMemo(() => {
    if (!startDate || !endDate) return 0;
    try {
      return differenceInCalendarDays(parseISO(endDate), parseISO(startDate)) + 1;
    } catch {
      return 0;
    }
  }, [startDate, endDate]);

  const formatLeaveTypeLabel = (raw?: string | null) => {
    const val = String(raw || "Leave").trim();
    const map: Record<string, string> = {
      casual: "Casual Leave",
      cl: "Casual Leave",
      sick: "Sick Leave",
      sl: "Sick Leave",
      el_pl: "Earned / Privilege Leave",
      el: "Earned Leave",
      pl: "Privilege Leave",
      paid_leave: "Paid Leave",
      approved_leave: "Approved Leave",
      comp_off: "Comp Off",
      maternity: "Maternity Leave",
      paternity: "Paternity Leave",
      lwp: "Leave Without Pay (LWP)",
      unpaid: "Unpaid Leave",
      half_day: "Half Day",
      wfh: "Work From Home",
    };
    const key = val.toLowerCase();
    if (map[key]) return map[key];
    return val
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const openExportModal = () => {
    try {
      const parsedStart = parseISO(startDate);
      const isFullMonth =
        startDate === format(startOfMonth(parsedStart), "yyyy-MM-dd") &&
        endDate === format(endOfMonth(parsedStart), "yyyy-MM-dd");
      setExportMonth(startDate.slice(0, 7));
      setExportStartDate(startDate);
      setExportEndDate(endDate);
      setExportPeriodMode(isFullMonth ? "month" : "custom");
    } catch {
      setExportMonth(format(new Date(), "yyyy-MM"));
      setExportStartDate(startDate);
      setExportEndDate(endDate);
      setExportPeriodMode("month");
    }
    setExportModalOpen(true);
  };

  const handleExportSalaryExcel = async () => {
    if (!org?.id) return;
    let expStart = exportStartDate;
    let expEnd = exportEndDate;
    let periodLabel = "";

    if (exportPeriodMode === "month") {
      if (!exportMonth) {
        toast({ title: "Select a month to export", variant: "destructive" });
        return;
      }
      const monthDate = parseISO(`${exportMonth}-01`);
      expStart = format(startOfMonth(monthDate), "yyyy-MM-dd");
      expEnd = format(endOfMonth(monthDate), "yyyy-MM-dd");
      periodLabel = format(monthDate, "MMMM yyyy");
    } else {
      if (!expStart || !expEnd || expStart > expEnd) {
        toast({ title: "Invalid date range", description: "Start date must be before or equal to end date.", variant: "destructive" });
        return;
      }
      periodLabel = `${format(parseISO(expStart), "dd MMM yyyy")} to ${format(parseISO(expEnd), "dd MMM yyyy")}`;
    }

    setExportingExcel(true);
    try {
      const isSameAsCurrentView = expStart === startDate && expEnd === endDate;
      let expLogs = attendanceLogs;
      let rowsToExport: EmployeeCalculatedSalary[] = [];

      if (isSameAsCurrentView) {
        rowsToExport = searchQuery.trim() ? filteredSalaries : calculatedSalaries;
      } else {
        const [attRes, attOverviewRes] = await Promise.all([
          (supabase as any).from("attendances").select("*").eq("org_id", org.id).gte("date", expStart).lte("date", expEnd),
          (supabase as any).from("attendance").select("*").eq("org_id", org.id).gte("attendance_date", expStart).lte("attendance_date", expEnd),
        ]);
        expLogs = [...(attRes.data || []), ...(attOverviewRes.data || [])];
        rowsToExport = calculateEmployeeSalaryForPeriod({
          employees: monthlyEmployees,
          startDate: expStart,
          endDate: expEnd,
          attendanceLogs: expLogs,
          leaves,
          holidays,
          weeklyOffs: (org as any)?.weekly_offs || [0],
          employeeShifts,
          shifts,
          payrollRules: payrollRulesConfig,
          overrides: {},
        });
      }

      if (!rowsToExport.length) {
        toast({ title: "No monthly staff records found", description: "There are no monthly salaried employees to export for this period.", variant: "destructive" });
        return;
      }

      const expStartObj = parseISO(expStart);
      const expEndObj = parseISO(expEnd);
      const PAID_LEAVE_ATT_STATUSES = ["paid_leave", "approved_leave", "casual", "sick", "el_pl", "comp_off", "maternity", "paternity"];

      // Build approved leave breakdown per employee + detailed leave rows
      const leaveDetailRows: any[] = [];
      const empIdSet = new Set(rowsToExport.map((r) => r.employee_id));
      const empById: Record<string, EmployeeCalculatedSalary> = {};
      rowsToExport.forEach((r) => {
        empById[r.employee_id] = r;
      });

      const empApprovedLeaveDates: Record<string, Set<string>> = {};
      const empLeaveTypeCounts: Record<string, Record<string, number>> = {};

      (leaves || []).forEach((l: any) => {
        if (!empIdSet.has(l.employee_id) || !l.start_date || !l.end_date) return;
        try {
          const ls = parseISO(l.start_date);
          const le = parseISO(l.end_date);
          if (le < expStartObj || ls > expEndObj) return;

          const overlapStart = ls > expStartObj ? ls : expStartObj;
          const overlapEnd = le < expEndObj ? le : expEndObj;
          const overlapDays = eachDayOfInterval({ start: overlapStart, end: overlapEnd });
          const typeLabel = formatLeaveTypeLabel(l.leave_type);
          const empRow = empById[l.employee_id];

          leaveDetailRows.push({
            "Employee Code": empRow?.employee_code || "EMP",
            "Employee Name": empRow?.employee_name || "",
            "Leave Type": typeLabel,
            "Start Date": l.start_date,
            "End Date": l.end_date,
            "Days in Period": overlapDays.length,
            "Status": String(l.status || "pending").toUpperCase(),
            "Reason": l.reason || "-",
          });

          if (l.status === "approved") {
            if (!empApprovedLeaveDates[l.employee_id]) empApprovedLeaveDates[l.employee_id] = new Set();
            if (!empLeaveTypeCounts[l.employee_id]) empLeaveTypeCounts[l.employee_id] = {};
            overlapDays.forEach((d) => {
              empApprovedLeaveDates[l.employee_id].add(format(d, "yyyy-MM-dd"));
            });
            empLeaveTypeCounts[l.employee_id][typeLabel] =
              (empLeaveTypeCounts[l.employee_id][typeLabel] || 0) + overlapDays.length;
          }
        } catch {
          // ignore malformed leave dates
        }
      });

      // Also include leave statuses marked directly in attendance logs (if not already in approved leaves)
      (expLogs || []).forEach((log: any) => {
        const empId = log.employee_id;
        const ds = log.date || log.attendance_date;
        if (!empId || !ds || !empIdSet.has(empId)) return;
        if (ds < expStart || ds > expEnd) return;
        const st = String(log.status || "").toLowerCase();
        if (PAID_LEAVE_ATT_STATUSES.includes(st) && !empApprovedLeaveDates[empId]?.has(ds)) {
          const label = formatLeaveTypeLabel(st);
          if (!empLeaveTypeCounts[empId]) empLeaveTypeCounts[empId] = {};
          empLeaveTypeCounts[empId][label] = (empLeaveTypeCounts[empId][label] || 0) + 1;
        }
      });

      const sheetRows = rowsToExport.map((s) => {
        const absentDays = s.details?.attendance_breakdown?.absent_days ?? Math.max(0, s.lop_days - s.half_days * 0.5);
        const typeCounts = empLeaveTypeCounts[s.employee_id] || {};
        const leaveDetailsText = Object.keys(typeCounts).length
          ? Object.entries(typeCounts)
              .map(([k, v]) => `${k}: ${v}d`)
              .join(", ")
          : s.paid_leave_days > 0
            ? `Paid Leave: ${s.paid_leave_days}d`
            : "None";

        const otherAllowances = +(
          (s.earned_da || 0) +
          (s.earned_conveyance || 0) +
          (s.earned_medical || 0) +
          (s.earned_special_allowance || 0) +
          (s.earned_food_allowance || 0) +
          (s.earned_other_allowances || 0) +
          (s.bonus_incentive || 0)
        ).toFixed(2);

        return {
          "Employee Code": s.employee_code || "EMP",
          "Employee Name": s.employee_name,
          "Designation": s.designation || "-",
          "Period": `${format(expStartObj, "dd MMM yyyy")} - ${format(expEndObj, "dd MMM yyyy")}`,
          "Total Days": s.total_days,
          "Present Days": s.present_days,
          "Half Days": s.half_days,
          "Leave Days": s.paid_leave_days,
          "Leave Details": leaveDetailsText,
          "Holidays / Offs": s.holidays_and_offs,
          "Absent Days": absentDays,
          "Payable Days": s.payable_days,
          "LOP Days": s.lop_days,
          "Base Monthly CTC": s.base_monthly_gross,
          "Per Day Rate": s.per_day_salary,
          "Overtime Hours": s.overtime_hours,
          "Overtime Pay": s.overtime_pay,
          "Earned Basic": s.earned_basic,
          "Earned HRA": s.earned_hra,
          "Other Allowances & Bonus": otherAllowances,
          "Earned Gross": s.total_earned_gross,
          "PF (Employee)": s.pf_employee,
          "ESIC (Employee)": s.esic_employee,
          "PT": s.pt_deduction,
          "TDS": s.tds_deduction,
          "Other Deductions": +((s.other_deductions || 0) + (s.loan_deduction || 0)).toFixed(2),
          "Total Deductions": s.total_deductions,
          "Net Payable": s.net_pay,
          "Payment Status": s.payment_status === "paid" ? "Paid" : "Unpaid",
        };
      });

      // Append Summary Total Row
      const sumField = (key: string) =>
        +sheetRows.reduce((acc, r: any) => acc + (Number(r[key]) || 0), 0).toFixed(2);

      sheetRows.push({
        "Employee Code": "TOTAL",
        "Employee Name": `${sheetRows.length} Employees`,
        "Designation": "",
        "Period": periodLabel,
        "Total Days": "",
        "Present Days": sumField("Present Days"),
        "Half Days": sumField("Half Days"),
        "Leave Days": sumField("Leave Days"),
        "Leave Details": "",
        "Holidays / Offs": sumField("Holidays / Offs"),
        "Absent Days": sumField("Absent Days"),
        "Payable Days": sumField("Payable Days"),
        "LOP Days": sumField("LOP Days"),
        "Base Monthly CTC": sumField("Base Monthly CTC"),
        "Per Day Rate": "",
        "Overtime Hours": sumField("Overtime Hours"),
        "Overtime Pay": sumField("Overtime Pay"),
        "Earned Basic": sumField("Earned Basic"),
        "Earned HRA": sumField("Earned HRA"),
        "Other Allowances & Bonus": sumField("Other Allowances & Bonus"),
        "Earned Gross": sumField("Earned Gross"),
        "PF (Employee)": sumField("PF (Employee)"),
        "ESIC (Employee)": sumField("ESIC (Employee)"),
        "PT": sumField("PT"),
        "TDS": sumField("TDS"),
        "Other Deductions": sumField("Other Deductions"),
        "Total Deductions": sumField("Total Deductions"),
        "Net Payable": sumField("Net Payable"),
        "Payment Status": "",
      } as any);

      const wb = XLSX.utils.book_new();
      const wsSalary = XLSX.utils.json_to_sheet(sheetRows);
      const salaryHeaders = Object.keys(sheetRows[0]);
      wsSalary["!cols"] = salaryHeaders.map((h) => {
        const maxLen = Math.max(
          h.length,
          ...sheetRows.map((r: any) => String(r[h] ?? "").length)
        );
        return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
      });
      XLSX.utils.book_append_sheet(wb, wsSalary, "Salary & Attendance");

      const finalLeaveRows = leaveDetailRows.length
        ? leaveDetailRows
        : [{
            "Employee Code": "-",
            "Employee Name": "No leave records found for this period",
            "Leave Type": "-",
            "Start Date": expStart,
            "End Date": expEnd,
            "Days in Period": 0,
            "Status": "-",
            "Reason": "-",
          }];
      const wsLeaves = XLSX.utils.json_to_sheet(finalLeaveRows);
      const leaveHeaders = Object.keys(finalLeaveRows[0]);
      wsLeaves["!cols"] = leaveHeaders.map((h) => {
        const maxLen = Math.max(
          h.length,
          ...finalLeaveRows.map((r: any) => String(r[h] ?? "").length)
        );
        return { wch: Math.min(Math.max(maxLen + 3, 14), 45) };
      });
      XLSX.utils.book_append_sheet(wb, wsLeaves, "Leave Details");

      const fileSuffix =
        exportPeriodMode === "month"
          ? format(parseISO(`${exportMonth}-01`), "MMM_yyyy")
          : `${expStart}_to_${expEnd}`;
      XLSX.writeFile(wb, `Staff_Salary_Attendance_${fileSuffix}.xlsx`);

      toast({
        title: "Excel Exported",
        description: `Downloaded salary & attendance sheet for ${periodLabel} (${rowsToExport.length} staff).`,
      });
      setExportModalOpen(false);
    } catch (err: any) {
      toast({
        title: "Export failed",
        description: err?.message || "Could not generate Excel file.",
        variant: "destructive",
      });
    } finally {
      setExportingExcel(false);
    }
  };

  // Open Monthly Override Dialog
  const openOverrideDialog = (empId: string) => {
    const emp = monthlyEmployees.find((e) => e.id === empId);
    const calc = calculatedSalaries.find((c) => c.employee_id === empId);
    if (!emp || !calc) return;

    const current = overrides[empId] || {};
    const defaultRate = (emp.salary_structure?.overtime_rate_per_hour) || (emp.overtime_rate_per_hour) || calc.overtime_hourly_rate || 0;
    const rate = current.overtime_rate !== undefined ? current.overtime_rate : defaultRate;
    const hours = current.overtime_hours !== undefined ? current.overtime_hours : (calc.overtime_hours ?? calc.auto_overtime_hours ?? 0);
    const otAmount = current.overtime !== undefined ? current.overtime : +(Number(hours) * Number(rate)).toFixed(2);

    setOverrideForm({
      bonus: current.bonus !== undefined ? current.bonus : (calc.bonus_incentive || 0),
      overtime_rate: rate,
      overtime_hours: hours,
      overtime: otAmount,
      tds: current.tds !== undefined ? current.tds : (calc.tds_deduction || 0),
      other_deductions: current.other_deductions !== undefined ? current.other_deductions : (calc.other_deductions || 0),
      notes: current.notes || "",
    });
    setSaveOtPermanently(true);
    setOverrideModalEmp(emp);
    setOverrideModalOpen(true);
  };

  const handleOverrideRateOrHoursChange = (field: "overtime_rate" | "overtime_hours", val: string | number) => {
    const numVal = val === "" ? "" : Number(val);
    const nextForm = { ...overrideForm, [field]: numVal };
    const h = field === "overtime_hours" ? (val === "" ? 0 : Number(val)) : (Number(overrideForm.overtime_hours) || 0);
    const r = field === "overtime_rate" ? (val === "" ? 0 : Number(val)) : (Number(overrideForm.overtime_rate) || 0);
    const computedOt = +(h * r).toFixed(2);
    nextForm.overtime = computedOt;
    setOverrideForm(nextForm);
  };

  const saveOverride = async () => {
    if (!overrideModalEmp) return;
    const rateNum = Number(overrideForm.overtime_rate) || 0;
    const hoursNum = Number(overrideForm.overtime_hours) || 0;
    const otAmountNum = Number(overrideForm.overtime) || +(rateNum * hoursNum).toFixed(2);

    setOverrides(prev => ({
      ...prev,
      [overrideModalEmp.id]: {
        bonus: Number(overrideForm.bonus) || 0,
        overtime_rate: rateNum,
        overtime_hours: hoursNum,
        overtime: otAmountNum,
        tds: Number(overrideForm.tds) || 0,
        other_deductions: Number(overrideForm.other_deductions) || 0,
        notes: overrideForm.notes || "",
      },
    }));

    if (saveOtPermanently && rateNum >= 0) {
      try {
        const curStruct = (overrideModalEmp.salary_structure && typeof overrideModalEmp.salary_structure === "object")
          ? overrideModalEmp.salary_structure
          : {};
        const updatedStruct = {
          ...curStruct,
          overtime_rate_per_hour: rateNum,
        };

        await (supabase as any)
          .from("employees")
          .update({
            salary_structure: updatedStruct,
            overtime_rate_per_hour: rateNum,
          })
          .eq("id", overrideModalEmp.id);

        setEmployees((prev) =>
          prev.map((e) =>
            e.id === overrideModalEmp.id
              ? { ...e, salary_structure: updatedStruct, overtime_rate_per_hour: rateNum }
              : e
          )
        );
      } catch (err: any) {
        console.warn("Could not save overtime rate to employee profile:", err);
      }
    }

    setOverrideModalOpen(false);
    toast({ 
      title: "Adjustments Applied", 
      description: `Overtime calculation updated for ${overrideModalEmp.name} (${hoursNum}h @ ₹${rateNum}/hr = ₹${otAmountNum}).` 
    });
  };

  // Open Wager Adjust Dialog
  const openWagerAdjustDialog = (w: WagerCalculatedSalary) => {
    const cur = wagerOverrides[w.employee_id] || {};
    const empRow = employees.find((e) => e.id === w.employee_id);
    const struct = empRow?.salary_structure && typeof empRow.salary_structure === "object" ? empRow.salary_structure : {};
    const existingEntries: AdvancePaymentEntry[] = Array.isArray(struct.advance_entries) ? struct.advance_entries : [];
    setWagerAdvEntries(existingEntries);
    setWagerNewAdvAmount("");
    setWagerNewAdvNote("");
    setWagerAdjustForm({
      rate: cur.rate !== undefined ? cur.rate : w.rate,
      overtime_rate: cur.overtime_rate !== undefined ? cur.overtime_rate : w.overtime_rate,
      bonus: cur.bonus !== undefined ? cur.bonus : w.bonus_amount,
      deductions: cur.deductions !== undefined ? cur.deductions : w.advances_deductions,
      notes: cur.notes || w.notes || "",
    });
    setWagerAdjustEmp(w);
    setWagerAdjustModalOpen(true);
  };

  const saveWagerAdjust = async () => {
    if (!wagerAdjustEmp) return;
    const rateNum = Number(wagerAdjustForm.rate) || 0;
    const otRateNum = Number(wagerAdjustForm.overtime_rate) || 0;

    const empRow = employees.find((e) => e.id === wagerAdjustEmp.employee_id);
    const existingStruct = empRow?.salary_structure && typeof empRow.salary_structure === "object" ? empRow.salary_structure : {};
    const updatedStruct = {
      ...existingStruct,
      ...(wagerAdjustEmp.wage_type === "daily" ? { daily_rate: rateNum } : { hourly_rate: rateNum }),
      overtime_rate_per_hour: otRateNum,
      advance_entries: wagerAdvEntries,
    };

    const dedAmount =
      wagerAdvEntries.length > 0
        ? getMonthlyAdvanceDeduction(updatedStruct, endDate.slice(0, 7))
        : Number(wagerAdjustForm.deductions) || 0;

    setWagerOverrides({
      ...wagerOverrides,
      [wagerAdjustEmp.employee_id]: {
        rate: rateNum,
        overtime_rate: otRateNum,
        bonus: Number(wagerAdjustForm.bonus) || 0,
        deductions: dedAmount,
        notes: wagerAdjustForm.notes || "",
      },
    });

    // Persist rate, overtime_rate_per_hour & advance_entries to Supabase so Salary Structure & Attendance stay 2-way synced
    try {
      const updatePayload: any = {
        salary_structure: updatedStruct,
        ...(wagerAdjustEmp.wage_type === "daily"
          ? { daily_rate: rateNum, monthly_salary: +(rateNum * 26).toFixed(2) }
          : { hourly_rate: rateNum, monthly_salary: +(rateNum * 208).toFixed(2) }),
      };
      await (supabase as any).from("employees").update(updatePayload).eq("id", wagerAdjustEmp.employee_id);
      setEmployees((prev) =>
        prev.map((e) => (e.id === wagerAdjustEmp.employee_id ? { ...e, ...updatePayload } : e))
      );
    } catch (err) {
      console.warn("Could not persist wager adjust to DB:", err);
    }

    setWagerAdjustModalOpen(false);
    toast({ title: "Wager Rate & Adjustments Updated", description: `Synced & recalculated payout for ${wagerAdjustEmp.employee_name}` });
  };

  // Dedicated Advance Payment Modal (opens directly from Attendance / Wager table)
  const openAdvanceModal = (empId: string) => {
    const empRow = employees.find((e) => e.id === empId);
    if (!empRow) return;
    const struct = empRow.salary_structure && typeof empRow.salary_structure === "object" ? empRow.salary_structure : {};
    setAdvanceModalEmp(empRow);
    setAdvanceEntries(Array.isArray(struct.advance_entries) ? struct.advance_entries : []);
    const mode =
      struct.advance_deduction_mode === "custom_schedule"
        ? "custom_schedule"
        : struct.advance_deduction_mode === "monthly_divide"
        ? "monthly_divide"
        : "full_this_month";
    setAdvanceMode(mode);
    const divMonths = Math.max(1, Number(struct.advance_divide_months) || 2);
    setAdvanceDivideMonths(divMonths);
    setAdvanceDivideMonthsInput(String(divMonths));

    const baseMonthKey = endDate ? endDate.slice(0, 7) : format(new Date(), "yyyy-MM");
    const defaultMonths = getUpcomingMonthKeys(baseMonthKey, 3);
    const savedSched =
      struct.advance_custom_schedule && typeof struct.advance_custom_schedule === "object"
        ? struct.advance_custom_schedule
        : {};
    const mergedMonths = Array.from(new Set([...defaultMonths, ...Object.keys(savedSched).filter((k) => /^\d{4}-\d{2}$/.test(k))])).sort();
    setAdvanceCustomMonths(mergedMonths);
    const schedStr: Record<string, string> = {};
    mergedMonths.forEach((m) => {
      const val = Number(savedSched[m]);
      schedStr[m] = val > 0 ? String(val) : "";
    });
    setAdvanceCustomSchedule(schedStr);

    setNewAdvAmount("");
    setNewAdvDate(new Date().toISOString().slice(0, 10));
    setNewAdvNote("");
    setAdvanceModalOpen(true);
  };

  const handleAddAdvanceEntryModal = () => {
    const amt = Number(newAdvAmount);
    if (!amt || amt <= 0) {
      toast({ title: "Enter valid advance amount", variant: "destructive" });
      return;
    }
    setAdvanceEntries((prev) => [
      ...prev,
      {
        id: `adv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        amount: amt,
        date: newAdvDate || new Date().toISOString().slice(0, 10),
        note: newAdvNote.trim() || undefined,
      },
    ]);
    setNewAdvAmount("");
    setNewAdvNote("");
  };

  const saveAdvanceModal = async () => {
    if (!advanceModalEmp?.id) return;
    setSavingAdvance(true);
    try {
      const existingStruct =
        advanceModalEmp.salary_structure && typeof advanceModalEmp.salary_structure === "object"
          ? advanceModalEmp.salary_structure
          : {};
      const parsedDivideMonths = Math.max(1, Math.min(60, parseInt(advanceDivideMonthsInput, 10) || advanceDivideMonths || 1));
      const cleanCustomSchedule: Record<string, number> = {};
      advanceCustomMonths.forEach((mKey) => {
        const amt = Number(advanceCustomSchedule[mKey]);
        if (amt > 0) cleanCustomSchedule[mKey] = +amt.toFixed(2);
      });
      const updatedStruct = {
        ...existingStruct,
        advance_entries: advanceEntries,
        advance_deduction_mode: advanceMode,
        advance_divide_months: advanceMode === "monthly_divide" ? parsedDivideMonths : 1,
        advance_custom_schedule: cleanCustomSchedule,
      };
      const { error } = await (supabase as any)
        .from("employees")
        .update({ salary_structure: updatedStruct })
        .eq("id", advanceModalEmp.id);
      if (error) throw error;

      setEmployees((prev) =>
        prev.map((e) => (e.id === advanceModalEmp.id ? { ...e, salary_structure: updatedStruct } : e))
      );

      // Clear any temporary override deduction so the newly saved advance_entries & rule apply cleanly
      if (wagerOverrides[advanceModalEmp.id]) {
        setWagerOverrides((prev) => {
          const copy = { ...prev };
          if (copy[advanceModalEmp.id]) {
            const { deductions: _d, ...rest } = copy[advanceModalEmp.id];
            copy[advanceModalEmp.id] = rest;
          }
          return copy;
        });
      }

      toast({
        title: "Advance Payment Saved",
        description: `Updated advance entries & deduction rule for ${advanceModalEmp.name}.`,
      });
      setAdvanceModalOpen(false);
    } catch (err: any) {
      toast({ title: "Failed to save advance", description: err.message, variant: "destructive" });
    } finally {
      setSavingAdvance(false);
    }
  };

  // Save Single Day Punch from Modal
  const handleSaveDayPunch = async () => {
    if (!org?.id || !selectedWagerForPunches || !editingDayDate) return;
    setSavingDayPunch(true);
    try {
      const clockInIso = editingDayIn ? `${editingDayDate}T${editingDayIn}:00` : null;
      const clockOutIso = editingDayOut ? `${editingDayDate}T${editingDayOut}:00` : null;

      // Find existing log
      const existing = attendanceLogs.find(
        (a) => a.employee_id === selectedWagerForPunches.employee_id && (a.date === editingDayDate || a.attendance_date === editingDayDate)
      );

      if (existing?.id) {
        await (supabase as any).from("attendances").update({
          clock_in_time: clockInIso,
          clock_out_time: clockOutIso,
          status: editingDayStatus,
        }).eq("id", existing.id);
      } else {
        await (supabase as any).from("attendances").insert({
          org_id: org.id,
          employee_id: selectedWagerForPunches.employee_id,
          date: editingDayDate,
          clock_in_time: clockInIso,
          clock_out_time: clockOutIso,
          status: editingDayStatus,
        });
      }

      toast({ title: "Punch Recorded", description: `Updated time for ${format(parseISO(editingDayDate), "dd MMM yyyy")}` });
      setEditingDayDate(null);
      await loadData();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setSavingDayPunch(false);
    }
  };

  // Process and Save Payroll Run
  const handleSavePayrollRun = async () => {
    if (!org?.id || calculatedSalaries.length === 0) return;
    setSavingRun(true);
    try {
      const monthLabel = format(parseISO(startDate), "MMMM yyyy");
      const title = `Payroll (${format(parseISO(startDate), "dd MMM")} - ${format(parseISO(endDate), "dd MMM yyyy")})`;
      const periodMonth = format(parseISO(startDate), "yyyy-MM-01");
      const monthStr = format(parseISO(startDate), "yyyy-MM");

      const runPayload = {
        org_id: org.id,
        title,
        month: monthStr,
        period_month: periodMonth,
        start_date: startDate,
        end_date: endDate,
        total_employees: calculatedSalaries.length,
        total_gross: totals.gross,
        total_deductions: totals.deductions,
        total_net: totals.net,
        status: "completed",
        metadata: {
          calculated_at: new Date().toISOString(),
          total_overtime_hours: totals.overtimeHours,
          total_overtime_pay: totals.overtimePay,
          overrides,
        },
      };

      // Check if a payroll_run already exists for (org_id, period_month) to avoid duplicate key constraint error
      const { data: existingRun } = await (supabase as any)
        .from("payroll_runs")
        .select("id")
        .eq("org_id", org.id)
        .eq("period_month", periodMonth)
        .maybeSingle();

      let run: any = null;
      let isUpdate = false;
      if (existingRun?.id) {
        isUpdate = true;
        const { data: updatedRun, error: updateErr } = await (supabase as any)
          .from("payroll_runs")
          .update(runPayload)
          .eq("id", existingRun.id)
          .select("*")
          .single();
        if (updateErr) throw updateErr;
        run = updatedRun;
        // Replace previous payslips for this run
        await (supabase as any).from("payslips").delete().eq("run_id", run.id);
      } else {
        const { data: insertedRun, error: runError } = await (supabase as any)
          .from("payroll_runs")
          .insert(runPayload)
          .select("*")
          .single();
        if (runError) throw runError;
        run = insertedRun;
      }

      const payslipRows = calculatedSalaries.map((s) => ({
        run_id: run.id,
        org_id: org.id,
        employee_id: s.employee_id,
        working_days: s.working_days,
        present_days: s.present_days,
        paid_leave_days: s.paid_leave_days,
        lop_days: s.lop_days,
        gross_salary: s.total_earned_gross,
        basic: s.earned_basic,
        hra: s.earned_hra,
        allowances: +(s.earned_da + s.earned_conveyance + s.earned_medical + s.earned_special_allowance + s.earned_food_allowance + s.earned_other_allowances + s.bonus_incentive + s.overtime_pay).toFixed(2),
        pf_employee: s.pf_employee,
        esic_employee: s.esic_employee,
        tds: s.tds_deduction,
        other_deductions: +(s.pt_deduction + s.loan_deduction + s.other_deductions).toFixed(2),
        net_pay: s.net_pay,
        payment_status: "unpaid",
        details: s.details,
      }));

      const { error: psError } = await (supabase as any).from("payslips").insert(payslipRows);
      if (psError) throw psError;

      // ── Business expense entry (backward compat with P&L / Dashboard) ──
      if (totals.net > 0) {
        await (supabase as any).from("business_expenses").insert({
          org_id: org.id,
          category: "Salary",
          description: `Payroll — ${monthLabel}`,
          amount: +totals.net.toFixed(2),
          expense_date: endDate,
          is_recurring: false,
        });
      }

      // ── Double-entry journal entry for proper accounting ──
      try {
        const journalData: PayrollJournalData = {
          runId: run.id,
          entryDate: endDate,
          monthLabel,
          totalGross: totals.gross,
          totalBasic: calculatedSalaries.reduce((s, c) => s + c.earned_basic, 0),
          totalHra: calculatedSalaries.reduce((s, c) => s + c.earned_hra, 0),
          totalAllowances: calculatedSalaries.reduce((s, c) => s + c.earned_da + c.earned_conveyance + c.earned_medical + c.earned_special_allowance + c.earned_food_allowance + c.earned_other_allowances, 0),
          totalOvertimePay: totals.overtimePay,
          totalBonusIncentive: calculatedSalaries.reduce((s, c) => s + c.bonus_incentive, 0),
          totalPfEmployee: calculatedSalaries.reduce((s, c) => s + c.pf_employee, 0),
          totalPfEmployer: calculatedSalaries.reduce((s, c) => s + c.pf_employer, 0),
          totalEsicEmployee: calculatedSalaries.reduce((s, c) => s + c.esic_employee, 0),
          totalEsicEmployer: calculatedSalaries.reduce((s, c) => s + c.esic_employer, 0),
          totalTds: calculatedSalaries.reduce((s, c) => s + c.tds_deduction, 0),
          totalPt: calculatedSalaries.reduce((s, c) => s + c.pt_deduction, 0),
          totalOtherDeductions: calculatedSalaries.reduce((s, c) => s + c.loan_deduction + c.other_deductions, 0),
          totalNetPay: totals.net,
        };
        await postPayrollJournal(org.id, journalData);
      } catch (e) {
        console.error("Failed to post payroll journal:", e);
      }

      toast({
        title: isUpdate ? "Payroll Run Updated Successfully" : "Payroll Run Created Successfully",
        description: `${isUpdate ? "Updated" : "Saved"} payroll run for ${calculatedSalaries.length} employees with total net payout of ${formatCurrency(totals.net, currency)}. Journal entry posted.`,
      });

      loadData();
      setSubTab("history");
    } catch (err: any) {
      toast({ title: "Failed to save payroll run", description: err.message, variant: "destructive" });
    } finally {
      setSavingRun(false);
    }
  };

  // Bulk Apply Standard Structure to Monthly Employees
  const handleBulkApplyStandardStructure = async () => {
    if (!monthlyEmployees.length || !org?.id) return;
    if (!confirm(`Apply standard Indian salary structure (50% Basic, 20% HRA, Conveyance, Medical, PF, PT & 9h Overtime Rate) to all ${monthlyEmployees.length} active monthly salaried employees?`)) return;

    setLoading(true);
    try {
      for (const emp of monthlyEmployees) {
        const std = generateStandardIndianSalaryStructure(Number(emp.monthly_salary) || 0, {
          pf_applicable: emp.pf_applicable,
          esic_applicable: (Number(emp.monthly_salary) || 0) <= 21000,
        });

        await (supabase as any)
          .from("employees")
          .update({
            basic_percent: 50,
            hra_percent: 20,
            pf_applicable: std.pf_applicable,
            esic_applicable: std.esic_applicable,
            salary_structure: std,
          })
          .eq("id", emp.id);
      }

      toast({
        title: "All Employees Updated",
        description: "Standard Indian salary structure & overtime settings configured successfully.",
      });

      loadData();
    } catch (err: any) {
      toast({ title: "Bulk update failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Header Card with Date Range & Presets */}
      <Card className="border-blue-200 dark:border-blue-900 bg-gradient-to-r from-blue-50/50 via-white to-indigo-50/30 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800 shadow-sm">
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-blue-600 text-white rounded-lg shadow-sm">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-foreground">HR Salary & Wages Calculation</h2>
                  <p className="text-xs text-muted-foreground">
                    Monthly staff CTC breakdown, daily & hourly wager calculation, manual punch logging, and overtime tracking.
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleBulkApplyStandardStructure}
                className="text-xs border-blue-200 bg-white dark:bg-slate-800 hover:bg-blue-50 text-blue-700 dark:text-blue-300"
              >
                <Sparkles className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                Auto-Standardize Monthly Salaries
              </Button>
              <Button
                size="sm"
                onClick={handleSavePayrollRun}
                disabled={savingRun || calculatedSalaries.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm font-semibold"
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                {savingRun ? "Saving Run..." : "Save & Process Payroll"}
              </Button>
            </div>
          </div>

          {/* Date Picker & Preset Bar */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-2 border-t border-slate-200 dark:border-slate-800">
            
            <div className="md:col-span-3 space-y-1">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Payroll Cycle Start Date
              </Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 text-xs font-medium bg-white dark:bg-slate-900"
              />
            </div>

            <div className="md:col-span-3 space-y-1">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Payroll Cycle End Date
              </Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-9 text-xs font-medium bg-white dark:bg-slate-900"
              />
            </div>

            {/* Quick Cycle Presets */}
            <div className="md:col-span-6 space-y-1">
              <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Quick Cycle Presets ({totalPeriodDays} Days Selected)
              </Label>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs px-2.5 bg-white dark:bg-slate-900"
                  onClick={() => handleSetPreset("this_month")}
                >
                  This Month
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs px-2.5 bg-white dark:bg-slate-900"
                  onClick={() => handleSetPreset("this_week")}
                >
                  This Week
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs px-2.5 bg-white dark:bg-slate-900"
                  onClick={() => handleSetPreset("last_month")}
                >
                  Last Month
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs px-2.5 bg-white dark:bg-slate-900"
                  onClick={() => handleSetPreset("21_to_20")}
                >
                  21st to 20th
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs px-2.5 bg-white dark:bg-slate-900"
                  onClick={() => handleSetPreset("26_to_25")}
                >
                  26th to 25th
                </Button>
              </div>
            </div>

          </div>
        </CardContent>
      </Card>

      {/* Main Sub Tabs */}
      <Tabs value={subTab} onValueChange={setSubTab} className="space-y-4">
        
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <TabsList className="bg-slate-100 dark:bg-slate-900 p-1">
            <TabsTrigger value="calc" className="flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-blue-600" />
              Monthly Salaried ({calculatedSalaries.length})
            </TabsTrigger>

            {dailyWagesEnabled && (
              <TabsTrigger value="wagers" className="flex items-center gap-1.5 text-amber-900 dark:text-amber-300 font-semibold">
                <HardHat className="w-4 h-4 text-amber-600" />
                Daily & Hourly Wagers ({calculatedWagers.length})
              </TabsTrigger>
            )}

            <TabsTrigger value="master" className="flex items-center gap-1.5">
              <Settings2 className="w-4 h-4" />
              Salary Structure Config
            </TabsTrigger>

            <TabsTrigger value="history" className="flex items-center gap-1.5">
              <FileText className="w-4 h-4" />
              Payroll Runs ({payrollRuns.length})
            </TabsTrigger>

            <TabsTrigger value="settings" className="flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-purple-600" />
              Settings
            </TabsTrigger>
          </TabsList>

          {(subTab === "calc" || subTab === "wagers") && (
            <div className="w-full sm:w-72">
              <Input
                placeholder="Search staff by name or code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 text-xs bg-white dark:bg-slate-900"
              />
            </div>
          )}
        </div>

        {/* TAB 1: Monthly Salaried Staff */}
        <TabsContent value="calc" className="space-y-4">
          
          {/* Monthly KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-slate-200 dark:border-slate-800">
              <CardContent className="p-4 flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs text-muted-foreground font-medium">Total Gross Earnings</p>
                  <p className="text-2xl font-black text-foreground">{formatCurrency(totals.gross, currency)}</p>
                  <p className="text-[11px] text-emerald-600 font-medium">
                    Incl. {totals.overtimeHours.toFixed(1)}h OT ({formatCurrency(totals.overtimePay, currency)})
                  </p>
                </div>
                <div className="p-2.5 bg-blue-50 dark:bg-blue-950 text-blue-600 rounded-xl">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-800">
              <CardContent className="p-4 flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs text-muted-foreground font-medium">Statutory Deductions</p>
                  <p className="text-2xl font-black text-red-600">{formatCurrency(totals.deductions, currency)}</p>
                  <p className="text-[11px] text-muted-foreground">PF + ESI + PT + TDS</p>
                </div>
                <div className="p-2.5 bg-red-50 dark:bg-red-950 text-red-600 rounded-xl">
                  <ShieldCheck className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/20">
              <CardContent className="p-4 flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 font-bold uppercase tracking-wider">
                    Total Net Monthly Payout
                  </p>
                  <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(totals.net, currency)}
                  </p>
                  <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                    Across {calculatedSalaries.length} employees
                  </p>
                </div>
                <div className="p-2.5 bg-emerald-100 dark:bg-emerald-900 text-emerald-700 rounded-xl">
                  <IndianRupee className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-800">
              <CardContent className="p-4 flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs text-muted-foreground font-medium">Auto Overtime & Attendance</p>
                  <p className="text-2xl font-black text-amber-700 dark:text-amber-400">
                    {totals.overtimeHours.toFixed(1)} <span className="text-sm font-normal text-muted-foreground">hrs OT</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {totals.payableDays.toFixed(1)} Payable / {totals.lopDays.toFixed(1)} LOP Days
                  </p>
                </div>
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950 text-amber-600 rounded-xl">
                  <Clock className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg font-bold">Monthly Staff Salary Calculation</CardTitle>
                  <CardDescription>
                    Prorated based on {totalPeriodDays} days interval ({format(parseISO(startDate), "dd MMM yyyy")} to {format(parseISO(endDate), "dd MMM yyyy")})
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openExportModal}
                  className="gap-1.5 border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Export Excel
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead className="text-right">Base CTC</TableHead>
                    <TableHead className="text-center">Payable / LOP</TableHead>
                    <TableHead className="text-right">Overtime (&gt;9h Auto)</TableHead>
                    <TableHead className="text-right">Earned Gross</TableHead>
                    <TableHead className="text-right">Basic + HRA</TableHead>
                    <TableHead className="text-right">Allowances</TableHead>
                    <TableHead className="text-right">Deductions (PF/PT/TDS)</TableHead>
                    <TableHead className="text-right font-bold">Net Salary</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSalaries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center py-10 text-muted-foreground">
                        No monthly salaried employee records found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredSalaries.map((s) => {
                      const hasOverrides = !!overrides[s.employee_id];
                      return (
                        <TableRow key={s.employee_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/70">
                          
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-2">
                              <div>
                                <div className="font-bold text-foreground flex items-center gap-1.5 flex-wrap">
                                  {s.employee_name}
                                  {s.is_active === false && (
                                    <Badge variant="outline" className="text-[10px] bg-slate-100 text-slate-600 border-slate-300" title={s.left_date ? `Left on ${String(s.left_date).slice(0, 10)}` : "Former employee"}>
                                      Left
                                    </Badge>
                                  )}
                                  {hasOverrides && (
                                    <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">
                                      Adjusted
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-xs text-muted-foreground flex items-center gap-2">
                                  <span>{s.employee_code || "EMP"}</span>
                                  {s.designation && <span>• {s.designation}</span>}
                                </div>
                              </div>
                            </div>
                          </TableCell>

                          <TableCell className="text-right whitespace-nowrap">
                            <span className="font-semibold text-foreground">
                              {formatCurrency(s.base_monthly_gross, currency)}
                            </span>
                            <div className="text-[11px] text-muted-foreground">
                              {formatCurrency(s.per_day_salary, currency)}/day
                            </div>
                          </TableCell>

                          <TableCell className="text-center whitespace-nowrap">
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              {s.payable_days}
                            </span>
                            <span className="text-muted-foreground text-xs"> / {s.total_days}</span>
                            {s.lop_days > 0 && (
                              <div className="text-[11px] text-red-600 font-semibold">
                                -{s.lop_days} LOP
                              </div>
                            )}
                          </TableCell>

                          <TableCell className="text-right whitespace-nowrap">
                            {s.overtime_hours > 0 ? (
                              <button
                                onClick={() => {
                                  setSelectedOtBreakdown(s);
                                  setOtBreakdownModalOpen(true);
                                }}
                                className="text-right hover:opacity-80 transition-opacity"
                              >
                                <div className="font-bold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                                  <span>+{formatCurrency(s.overtime_pay, currency)}</span>
                                  <Eye className="w-3 h-3 text-amber-600" />
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {s.overtime_hours}h @ {formatCurrency(s.overtime_hourly_rate, currency)}/h
                                </div>
                              </button>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>

                          <TableCell className="text-right font-semibold text-foreground whitespace-nowrap">
                            {formatCurrency(s.total_earned_gross, currency)}
                          </TableCell>

                          <TableCell className="text-right whitespace-nowrap text-xs">
                            <div className="font-medium">{formatCurrency(s.earned_basic + s.earned_hra, currency)}</div>
                            <div className="text-[10px] text-muted-foreground">
                              B: {formatCurrency(s.earned_basic, currency)} | H: {formatCurrency(s.earned_hra, currency)}
                            </div>
                          </TableCell>

                          <TableCell className="text-right whitespace-nowrap text-xs">
                            <div className="font-medium">
                              {formatCurrency(
                                s.earned_da +
                                  s.earned_conveyance +
                                  s.earned_medical +
                                  s.earned_special_allowance +
                                  s.earned_food_allowance +
                                  s.earned_other_allowances +
                                  s.bonus_incentive,
                                currency
                              )}
                            </div>
                            {s.bonus_incentive > 0 && (
                              <div className="text-[10px] text-emerald-600 font-semibold">
                                +{formatCurrency(s.bonus_incentive, currency)} Bonus
                              </div>
                            )}
                          </TableCell>

                          <TableCell className="text-right whitespace-nowrap text-xs">
                            <div className="font-bold text-red-600">
                              -{formatCurrency(s.total_deductions, currency)}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              PF: {formatCurrency(s.pf_employee, currency)} | PT: {formatCurrency(s.pt_deduction, currency)}
                            </div>
                          </TableCell>

                          <TableCell className="text-right whitespace-nowrap">
                            <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(s.net_pay, currency)}
                            </div>
                          </TableCell>

                          <TableCell className="text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs px-2 gap-1 bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-900"
                                onClick={() => openAdvanceModal(s.employee_id)}
                                title="Add or Manage Advance Payments"
                              >
                                <Wallet className="w-3 h-3 text-rose-600" />
                                Advance Payment
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs px-2 gap-1 border-amber-200 bg-amber-50/50 hover:bg-amber-100 text-amber-900"
                                onClick={() => openOverrideDialog(s.employee_id)}
                                title="Adjust Overtime, Bonus, Deductions"
                              >
                                <Sliders className="w-3 h-3 text-amber-700" />
                                Adjust
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs px-2 gap-1"
                                onClick={() => {
                                  const emp = employees.find((e) => e.id === s.employee_id);
                                  const struct = emp ? parseEmployeeSalaryStructure(emp) : null;
                                  setSelectedSlipForView({
                                    ...s,
                                    employee_signature_url: struct?.signature_url || s.employee_signature_url || s.details?.employee_signature_url || "",
                                  });
                                  setSlipModalOpen(true);
                                }}
                              >
                                <Eye className="w-3 h-3 text-primary" />
                                Payslip
                              </Button>
                            </div>
                          </TableCell>

                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: Daily & Hourly Wagers Tab (Visible when daily_wages_enabled is ON) */}
        {dailyWagesEnabled && (
          <TabsContent value="wagers" className="space-y-4">
            
            {/* Wager KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="border-amber-200 dark:border-amber-900 bg-amber-50/20">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs text-amber-800 font-medium">Active Wager Workers</p>
                    <p className="text-2xl font-black text-amber-900 dark:text-amber-400">{calculatedWagers.length}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {wagerTotals.daysWorked} Total Days / {wagerTotals.hoursWorked}h Clocked
                    </p>
                  </div>
                  <div className="p-2.5 bg-amber-100 text-amber-700 rounded-xl">
                    <HardHat className="w-5 h-5" />
                  </div>
                </CardContent>
              </Card>

              <Card className="border-slate-200 dark:border-slate-800">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground font-medium">Base Wage Total</p>
                    <p className="text-2xl font-black text-foreground">{formatCurrency(wagerTotals.base, currency)}</p>
                    <p className="text-[11px] text-muted-foreground">Direct daily / hourly base wages</p>
                  </div>
                  <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                </CardContent>
              </Card>

              <Card className="border-slate-200 dark:border-slate-800">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground font-medium">Wager Overtime & Bonus</p>
                    <p className="text-2xl font-black text-amber-600">{formatCurrency(wagerTotals.overtime + wagerTotals.bonus, currency)}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {wagerTotals.otHours.toFixed(1)}h Extra Overtime Clocked
                    </p>
                  </div>
                  <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                    <Clock className="w-5 h-5" />
                  </div>
                </CardContent>
              </Card>

              <Card className="border-emerald-200 dark:border-emerald-900 bg-emerald-50/40">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs text-emerald-800 font-bold uppercase tracking-wider">
                      Total Net Wager Payout
                    </p>
                    <p className="text-2xl font-black text-emerald-600">
                      {formatCurrency(wagerTotals.net, currency)}
                    </p>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      After -{formatCurrency(wagerTotals.deductions, currency)} advance deductions
                    </p>
                  </div>
                  <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl">
                    <IndianRupee className="w-5 h-5" />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Wager Payout Table */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-lg font-bold flex items-center gap-2">
                      <HardHat className="w-5 h-5 text-amber-600" />
                      Daily & Hourly Wager Payout Calculation
                    </CardTitle>
                    <CardDescription>
                      Calculated from exact clocked in/out hours and daily attendance records ({format(parseISO(startDate), "dd MMM yyyy")} to {format(parseISO(endDate), "dd MMM yyyy")})
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Worker</TableHead>
                      <TableHead>Wage Model & Rate</TableHead>
                      <TableHead className="text-center">Days / Hours Worked</TableHead>
                      <TableHead className="text-right">Base Wage</TableHead>
                      <TableHead className="text-right">Overtime Pay</TableHead>
                      <TableHead className="text-right">Bonus / Incentives</TableHead>
                      <TableHead className="text-right">Advances / Deductions</TableHead>
                      <TableHead className="text-right font-bold">Net Payout</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredWagers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                          <HardHat className="w-8 h-8 text-amber-400 mx-auto mb-2 opacity-50" />
                          <p className="font-semibold text-sm">No Daily or Hourly Wage Workers found.</p>
                          <p className="text-xs mt-1">Add daily or hourly wager staff from the Employees page to compute their wages.</p>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredWagers.map((w) => {
                        const hasAdj = !!wagerOverrides[w.employee_id];
                        return (
                          <TableRow key={w.employee_id} className="hover:bg-amber-50/30 dark:hover:bg-slate-900/50">
                            
                            <TableCell className="font-medium">
                              <div className="font-bold text-foreground flex items-center gap-1.5 flex-wrap">
                                {w.employee_name}
                                {w.is_active === false && (
                                  <Badge variant="outline" className="text-[10px] bg-slate-100 text-slate-600 border-slate-300" title={w.left_date ? `Left on ${String(w.left_date).slice(0, 10)}` : "Former employee"}>
                                    Left
                                  </Badge>
                                )}
                                {hasAdj && (
                                  <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-300">
                                    Adjusted
                                  </Badge>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                <span>{w.employee_code || "WAG"}</span>
                                {w.designation && <span> • {w.designation}</span>}
                              </div>
                            </TableCell>

                            <TableCell>
                              {w.wage_type === "daily" ? (
                                <div>
                                  <Badge variant="outline" className="bg-amber-50 text-amber-900 border-amber-300 text-xs font-bold">
                                    Daily: {formatCurrency(w.rate, currency)}/day
                                  </Badge>
                                  <div className="text-[10px] text-muted-foreground mt-0.5">
                                    Shift: {w.standard_shift_hours}h | OT: {formatCurrency(w.overtime_rate, currency)}/h
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <Badge variant="outline" className="bg-purple-50 text-purple-900 border-purple-300 text-xs font-bold">
                                    Hourly: {formatCurrency(w.rate, currency)}/hr
                                  </Badge>
                                  <div className="text-[10px] text-muted-foreground mt-0.5">
                                    OT: {formatCurrency(w.overtime_rate, currency)}/h
                                  </div>
                                </div>
                              )}
                            </TableCell>

                            <TableCell className="text-center whitespace-nowrap">
                              <div className="font-bold text-foreground">
                                {w.days_worked} <span className="text-xs font-normal text-muted-foreground">days</span>
                              </div>
                              <div className="text-[11px] text-slate-600 font-mono">
                                {w.total_hours_worked}h total ({w.total_overtime_hours}h OT)
                              </div>
                            </TableCell>

                            <TableCell className="text-right font-semibold whitespace-nowrap">
                              {formatCurrency(w.base_wage_amount, currency)}
                            </TableCell>

                            <TableCell className="text-right whitespace-nowrap">
                              {w.overtime_amount > 0 ? (
                                <div className="text-amber-700 font-semibold">
                                  +{formatCurrency(w.overtime_amount, currency)}
                                  <div className="text-[10px] text-muted-foreground">{w.total_overtime_hours} hrs</div>
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">-</span>
                              )}
                            </TableCell>

                            <TableCell className="text-right whitespace-nowrap">
                              {w.bonus_amount > 0 ? (
                                <span className="text-emerald-700 font-semibold">
                                  +{formatCurrency(w.bonus_amount, currency)}
                                </span>
                              ) : (
                                <span className="text-xs text-muted-foreground">-</span>
                              )}
                            </TableCell>

                            <TableCell className="text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openAdvanceModal(w.employee_id)}
                                className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                                title="Click to add / manage advance payments"
                              >
                                {w.advances_deductions > 0 ? (
                                  <span className="text-red-600 font-bold">
                                    -{formatCurrency(w.advances_deductions, currency)}
                                  </span>
                                ) : (
                                  <span className="text-xs text-muted-foreground">-</span>
                                )}
                              </button>
                            </TableCell>

                            <TableCell className="text-right whitespace-nowrap">
                              <div className="text-base font-black text-emerald-700 dark:text-emerald-400">
                                {formatCurrency(w.net_payable, currency)}
                              </div>
                            </TableCell>

                            <TableCell className="text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs px-2 gap-1 bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-900"
                                  onClick={() => openAdvanceModal(w.employee_id)}
                                  title="Add or Manage Advance Payments"
                                >
                                  <Wallet className="w-3 h-3 text-rose-600" />
                                  Advance Payment
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs px-2 gap-1 bg-white hover:bg-slate-50 border-slate-300"
                                  onClick={() => {
                                    setSelectedWagerForPunches(w);
                                    setWagerPunchModalOpen(true);
                                  }}
                                  title="View & Edit Check-in / Out Punches"
                                >
                                  <Clock className="w-3 h-3 text-blue-600" />
                                  Punches ({w.day_records.filter(d => d.status !== 'absent' || d.hours_worked > 0).length}d)
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs px-2 gap-1 bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900"
                                  onClick={() => openWagerAdjustDialog(w)}
                                  title="Adjust Rates & Advances"
                                >
                                  <Sliders className="w-3 h-3 text-amber-700" />
                                  Adjust
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs px-2 gap-1 bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900"
                                  onClick={() => {
                                    setSelectedWagerSlip(w);
                                    setWagerSlipModalOpen(true);
                                  }}
                                  title="View & Print Wage Voucher / Slip"
                                >
                                  <Printer className="w-3 h-3 text-emerald-700" />
                                  Wage Slip
                                </Button>
                              </div>
                            </TableCell>

                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

          </TabsContent>
        )}

        {/* TAB 3: Master Salary Structures & Digital Signatures */}
        <TabsContent value="master" className="space-y-4">

          {/* Employer Digital Signature & Company Seal Card */}
          <Card className="border-blue-200 dark:border-blue-900/60 bg-gradient-to-r from-blue-50/50 via-indigo-50/30 to-purple-50/30 dark:from-blue-950/20 dark:via-indigo-950/20 dark:to-purple-950/20">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow-sm mt-0.5">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                      Employer / Authorized Signatory Signature & Seal
                      {employerSigUrl && (
                        <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 text-[10px]">
                          <Check className="w-3 h-3 mr-1" /> Active on All Payslips
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Upload company stamp or draw employer signature once. It will automatically apply to all monthly employee payslips across the organization.
                    </CardDescription>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-8 gap-1.5 shadow-sm"
                    onClick={() => setEmployerSigModalOpen(true)}
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    {employerSigUrl ? "Change Employer Signature" : "Upload / Draw Signature"}
                  </Button>
                  {employerSigUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-8 text-red-600 hover:text-red-700 border-red-200 hover:bg-red-50"
                      onClick={handleRemoveEmployerSignature}
                      title="Remove employer signature"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            {employerSigUrl && (
              <CardContent className="pt-0 pb-3">
                <div className="flex items-center gap-4 p-3 bg-white dark:bg-slate-900 rounded-lg border max-w-md shadow-2xs">
                  <div className="h-12 w-28 bg-slate-50 dark:bg-slate-950 rounded border p-1 flex items-center justify-center">
                    <img src={employerSigUrl} alt="Employer Signature" className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold text-foreground">{employerSignatoryName || "Authorized Signatory"}</div>
                    <div className="text-[11px] text-muted-foreground">{org?.name || "Company"} • Organization Wide</div>
                  </div>
                </div>
              </CardContent>
            )}
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg font-bold">Monthly Employee Salary & Benefit Profiles</CardTitle>
                  <CardDescription>
                    Configure Indian salary components (Basic, HRA, Conveyance, PF, ESIC, PT, TDS) and individual overtime rules.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead className="text-right">CTC / Wage Rate</TableHead>
                    <TableHead className="text-right">Basic % (Amt)</TableHead>
                    <TableHead className="text-right">HRA % (Amt)</TableHead>
                    <TableHead className="text-center">PF (12%)</TableHead>
                    <TableHead className="text-center">ESIC (0.75%)</TableHead>
                    <TableHead className="text-center">PT</TableHead>
                    <TableHead className="text-right">OT Rate (₹/h)</TableHead>
                    <TableHead className="text-center">Signature</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {employees.map((emp) => {
                    const struct = parseEmployeeSalaryStructure(emp);
                    const wageType = emp.wage_type || "monthly";
                    const isWager = wageType === "daily" || wageType === "hourly";
                    const isWagerDisabled = isWager && !dailyWagesEnabled;
                    const wagerRate =
                      wageType === "daily"
                        ? Number(emp.daily_rate) || Number(emp.salary_structure?.daily_rate) || (emp.monthly_salary > 0 ? +(emp.monthly_salary / 26).toFixed(2) : 0)
                        : Number(emp.hourly_rate) || Number(emp.salary_structure?.hourly_rate) || 0;
                    return (
                      <TableRow
                        key={emp.id}
                        title={isWagerDisabled ? "Turn on from Employee page" : undefined}
                        onClick={isWagerDisabled ? () => navigate("/employees") : undefined}
                        className={
                          isWagerDisabled
                            ? "bg-slate-100/80 dark:bg-slate-900/50 text-muted-foreground opacity-55 grayscale cursor-pointer"
                            : "hover:bg-slate-50/60 dark:hover:bg-slate-900/60"
                        }
                      >
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold">{emp.name}</span>
                            {emp.is_active === false && (
                              <Badge
                                variant="outline"
                                className="bg-slate-100 text-slate-600 border-slate-300 text-[10px]"
                                title={emp.salary_structure?.left_date ? `Left on ${emp.salary_structure.left_date}` : "Former employee"}
                              >
                                Left
                              </Badge>
                            )}
                            {wageType === "daily" && (
                              <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300 text-[10px]">
                                Daily Wager
                              </Badge>
                            )}
                            {wageType === "hourly" && (
                              <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-300 text-[10px]">
                                Hourly Wager
                              </Badge>
                            )}
                            {isWagerDisabled && (
                              <Badge variant="outline" className="bg-slate-200 text-slate-700 border-slate-300 text-[10px]">
                                Portal Off
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {emp.employee_code || "EMP"} {emp.designation && `• ${emp.designation}`}
                          </div>
                        </TableCell>

                        <TableCell className="text-right font-bold text-foreground">
                          {isWager ? (
                            <span>
                              {formatCurrency(wagerRate, currency)}
                              <span className="text-xs font-normal text-muted-foreground">
                                {wageType === "daily" ? "/day" : "/hr"}
                              </span>
                            </span>
                          ) : (
                            formatCurrency(struct.monthly_gross, currency)
                          )}
                        </TableCell>

                        <TableCell className="text-right text-xs">
                          {isWager ? (
                            <span className="text-muted-foreground">-</span>
                          ) : (
                            <>
                              <div className="font-medium">{struct.basic_percent}%</div>
                              <div className="text-muted-foreground">{formatCurrency(struct.basic, currency)}</div>
                            </>
                          )}
                        </TableCell>

                        <TableCell className="text-right text-xs">
                          {isWager ? (
                            <span className="text-muted-foreground">-</span>
                          ) : (
                            <>
                              <div className="font-medium">{struct.hra_percent}%</div>
                              <div className="text-muted-foreground">{formatCurrency(struct.hra, currency)}</div>
                            </>
                          )}
                        </TableCell>

                        <TableCell className="text-center">
                          {!isWager && struct.pf_applicable ? (
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 text-[10px]">
                              {struct.pf_capped ? "12% Capped" : "12% Full"}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-slate-50 text-slate-500 text-[10px]">
                              {isWager ? "No Deduction" : "N/A"}
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="text-center">
                          {!isWager && struct.esic_applicable ? (
                            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-300 text-[10px]">
                              0.75%
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-slate-50 text-slate-500 text-[10px]">
                              {isWager ? "No Deduction" : "N/A"}
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="text-center text-xs">
                          {!isWager && struct.pt_applicable ? `₹${struct.pt_amount}/mo` : isWager ? "No Deduction" : "N/A"}
                        </TableCell>

                        <TableCell className="text-right font-mono font-medium text-amber-700">
                          {formatCurrency(struct.overtime_rate_per_hour, currency)}/h
                        </TableCell>

                        <TableCell className="text-center">
                          {isWagerDisabled ? (
                            <span className="text-[11px] text-muted-foreground">Disabled</span>
                          ) : struct.signature_url ? (
                            <div className="flex items-center justify-center gap-1.5">
                              <div
                                className="w-12 h-6 border rounded bg-white dark:bg-slate-950 p-0.5 flex items-center justify-center cursor-pointer hover:border-blue-400 shadow-2xs"
                                onClick={() => handleOpenEmployeeSignature(emp)}
                                title="Click to view or edit signature"
                              >
                                <img src={struct.signature_url} alt="Signature" className="max-h-full max-w-full object-contain" />
                              </div>
                              <Badge
                                variant="outline"
                                className="bg-emerald-50 text-emerald-700 border-emerald-300 text-[10px] px-1 py-0 cursor-pointer"
                                onClick={() => handleOpenEmployeeSignature(emp)}
                              >
                                Signed
                              </Badge>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 text-[11px] text-muted-foreground hover:text-blue-600 px-1.5 gap-1"
                              onClick={() => handleOpenEmployeeSignature(emp)}
                            >
                              <PenLine className="w-3 h-3" />
                              Add Sign
                            </Button>
                          )}
                        </TableCell>

                        <TableCell className="text-right">
                          {isWagerDisabled ? (
                            <div
                              className="inline-flex flex-col items-end gap-0.5 cursor-pointer"
                              title="Turn on from Employee page"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                navigate("/employees");
                              }}
                            >
                              <Button
                                size="sm"
                                variant="outline"
                                disabled
                                className="h-7 text-xs px-2.5 gap-1 pointer-events-none opacity-60"
                              >
                                <Pencil className="w-3 h-3" />
                                Configure
                              </Button>
                              <span className="text-[10px] text-primary underline">Turn on from Employee page</span>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs px-2.5 gap-1 text-primary border-primary/30"
                              onClick={() => {
                                setSelectedEmpForStructure(emp);
                                setStructureModalOpen(true);
                              }}
                            >
                              <Pencil className="w-3 h-3" />
                              Configure
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: Payroll Run History */}
        <TabsContent value="history" className="space-y-4">
          <Card>
            <CardHeader className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg font-bold">Saved Payroll Runs ({filteredPayrollRuns.length})</CardTitle>
                  <CardDescription>
                    Historical processed payroll cycles and generated employee payslips.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleExportPayrollRunsExcel}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5 w-fit"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Export Excel ({filteredPayrollRuns.length})
                </Button>
              </div>

              {/* Filters: Employee Wise, Month Wise, Amount Range */}
              <div className="flex flex-wrap items-end gap-3 pt-2 border-t">
                {/* Employee Wise */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-muted-foreground">Employee Wise</Label>
                  <select
                    value={runEmpFilter}
                    onChange={(e) => setRunEmpFilter(e.target.value)}
                    className="h-8 px-2.5 rounded-md border border-input bg-background text-xs font-medium min-w-[170px] cursor-pointer"
                  >
                    <option value="all">All Employees</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} {e.employee_code ? `(${e.employee_code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Month Wise */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-muted-foreground">Month Wise</Label>
                  <Input
                    type="month"
                    value={runMonthFilter}
                    onChange={(e) => setRunMonthFilter(e.target.value)}
                    className="h-8 w-40 text-xs"
                  />
                </div>

                {/* Amount Wise Range */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-muted-foreground">Amount Range (₹ Net Pay)</Label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="number"
                      placeholder="Min ₹"
                      value={runAmountMin}
                      onChange={(e) => setRunAmountMin(e.target.value)}
                      className="h-8 w-24 text-xs"
                    />
                    <span className="text-xs text-muted-foreground">to</span>
                    <Input
                      type="number"
                      placeholder="Max ₹"
                      value={runAmountMax}
                      onChange={(e) => setRunAmountMax(e.target.value)}
                      className="h-8 w-24 text-xs"
                    />
                  </div>
                </div>

                {(runEmpFilter !== "all" || runMonthFilter !== "" || runAmountMin !== "" || runAmountMax !== "") && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setRunEmpFilter("all");
                      setRunMonthFilter("");
                      setRunAmountMin("");
                      setRunAmountMax("");
                    }}
                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Clear Filters
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cycle Title / Period</TableHead>
                    <TableHead className="text-center">{runEmpFilter !== "all" ? "Selected Employee" : "Employees"}</TableHead>
                    <TableHead className="text-right">{runEmpFilter !== "all" ? "Emp Gross" : "Total Gross"}</TableHead>
                    <TableHead className="text-right">{runEmpFilter !== "all" ? "Emp Deductions" : "Total Deductions"}</TableHead>
                    <TableHead className="text-right font-bold">{runEmpFilter !== "all" ? "Emp Net Paid" : "Total Net Paid"}</TableHead>
                    <TableHead>Created At</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayrollRuns.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                        {payrollRuns.length === 0
                          ? 'No saved payroll runs yet. Click "Save & Process Payroll" on the calculated salaries tab.'
                          : "No payroll runs match the active filters."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPayrollRuns.map((run) => {
                      const empSlip =
                        runEmpFilter !== "all"
                          ? payrollRunPayslips.find((ps) => ps.run_id === run.id && ps.employee_id === runEmpFilter)
                          : null;
                      const empName =
                        runEmpFilter !== "all"
                          ? employees.find((e) => e.id === runEmpFilter)?.name || "Selected"
                          : null;
                      const displayGross = empSlip ? Number(empSlip.gross_salary || 0) : Number(run.total_gross || 0);
                      const displayDed = empSlip
                        ? Number(empSlip.pf_employee || 0) + Number(empSlip.esic_employee || 0) + Number(empSlip.tds || 0) + Number(empSlip.other_deductions || 0)
                        : Number(run.total_deductions || 0);
                      const displayNet = empSlip ? Number(empSlip.net_pay || 0) : Number(run.total_net || 0);

                      return (
                      <TableRow key={run.id} className="hover:bg-slate-50/60">
                        <TableCell className="font-medium">
                          <div className="font-bold text-foreground">{run.title}</div>
                          <div className="text-xs text-muted-foreground font-mono">
                            {run.start_date} to {run.end_date}
                          </div>
                        </TableCell>

                        <TableCell className="text-center font-bold">
                          {empName ? (
                            <Badge variant="outline" className="text-xs">{empName}</Badge>
                          ) : (
                            run.total_employees
                          )}
                        </TableCell>

                        <TableCell className="text-right font-semibold text-foreground">
                          {formatCurrency(displayGross, currency)}
                        </TableCell>

                        <TableCell className="text-right text-red-600 font-semibold">
                          -{formatCurrency(displayDed, currency)}
                        </TableCell>

                        <TableCell className="text-right font-black text-emerald-600">
                          {formatCurrency(displayNet, currency)}
                        </TableCell>

                        <TableCell className="text-xs text-muted-foreground">
                          {safeFormatDate(run.created_at, "dd MMM yyyy, hh:mm a")}
                        </TableCell>

                        <TableCell className="text-center">
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 capitalize text-xs">
                            {run.status || "Completed"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* SUB-TAB 5: PAYROLL SETTINGS & DEDUCTION RULES */}
        <TabsContent value="settings" className="space-y-4">
          <PayrollSettingsTab
            employees={employees}
            config={payrollRulesConfig}
            onSaveConfig={handleSavePayrollRules}
            saving={savingRules}
          />
        </TabsContent>

      </Tabs>

      {/* Salary Structure Configuration Dialog */}
      {structureModalOpen && (
        <SalaryStructureDialog
          open={structureModalOpen}
          onOpenChange={setStructureModalOpen}
          employee={selectedEmpForStructure}
          currency={currency}
          onSaved={() => {
            if (selectedEmpForStructure?.id) {
              setWagerOverrides((prev) => {
                const copy = { ...prev };
                delete copy[selectedEmpForStructure.id];
                return copy;
              });
            }
            loadData();
          }}
        />
      )}

      {/* Employer Signature Dialog */}
      {employerSigModalOpen && (
        <PayrollSignatureDialog
          open={employerSigModalOpen}
          onOpenChange={setEmployerSigModalOpen}
          title="Organization Employer Signature & Seal"
          subtitle="Draw signature or upload company seal image. Applies to all monthly employee payslips."
          signatoryName={employerSignatoryName}
          showSignatoryNameInput={true}
          currentSignatureUrl={employerSigUrl}
          orgId={org?.id}
          storageFolder="employer-signatures"
          onSave={handleSaveEmployerSignature}
        />
      )}

      {/* Employee Quick Signature Dialog */}
      {empSigModalOpen && selectedEmpForSig && (
        <PayrollSignatureDialog
          open={empSigModalOpen}
          onOpenChange={setEmpSigModalOpen}
          title={`Digital Signature: ${selectedEmpForSig.name}`}
          subtitle={`Draw signature or upload transparent PNG for ${selectedEmpForSig.name}. Used for every month's payslip.`}
          currentSignatureUrl={parseEmployeeSalaryStructure(selectedEmpForSig).signature_url}
          orgId={org?.id}
          storageFolder="employee-signatures"
          onSave={handleSaveEmployeeSignature}
        />
      )}

      {/* Monthly Payslip Modal */}
      {slipModalOpen && selectedSlipForView && (
        <PayslipModal
          open={slipModalOpen}
          onOpenChange={setSlipModalOpen}
          slip={selectedSlipForView}
          salary={selectedSlipForView}
          organization={org}
          currency={currency}
        />
      )}

      {/* Monthly Overtime Breakdown Modal */}
      {otBreakdownModalOpen && selectedOtBreakdown && (
        <Dialog open={otBreakdownModalOpen} onOpenChange={setOtBreakdownModalOpen}>
          <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-600" />
                Overtime Daily Log: {selectedOtBreakdown.employee_name}
              </DialogTitle>
              <CardDescription>
                Auto-calculated overtime on days exceeding standard shift hours ({selectedOtBreakdown.start_date} to {selectedOtBreakdown.end_date})
              </CardDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="p-3 bg-amber-50/50 border border-amber-200 rounded-lg flex items-center justify-between text-xs">
                <div>
                  <span className="text-muted-foreground">Total Extra OT:</span>
                  <span className="font-bold text-foreground ml-1.5">{selectedOtBreakdown.overtime_hours} Hours</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Hourly Rate:</span>
                  <span className="font-bold text-foreground ml-1.5">{formatCurrency(selectedOtBreakdown.overtime_hourly_rate, currency)}/h</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Total OT Pay:</span>
                  <span className="font-bold text-emerald-700 ml-1.5">+{formatCurrency(selectedOtBreakdown.overtime_pay, currency)}</span>
                </div>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Clock In</TableHead>
                    <TableHead>Clock Out</TableHead>
                    <TableHead className="text-right">Worked</TableHead>
                    <TableHead className="text-right">Shift</TableHead>
                    <TableHead className="text-right font-bold text-amber-700">Overtime</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedOtBreakdown.overtime_breakdown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-4 text-xs text-muted-foreground">
                        No individual overtime log entries recorded.
                      </TableCell>
                    </TableRow>
                  ) : (
                    selectedOtBreakdown.overtime_breakdown.map((row, idx) => (
                      <TableRow key={idx} className="text-xs">
                        <TableCell className="font-medium">{safeFormatDate(row.date, "dd MMM yyyy")}</TableCell>
                        <TableCell className="font-mono">{safeFormatTime(row.clock_in)}</TableCell>
                        <TableCell className="font-mono">{safeFormatTime(row.clock_out)}</TableCell>
                        <TableCell className="text-right font-semibold">{row.worked_hours}h</TableCell>
                        <TableCell className="text-right text-muted-foreground">{row.standard_hours}h</TableCell>
                        <TableCell className="text-right font-bold text-amber-700">+{row.overtime_hours}h</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <DialogFooter>
              <Button size="sm" onClick={() => setOtBreakdownModalOpen(false)}>Close</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Monthly Adjustments Modal */}
      {overrideModalOpen && overrideModalEmp && (
        <Dialog open={overrideModalOpen} onOpenChange={setOverrideModalOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-blue-600" />
                Adjust Salary & Overtime: {overrideModalEmp.name}
              </DialogTitle>
              <CardDescription>
                Customize overtime hours, price per hour, bonus, and deductions for this payroll period.
              </CardDescription>
            </DialogHeader>
            <div className="space-y-3.5 py-2">
              <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-300">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    Overtime Calculation (Extra Hours & Hourly Price)
                  </div>
                  {Number(overrideModalEmp.monthly_salary || 0) > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 text-[10px] text-amber-700 hover:text-amber-900 px-1.5"
                      onClick={() => {
                        const autoR = Math.round(Number(overrideModalEmp.monthly_salary || 0) / (26 * 9));
                        handleOverrideRateOrHoursChange("overtime_rate", autoR);
                      }}
                    >
                      Auto (₹{Math.round(Number(overrideModalEmp.monthly_salary || 0) / (26 * 9))}/h)
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold">Overtime Hours</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      value={overrideForm.overtime_hours === 0 ? "0" : (overrideForm.overtime_hours ?? "")}
                      onChange={(e) => handleOverrideRateOrHoursChange("overtime_hours", e.target.value)}
                      placeholder="0"
                      className="h-8 text-xs bg-white dark:bg-slate-900 font-semibold text-amber-800"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold">Hourly Rate (₹ / hr)</Label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1.5 text-xs text-muted-foreground font-semibold">₹</span>
                      <Input
                        type="number"
                        step="1"
                        min="0"
                        value={overrideForm.overtime_rate === 0 ? "0" : (overrideForm.overtime_rate ?? "")}
                        onChange={(e) => handleOverrideRateOrHoursChange("overtime_rate", e.target.value)}
                        placeholder="e.g. 150"
                        className="pl-6 h-8 text-xs bg-white dark:bg-slate-900 font-semibold text-emerald-700"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick preset rates */}
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] text-muted-foreground">Quick Rates:</span>
                  {[100, 150, 200, 250].map((r) => (
                    <Button
                      key={r}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-5 px-1.5 text-[10px] bg-white dark:bg-slate-900 border-amber-300 text-amber-800 hover:bg-amber-100"
                      onClick={() => handleOverrideRateOrHoursChange("overtime_rate", r)}
                    >
                      ₹{r}/h
                    </Button>
                  ))}
                </div>

                <div className="flex justify-between items-center pt-2 border-t border-amber-200/80 dark:border-amber-900/80 text-xs">
                  <span className="text-muted-foreground font-medium">Calculated Overtime Pay:</span>
                  <span className="font-bold text-sm text-emerald-700 dark:text-emerald-400">
                    +{formatCurrency(overrideForm.overtime, currency)}
                  </span>
                </div>
              </div>

              {/* Checkbox: Save permanently to employee profile */}
              <div className="flex items-center gap-2 p-2 bg-slate-50 dark:bg-slate-900/50 rounded border text-xs">
                <Switch
                  id="save-permanent-ot"
                  checked={saveOtPermanently}
                  onCheckedChange={setSaveOtPermanently}
                />
                <Label htmlFor="save-permanent-ot" className="text-xs cursor-pointer text-slate-700 dark:text-slate-300">
                  Save Overtime Rate permanently in employee's profile
                </Label>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Performance Bonus / Incentive (₹)</Label>
                <Input
                  type="number"
                  value={overrideForm.bonus || ""}
                  onChange={(e) => setOverrideForm({ ...overrideForm, bonus: Number(e.target.value) })}
                  placeholder="0"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Monthly TDS Adjustment (₹)</Label>
                <Input
                  type="number"
                  value={overrideForm.tds || ""}
                  onChange={(e) => setOverrideForm({ ...overrideForm, tds: Number(e.target.value) })}
                  placeholder="0"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Other One-Time Deductions (₹)</Label>
                <Input
                  type="number"
                  value={overrideForm.other_deductions || ""}
                  onChange={(e) => setOverrideForm({ ...overrideForm, other_deductions: Number(e.target.value) })}
                  placeholder="0"
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setOverrideModalOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={saveOverride} className="bg-blue-600 hover:bg-blue-700 text-white">
                Apply Adjustment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Wager Adjustments Modal */}
      {wagerAdjustModalOpen && wagerAdjustEmp && (
        <Dialog open={wagerAdjustModalOpen} onOpenChange={setWagerAdjustModalOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-amber-600" />
                Adjust Wager Rates & Advances: {wagerAdjustEmp.employee_name}
              </DialogTitle>
              <CardDescription>
                Customize {wagerAdjustEmp.wage_type === "daily" ? "daily rate (₹/day)" : "hourly rate (₹/hr)"}, overtime rate, bonuses, and advance deductions.
              </CardDescription>
            </DialogHeader>
            <div className="space-y-3.5 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">
                    {wagerAdjustEmp.wage_type === "daily" ? "Daily Rate (₹ / day)" : "Hourly Rate (₹ / hr)"}
                  </Label>
                  <Input
                    type="number"
                    value={wagerAdjustForm.rate || ""}
                    onChange={(e) => setWagerAdjustForm({ ...wagerAdjustForm, rate: Number(e.target.value) })}
                    className="h-8 text-xs font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Overtime Rate (₹ / hr)</Label>
                  <Input
                    type="number"
                    value={wagerAdjustForm.overtime_rate || ""}
                    onChange={(e) => setWagerAdjustForm({ ...wagerAdjustForm, overtime_rate: Number(e.target.value) })}
                    className="h-8 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Bonus / Food / Site Incentive (₹)</Label>
                <Input
                  type="number"
                  value={wagerAdjustForm.bonus || ""}
                  onChange={(e) => setWagerAdjustForm({ ...wagerAdjustForm, bonus: Number(e.target.value) })}
                  placeholder="0"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-2 p-2.5 rounded-lg border border-rose-200 bg-rose-50/40">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-rose-900">Advance Payment Entries (Multiple)</Label>
                  <span className="text-xs font-bold text-rose-700">
                    Total: {formatCurrency(wagerAdvEntries.reduce((s, e) => s + (Number(e.amount) || 0), 0), currency)}
                  </span>
                </div>
                {wagerAdvEntries.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {wagerAdvEntries.map((entry, idx) => (
                      <div key={entry.id || idx} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border text-[11px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-muted-foreground font-mono">{entry.date}</span>
                          <span className="font-bold text-rose-700">{formatCurrency(entry.amount, currency)}</span>
                          {entry.note && <span className="text-muted-foreground truncate">• {entry.note}</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() => setWagerAdvEntries((prev) => prev.filter((x) => x.id !== entry.id))}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-12 gap-1.5">
                  <Input
                    type="number"
                    placeholder="₹ Amt"
                    className="col-span-3 h-7 text-xs bg-white"
                    value={wagerNewAdvAmount}
                    onChange={(e) => setWagerNewAdvAmount(e.target.value)}
                  />
                  <Input
                    type="date"
                    className="col-span-4 h-7 text-[11px] bg-white"
                    value={wagerNewAdvDate}
                    onChange={(e) => setWagerNewAdvDate(e.target.value)}
                  />
                  <Input
                    placeholder="Note"
                    className="col-span-3 h-7 text-xs bg-white"
                    value={wagerNewAdvNote}
                    onChange={(e) => setWagerNewAdvNote(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="col-span-2 h-7 text-[11px] px-1 bg-rose-600 hover:bg-rose-700 text-white"
                    onClick={() => {
                      const amt = Number(wagerNewAdvAmount);
                      if (!amt || amt <= 0) return;
                      setWagerAdvEntries((prev) => [
                        ...prev,
                        {
                          id: `adv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          amount: amt,
                          date: wagerNewAdvDate || new Date().toISOString().slice(0, 10),
                          note: wagerNewAdvNote.trim() || undefined,
                        },
                      ]);
                      setWagerNewAdvAmount("");
                      setWagerNewAdvNote("");
                    }}
                  >
                    + Add
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Deduction schedule (Full this month vs Monthly divide) can be configured in Salary Structure or Advance Payment.
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Remarks / Notes</Label>
                <Input
                  value={wagerAdjustForm.notes}
                  onChange={(e) => setWagerAdjustForm({ ...wagerAdjustForm, notes: e.target.value })}
                  placeholder="e.g. Paid ₹500 advance on site"
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setWagerAdjustModalOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={saveWagerAdjust} className="bg-amber-600 hover:bg-amber-700 text-white font-semibold">
                Apply Wager Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Dedicated Advance Payment Modal (Multi-Entry + Full / Monthly Divide / Custom Schedule) */}
      {advanceModalOpen && advanceModalEmp && (() => {
        const activeMonthKey = endDate ? endDate.slice(0, 7) : format(new Date(), "yyyy-MM");
        const totalAdv = advanceEntries.reduce((s, e) => s + (Number(e.amount) || 0), 0);
        const effectiveDivMonths = Math.max(1, parseInt(advanceDivideMonthsInput, 10) || advanceDivideMonths || 1);
        const numericCustomSchedule: Record<string, number> = {};
        advanceCustomMonths.forEach((mKey) => {
          const v = Number(advanceCustomSchedule[mKey]);
          if (v > 0) numericCustomSchedule[mKey] = v;
        });
        const thisMonthDed = getMonthlyAdvanceDeduction(
          {
            advance_entries: advanceEntries,
            advance_deduction_mode: advanceMode,
            advance_divide_months: effectiveDivMonths,
            advance_custom_schedule: numericCustomSchedule,
          },
          activeMonthKey
        );
        const scheduledTotal = Object.values(numericCustomSchedule).reduce((s, v) => s + v, 0);
        const remainingUnscheduled = +(totalAdv - scheduledTotal).toFixed(2);

        return (
        <Dialog open={advanceModalOpen} onOpenChange={setAdvanceModalOpen}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-rose-600" />
                Advance Payment: {advanceModalEmp.name}
              </DialogTitle>
              <CardDescription>
                Add multiple advance entries and choose full, equal monthly installments, or custom month-by-month deduction.
              </CardDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {/* Total Summary & Deduction Mode */}
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold text-rose-800 uppercase">Total Advance</div>
                  <div className="text-xl font-black text-rose-700">
                    {formatCurrency(totalAdv, currency)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-semibold text-slate-600 uppercase">
                    {formatMonthKeyLabel(activeMonthKey)} Deduction
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    {formatCurrency(thisMonthDed, currency)}
                  </div>
                </div>
              </div>

              {/* Deduction Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setAdvanceMode("full_this_month")}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    advanceMode === "full_this_month"
                      ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold">Full This Month</div>
                  <div className="text-[10px] text-muted-foreground">100% cut in current month</div>
                </button>
                <button
                  type="button"
                  onClick={() => setAdvanceMode("monthly_divide")}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    advanceMode === "monthly_divide"
                      ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold">Divide Monthly</div>
                  <div className="text-[10px] text-muted-foreground">Equal split across months</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdvanceMode("custom_schedule");
                    if (advanceCustomMonths.length === 0) {
                      setAdvanceCustomMonths(getUpcomingMonthKeys(activeMonthKey, 3));
                    }
                  }}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    advanceMode === "custom_schedule"
                      ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold">Custom Schedule</div>
                  <div className="text-[10px] text-muted-foreground">Set exact ₹ per month</div>
                </button>
              </div>

              {advanceMode === "monthly_divide" && (
                <div className="flex items-center gap-3 p-2.5 rounded-lg bg-blue-50/50 border border-blue-200">
                  <Label className="text-xs font-semibold">Months to Divide:</Label>
                  <Input
                    type="number"
                    min={1}
                    max={60}
                    className="h-8 w-20 text-xs font-bold bg-white"
                    value={advanceDivideMonthsInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "" || /^\d+$/.test(raw)) {
                        setAdvanceDivideMonthsInput(raw);
                        const parsed = parseInt(raw, 10);
                        if (parsed >= 1) {
                          setAdvanceDivideMonths(Math.min(60, parsed));
                        }
                      }
                    }}
                    onBlur={() => {
                      const parsed = parseInt(advanceDivideMonthsInput, 10);
                      const clamped = Math.max(1, Math.min(60, isNaN(parsed) ? 1 : parsed));
                      setAdvanceDivideMonths(clamped);
                      setAdvanceDivideMonthsInput(String(clamped));
                    }}
                  />
                  <span className="text-xs text-blue-700 font-semibold">
                    {formatCurrency(thisMonthDed, currency)} / month
                  </span>
                </div>
              )}

              {advanceMode === "custom_schedule" && (
                <div className="p-3 rounded-lg bg-blue-50/50 border border-blue-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-blue-950">Month-wise Deduction Plan (₹)</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px] px-2 bg-white"
                      onClick={() => {
                        const last = advanceCustomMonths[advanceCustomMonths.length - 1] || activeMonthKey;
                        const nextKey = format(addMonths(parseISO(`${last}-01`), 1), "yyyy-MM");
                        if (!advanceCustomMonths.includes(nextKey)) {
                          setAdvanceCustomMonths((prev) => [...prev, nextKey]);
                        }
                      }}
                    >
                      + Add Next Month
                    </Button>
                  </div>

                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {advanceCustomMonths.map((mKey, idx) => {
                      const isCurrent = mKey === activeMonthKey;
                      const nextKey = format(addMonths(parseISO(`${activeMonthKey}-01`), 1), "yyyy-MM");
                      const isNext = mKey === nextKey;
                      return (
                        <div key={mKey} className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-md border">
                          <div className="flex-1 min-w-0 flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-800">{formatMonthKeyLabel(mKey)}</span>
                            {isCurrent && (
                              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-blue-100 text-blue-700">
                                This Month
                              </Badge>
                            )}
                            {isNext && (
                              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-amber-100 text-amber-800">
                                Next Month
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted-foreground">₹</span>
                            <Input
                              type="number"
                              min={0}
                              placeholder="0"
                              className="h-7 w-28 text-xs font-semibold text-right"
                              value={advanceCustomSchedule[mKey] ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAdvanceCustomSchedule((prev) => ({ ...prev, [mKey]: val }));
                              }}
                            />
                          </div>
                          {idx >= 2 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-slate-400 hover:text-red-600 shrink-0"
                              onClick={() => {
                                setAdvanceCustomMonths((prev) => prev.filter((k) => k !== mKey));
                                setAdvanceCustomSchedule((prev) => {
                                  const copy = { ...prev };
                                  delete copy[mKey];
                                  return copy;
                                });
                              }}
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          ) : (
                            <div className="w-6 shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-blue-200/70">
                    <span className="text-slate-600">
                      Scheduled: <strong className="text-slate-900">{formatCurrency(scheduledTotal, currency)}</strong>
                    </span>
                    <span
                      className={
                        remainingUnscheduled < 0
                          ? "font-semibold text-red-600"
                          : remainingUnscheduled === 0
                          ? "font-semibold text-emerald-700"
                          : "font-semibold text-amber-700"
                      }
                    >
                      {remainingUnscheduled < 0
                        ? `Exceeds by ${formatCurrency(Math.abs(remainingUnscheduled), currency)}`
                        : remainingUnscheduled === 0
                        ? "Fully scheduled"
                        : `Remaining: ${formatCurrency(remainingUnscheduled, currency)}`}
                    </span>
                  </div>
                </div>
              )}

              {/* Advance Entries List */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Advance Entries ({advanceEntries.length})</Label>
                {advanceEntries.length === 0 ? (
                  <div className="text-xs text-muted-foreground py-3 text-center border rounded-lg border-dashed">
                    No advance entries added yet. Add an entry below.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {advanceEntries.map((entry, idx) => (
                      <div key={entry.id || idx} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-muted-foreground shrink-0">{entry.date}</span>
                          <span className="font-bold text-rose-700 shrink-0">{formatCurrency(entry.amount, currency)}</span>
                          {entry.note && <span className="text-muted-foreground truncate">• {entry.note}</span>}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-slate-400 hover:text-red-600 shrink-0"
                          onClick={() => setAdvanceEntries((prev) => prev.filter((x) => x.id !== entry.id))}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Add New Entry Form */}
              <div className="grid grid-cols-12 gap-2 pt-1 border-t">
                <div className="col-span-3">
                  <Input
                    type="number"
                    placeholder="Amount ₹"
                    className="h-8 text-xs"
                    value={newAdvAmount}
                    onChange={(e) => setNewAdvAmount(e.target.value)}
                  />
                </div>
                <div className="col-span-4">
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={newAdvDate}
                    onChange={(e) => setNewAdvDate(e.target.value)}
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    placeholder="Note"
                    className="h-8 text-xs"
                    value={newAdvNote}
                    onChange={(e) => setNewAdvNote(e.target.value)}
                  />
                </div>
                <div className="col-span-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAddAdvanceEntryModal}
                    className="h-8 w-full text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                  >
                    + Add
                  </Button>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setAdvanceModalOpen(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={saveAdvanceModal}
                disabled={savingAdvance}
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                {savingAdvance ? "Saving..." : "Save Advance Payment"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        );
      })()}

      {/* Wager Punch Editor & Time Logs Modal */}
      {wagerPunchModalOpen && selectedWagerForPunches && (
        <Dialog open={wagerPunchModalOpen} onOpenChange={setWagerPunchModalOpen}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-blue-600" />
                Time Logs & Manual Punches: {selectedWagerForPunches.employee_name}
              </DialogTitle>
              <CardDescription>
                View, set, or adjust exact clock-in and clock-out times for each day in this pay cycle ({startDate} to {endDate}).
              </CardDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              
              {/* If actively editing a day punch */}
              {editingDayDate && (
                <div className="p-4 bg-blue-50/80 border border-blue-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-blue-900">
                      Edit Punch for {format(parseISO(editingDayDate), "EEEE, dd MMMM yyyy")}
                    </span>
                    <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setEditingDayDate(null)}>
                      Cancel
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Status</Label>
                      <select
                        value={editingDayStatus}
                        onChange={(e) => setEditingDayStatus(e.target.value)}
                        className="w-full h-8 text-xs border rounded px-2 bg-white"
                      >
                        <option value="present">Present (Full Day)</option>
                        <option value="half_day">Half Day</option>
                        <option value="absent">Absent</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs">Clock In Time</Label>
                      <Input
                        type="time"
                        value={editingDayIn}
                        onChange={(e) => setEditingDayIn(e.target.value)}
                        className="h-8 text-xs bg-white font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs">Clock Out Time</Label>
                      <Input
                        type="time"
                        value={editingDayOut}
                        onChange={(e) => setEditingDayOut(e.target.value)}
                        className="h-8 text-xs bg-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button size="sm" onClick={handleSaveDayPunch} disabled={savingDayPunch} className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white">
                      {savingDayPunch ? "Saving..." : "Save Daily Punch"}
                    </Button>
                  </div>
                </div>
              )}

              {/* Day Records Table */}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Clock In</TableHead>
                    <TableHead>Clock Out</TableHead>
                    <TableHead className="text-right">Worked</TableHead>
                    <TableHead className="text-right">OT</TableHead>
                    <TableHead className="text-right font-bold">Day Wage</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedWagerForPunches.day_records.map((d: WagerDayRecord) => {
                    const isPresent = d.status === "present" || d.status === "late" || d.status === "half_day" || d.hours_worked > 0;
                    return (
                      <TableRow key={d.date} className={isPresent ? "hover:bg-slate-50" : "opacity-60 bg-slate-50/40"}>
                        <TableCell className="font-medium text-xs">
                          {format(parseISO(d.date), "dd MMM")} ({d.day_name})
                        </TableCell>

                        <TableCell>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            d.status === "present" ? "bg-emerald-100 text-emerald-800" :
                            d.status === "half_day" ? "bg-orange-100 text-orange-800" :
                            d.status === "late" ? "bg-amber-100 text-amber-800" :
                            "bg-slate-100 text-slate-500"
                          }`}>
                            {d.status}
                          </span>
                        </TableCell>

                        <TableCell className="font-mono text-xs">
                          {safeFormatTime(d.clock_in)}
                        </TableCell>

                        <TableCell className="font-mono text-xs">
                          {safeFormatTime(d.clock_out)}
                        </TableCell>

                        <TableCell className="text-right font-semibold text-xs">
                          {d.hours_worked > 0 ? `${d.hours_worked}h` : "-"}
                        </TableCell>

                        <TableCell className="text-right text-xs">
                          {d.overtime_hours > 0 ? (
                            <span className="text-amber-700 font-bold">+{d.overtime_hours}h</span>
                          ) : (
                            "-"
                          )}
                        </TableCell>

                        <TableCell className="text-right font-bold text-xs">
                          {d.day_amount > 0 ? formatCurrency(d.day_amount, currency) : "-"}
                        </TableCell>

                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 text-[11px] px-2 text-blue-600 hover:text-blue-700"
                            onClick={() => {
                              setEditingDayDate(d.date);
                              setEditingDayStatus(d.status === "absent" ? "present" : d.status);
                              if (d.clock_in) {
                                setEditingDayIn(toHHmm(d.clock_in, "09:00"));
                              } else {
                                setEditingDayIn("09:00");
                              }
                              if (d.clock_out) {
                                setEditingDayOut(toHHmm(d.clock_out, "18:00"));
                              } else {
                                setEditingDayOut("18:00");
                              }
                            }}
                          >
                            <Edit3 className="w-3 h-3 mr-1" />
                            {isPresent ? "Edit" : "Set"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <DialogFooter>
              <Button size="sm" onClick={() => setWagerPunchModalOpen(false)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Wager Payment Voucher / Slip Modal */}
      {wagerSlipModalOpen && selectedWagerSlip && (
        <WagerSlipModal
          slip={selectedWagerSlip}
          org={org}
          currency={currency}
          onClose={() => setWagerSlipModalOpen(false)}
        />
      )}

      {/* Export Monthly Salary & Attendance Excel Modal */}
      <Dialog open={exportModalOpen} onOpenChange={setExportModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              Export Salary &amp; Attendance Sheet
            </DialogTitle>
            <DDesc>
              Download an Excel (.xlsx) workbook with each employee&apos;s salary calculation plus Present, Half Day, Leave (with leave types), and Absent day counts.
            </DDesc>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-2 p-1 bg-muted rounded-lg">
              <button
                type="button"
                onClick={() => setExportPeriodMode("month")}
                className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
                  exportPeriodMode === "month"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Select Month
              </button>
              <button
                type="button"
                onClick={() => setExportPeriodMode("custom")}
                className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
                  exportPeriodMode === "custom"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Custom Date Range
              </button>
            </div>

            {exportPeriodMode === "month" ? (
              <div className="space-y-2">
                <Label htmlFor="export-salary-month">Select Month to Export</Label>
                <Input
                  id="export-salary-month"
                  type="month"
                  value={exportMonth}
                  onChange={(e) => setExportMonth(e.target.value)}
                />
                {exportMonth && (
                  <p className="text-xs text-muted-foreground">
                    Exports{" "}
                    <span className="font-semibold text-foreground">
                      {format(parseISO(`${exportMonth}-01`), "MMMM yyyy")}
                    </span>{" "}
                    ({format(startOfMonth(parseISO(`${exportMonth}-01`)), "dd MMM yyyy")} to{" "}
                    {format(endOfMonth(parseISO(`${exportMonth}-01`)), "dd MMM yyyy")})
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="export-start-date">From Date</Label>
                  <Input
                    id="export-start-date"
                    type="date"
                    value={exportStartDate}
                    onChange={(e) => setExportStartDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="export-end-date">To Date</Label>
                  <Input
                    id="export-end-date"
                    type="date"
                    value={exportEndDate}
                    onChange={(e) => setExportEndDate(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Included in Excel (.xlsx):</p>
              <p>• Sheet 1 (Salary &amp; Attendance): Present, Half Day, Leave Days, Leave Details, Holidays/Offs, Absent Days, Payable/LOP Days, CTC, Overtime, Earned Gross, Deductions &amp; Net Pay</p>
              <p>• Sheet 2 (Leave Details): Employee-wise leave types, dates, days, status &amp; reasons</p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setExportModalOpen(false)} disabled={exportingExcel}>
              Cancel
            </Button>
            <Button
              onClick={handleExportSalaryExcel}
              disabled={exportingExcel}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Download className="w-4 h-4" />
              {exportingExcel ? "Exporting..." : "Download Excel"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
