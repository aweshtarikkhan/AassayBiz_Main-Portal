import React, { useState, useEffect } from "react";
import { addMonths, format, parseISO } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";
import {
  SalaryStructure,
  AdvancePaymentEntry,
  DEFAULT_SALARY_STRUCTURE,
  generateStandardIndianSalaryStructure,
  parseEmployeeSalaryStructure,
  getTotalAdvanceAmount,
  getMonthlyAdvanceDeduction,
  getUpcomingMonthKeys,
  formatMonthKeyLabel,
} from "@/lib/salary-calculator";
import { Calculator, Sparkles, CheckCircle2, IndianRupee, ShieldCheck, Wallet, Clock, PenLine, Trash2, Plus } from "lucide-react";
import { PayrollSignatureDialog } from "./PayrollSignatureDialog";

interface SalaryStructureDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: any;
  currency?: string;
  onSaved?: () => void;
}

export function SalaryStructureDialog({
  open,
  onOpenChange,
  employee,
  currency = "INR",
  onSaved,
}: SalaryStructureDialogProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [sigDialogOpen, setSigDialogOpen] = useState(false);
  const [form, setForm] = useState<SalaryStructure>(DEFAULT_SALARY_STRUCTURE);
  const [wagerRate, setWagerRate] = useState<number>(0);
  const [includeHolidaysInPay, setIncludeHolidaysInPay] = useState<boolean>(false);
  const [newAdvAmount, setNewAdvAmount] = useState<string>("");
  const [newAdvDate, setNewAdvDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [newAdvNote, setNewAdvNote] = useState<string>("");
  const [divideMonthsInput, setDivideMonthsInput] = useState<string>("2");
  const [customScheduleMonths, setCustomScheduleMonths] = useState<string[]>([]);
  const [customScheduleInputs, setCustomScheduleInputs] = useState<Record<string, string>>({});
  const isWager = employee?.wage_type === "daily" || employee?.wage_type === "hourly";
  const isDailyWager = employee?.wage_type === "daily";

  useEffect(() => {
    if (open && employee) {
      const parsed = parseEmployeeSalaryStructure(employee);
      if (employee.wage_type === "daily" || employee.wage_type === "hourly") {
        const initialRate =
          employee.wage_type === "daily"
            ? Number(employee.daily_rate ?? parsed.daily_rate ?? (employee.monthly_salary ? +(employee.monthly_salary / 26).toFixed(2) : 0))
            : Number(employee.hourly_rate ?? parsed.hourly_rate ?? 0);
        setWagerRate(initialRate);
        setIncludeHolidaysInPay(!!parsed.include_holidays_in_pay);
        setForm({
          ...parsed,
          daily_rate: employee.wage_type === "daily" ? initialRate : Number(employee.daily_rate ?? parsed.daily_rate ?? 0),
          hourly_rate: employee.wage_type === "hourly" ? initialRate : Number(employee.hourly_rate ?? parsed.hourly_rate ?? 0),
          include_holidays_in_pay: !!parsed.include_holidays_in_pay,
          pf_applicable: false,
          esic_applicable: false,
          pt_applicable: false,
          tds_amount: 0,
          loan_emi: 0,
          other_deductions: 0,
        });
      } else {
        setForm(parsed);
      }
      const divMonths = Math.max(1, Number(parsed.advance_divide_months) || 2);
      setDivideMonthsInput(String(divMonths));
      const baseMonth = format(new Date(), "yyyy-MM");
      const defaultMonths = getUpcomingMonthKeys(baseMonth, 3);
      const savedSched =
        parsed.advance_custom_schedule && typeof parsed.advance_custom_schedule === "object"
          ? parsed.advance_custom_schedule
          : {};
      const mergedMonths = Array.from(
        new Set([...defaultMonths, ...Object.keys(savedSched).filter((k) => /^\d{4}-\d{2}$/.test(k))])
      ).sort();
      setCustomScheduleMonths(mergedMonths);
      const schedInputs: Record<string, string> = {};
      mergedMonths.forEach((m) => {
        const val = Number(savedSched[m]);
        schedInputs[m] = val > 0 ? String(val) : "";
      });
      setCustomScheduleInputs(schedInputs);
    }
  }, [open, employee]);

  const handleApplyStandard = (grossVal?: number) => {
    const g = grossVal !== undefined ? grossVal : form.monthly_gross;
    const std = generateStandardIndianSalaryStructure(g, {
      pf_applicable: form.pf_applicable,
      pf_capped: form.pf_capped,
      esic_applicable: g <= 21000,
      pt_applicable: form.pt_applicable,
      pt_amount: form.pt_amount || 200,
      payment_mode: form.payment_mode,
    });
    setForm(std);
    toast({
      title: "Standard Indian Structure Applied",
      description: `Basic (50%), HRA (20%), Standard Allowances, PF & PT calculated for ${formatCurrency(g, currency)}.`,
    });
  };

  const handleGrossChange = (val: number) => {
    const g = Math.max(0, val);
    setForm((prev) => {
      // Auto adjust Basic & HRA if standard percentages are kept
      const basic = +(g * 0.50).toFixed(2);
      const hra = +(g * 0.20).toFixed(2);
      const sum = basic + hra + prev.da + prev.conveyance + prev.medical + prev.food_allowance + prev.performance_bonus + prev.other_allowances;
      const special = Math.max(0, +(g - sum).toFixed(2));
      return {
        ...prev,
        monthly_gross: g,
        basic,
        hra,
        special_allowance: special,
        esic_applicable: g <= 21000,
      };
    });
  };

  const handleFieldChange = (field: keyof SalaryStructure, val: any) => {
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      if (field !== 'special_allowance' && field !== 'monthly_gross') {
        // Auto-recalculate special allowance as balancing amount
        const sum = Number(next.basic || 0) +
          Number(next.hra || 0) +
          Number(next.da || 0) +
          Number(next.conveyance || 0) +
          Number(next.medical || 0) +
          Number(next.food_allowance || 0) +
          Number(next.performance_bonus || 0) +
          Number(next.other_allowances || 0);
        next.special_allowance = Math.max(0, +(next.monthly_gross - sum).toFixed(2));
      }
      return next;
    });
  };

  // Preview computations
  const totalEarnings = +(
    Number(form.basic || 0) +
    Number(form.hra || 0) +
    Number(form.da || 0) +
    Number(form.conveyance || 0) +
    Number(form.medical || 0) +
    Number(form.special_allowance || 0) +
    Number(form.food_allowance || 0) +
    Number(form.performance_bonus || 0) +
    Number(form.other_allowances || 0)
  ).toFixed(2);

  let estPf = 0;
  const pfRate = (Number(form.pf_percent) || 12) / 100;
  if (!isWager && form.pf_applicable) {
    const pfBase = Number(form.basic || 0) + Number(form.da || 0);
    estPf = form.pf_capped ? +(Math.min(pfBase, 15000) * pfRate).toFixed(2) : +(pfBase * pfRate).toFixed(2);
  }

  let estEsic = 0;
  const esicRate = (Number(form.esic_percent) || 0.75) / 100;
  if (!isWager && form.esic_applicable && (form.esic_custom_limit ? true : form.monthly_gross <= 21000)) {
    estEsic = +(totalEarnings * esicRate).toFixed(2);
  }

  const estPt = !isWager && form.pt_applicable ? Number(form.pt_amount || 200) : 0;
  const estTds = isWager ? 0 : Number(form.tds_amount || 0);
  const estLoan = isWager ? 0 : Number(form.loan_emi || 0);
  const estOtherDed = isWager ? 0 : Number(form.other_deductions || 0);
  const totalAdvanceAmount = getTotalAdvanceAmount(form);
  const estAdvanceDed = getMonthlyAdvanceDeduction(form);

  const totalDeductions = +(estPf + estEsic + estPt + estTds + estLoan + estOtherDed + estAdvanceDed).toFixed(2);
  const netTakeHome = Math.max(0, +(totalEarnings - totalDeductions).toFixed(2));

  const handleAddAdvanceEntry = () => {
    const amt = Number(newAdvAmount);
    if (!amt || amt <= 0) {
      toast({ title: "Enter valid advance amount", variant: "destructive" });
      return;
    }
    const entry: AdvancePaymentEntry = {
      id: `adv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      amount: amt,
      date: newAdvDate || new Date().toISOString().slice(0, 10),
      note: newAdvNote.trim() || undefined,
    };
    setForm((prev) => ({
      ...prev,
      advance_entries: [...(Array.isArray(prev.advance_entries) ? prev.advance_entries : []), entry],
    }));
    setNewAdvAmount("");
    setNewAdvNote("");
  };

  const handleRemoveAdvanceEntry = (entryId: string) => {
    setForm((prev) => ({
      ...prev,
      advance_entries: (Array.isArray(prev.advance_entries) ? prev.advance_entries : []).filter((e) => e.id !== entryId),
    }));
  };

  const handleSave = async () => {
    if (!employee?.id) return;
    setLoading(true);
    try {
      const computedMonthlyForWager = isDailyWager
        ? +(Number(wagerRate || 0) * 26).toFixed(2)
        : +(Number(wagerRate || 0) * 208).toFixed(2);

      const parsedDivMonths = Math.max(1, Math.min(60, parseInt(divideMonthsInput, 10) || form.advance_divide_months || 1));
      const cleanCustomSchedule: Record<string, number> = {};
      customScheduleMonths.forEach((mKey) => {
        const amt = Number(customScheduleInputs[mKey]);
        if (amt > 0) cleanCustomSchedule[mKey] = +amt.toFixed(2);
      });

      const payloadStruct = isWager
        ? {
            ...form,
            daily_rate: isDailyWager ? Number(wagerRate || 0) : Number(employee.daily_rate || form.daily_rate || 0),
            hourly_rate: !isDailyWager ? Number(wagerRate || 0) : Number(employee.hourly_rate || form.hourly_rate || 0),
            include_holidays_in_pay: includeHolidaysInPay,
            pf_applicable: false,
            esic_applicable: false,
            pt_applicable: false,
            tds_amount: 0,
            loan_emi: 0,
            other_deductions: 0,
            advance_entries: Array.isArray(form.advance_entries) ? form.advance_entries : [],
            advance_deduction_mode: form.advance_deduction_mode || "full_this_month",
            advance_divide_months: parsedDivMonths,
            advance_custom_schedule: cleanCustomSchedule,
          }
        : {
            ...form,
            advance_divide_months: parsedDivMonths,
            advance_custom_schedule: cleanCustomSchedule,
          };

      const updatePayload: any = {
        basic_percent: form.basic_percent || 50,
        hra_percent: form.hra_percent || 20,
        pf_applicable: isWager ? false : form.pf_applicable,
        esic_applicable: isWager ? false : form.esic_applicable,
        salary_structure: payloadStruct,
      };

      if (isWager) {
        if (isDailyWager) {
          updatePayload.daily_rate = Number(wagerRate || 0);
        } else {
          updatePayload.hourly_rate = Number(wagerRate || 0);
        }
        updatePayload.monthly_salary = computedMonthlyForWager;
      } else {
        updatePayload.monthly_salary = form.monthly_gross;
      }

      const { error } = await (supabase as any)
        .from("employees")
        .update(updatePayload)
        .eq("id", employee.id);

      if (error) throw error;

      toast({
        title: "Salary Structure Saved",
        description: `Updated salary & benefits structure for ${employee.name}.`,
      });

      onOpenChange(false);
      if (onSaved) onSaved();
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-lg">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold">
                  {isWager ? (isDailyWager ? "Daily Wager Salary & Overtime Config" : "Hourly Wager Salary & Overtime Config") : "Employee Salary & Benefits Structure"}
                </DialogTitle>
                <DialogDescription>
                  {isWager
                    ? <>Configure wage rate, holiday pay &amp; overtime rate for <strong className="text-foreground">{employee?.name}</strong> {employee?.employee_code && `(${employee.employee_code})`}</>
                    : <>Configure earnings, allowances, benefits &amp; statutory deductions for <strong className="text-foreground">{employee?.name}</strong> {employee?.employee_code && `(${employee.employee_code})`}</>}
                </DialogDescription>
              </div>
            </div>
            {!isWager && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-blue-300 text-blue-700 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950 dark:border-blue-800 dark:text-blue-300"
                onClick={() => handleApplyStandard()}
              >
                <Sparkles className="w-4 h-4 mr-1.5 text-blue-600" />
                Auto-Standard Preset (50:20)
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 py-2">
          {/* Main Controls - 2 Cols */}
          <div className="lg:col-span-2 space-y-4">
            
            {/* Top Base Input: Daily/Hourly Rate for Wagers OR Monthly Gross for Monthly Staff */}
            {isWager ? (
              <div className="p-4 bg-amber-50/70 dark:bg-amber-950/25 rounded-xl border border-amber-200 dark:border-amber-900 flex flex-col sm:flex-row gap-4 sm:items-center justify-between">
                <div className="space-y-1">
                  <Label htmlFor="wager-rate-input" className="font-bold text-base flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                    <IndianRupee className="w-4 h-4 text-amber-600" />
                    {isDailyWager ? "Daily Wage Rate (₹ / day)" : "Hourly Wage Rate (₹ / hr)"}
                  </Label>
                  <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                    Synced with Employee Profile — changing here updates the Employee page too.
                  </p>
                </div>
                <div className="relative w-full sm:w-56">
                  <span className="absolute left-3 top-2.5 text-muted-foreground font-semibold">₹</span>
                  <Input
                    id="wager-rate-input"
                    type="number"
                    min="0"
                    step="0.01"
                    className="pl-8 text-lg font-bold bg-white dark:bg-slate-900"
                    value={wagerRate || ""}
                    onChange={(e) => setWagerRate(Number(e.target.value))}
                    placeholder={isDailyWager ? "e.g. 500" : "e.g. 75"}
                  />
                </div>
              </div>
            ) : (
              <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-4 sm:items-center justify-between">
                <div className="space-y-1">
                  <Label htmlFor="gross-input" className="font-bold text-base flex items-center gap-1.5">
                    <IndianRupee className="w-4 h-4 text-emerald-600" />
                    Monthly Gross Salary (CTC)
                  </Label>
                  <p className="text-xs text-muted-foreground">Fixed monthly cost-to-company before deductions</p>
                </div>
                <div className="relative w-full sm:w-56">
                  <span className="absolute left-3 top-2.5 text-muted-foreground font-semibold">₹</span>
                  <Input
                    id="gross-input"
                    type="number"
                    min="0"
                    step="500"
                    className="pl-8 text-lg font-bold"
                    value={form.monthly_gross || ""}
                    onChange={(e) => handleGrossChange(Number(e.target.value))}
                    placeholder="e.g. 50000"
                  />
                </div>
              </div>
            )}

            <Tabs defaultValue="earnings" className="w-full">
              <TabsList className="grid grid-cols-3 w-full">
                <TabsTrigger value="earnings" className="flex items-center gap-1.5 text-xs">
                  <Wallet className="w-3.5 h-3.5" />
                  Earnings
                </TabsTrigger>
                <TabsTrigger value="deductions" className="flex items-center gap-1.5 text-xs">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Deductions
                </TabsTrigger>
                <TabsTrigger value="signature" className="flex items-center gap-1.5 text-xs">
                  <PenLine className="w-3.5 h-3.5" />
                  Signature
                  {form.signature_url && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>}
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: Earnings & Allowances (or Wager Paid Days, Overtime & Holiday Config) */}
              <TabsContent value="earnings" className="space-y-4 pt-2">
                {isWager ? (
                  <div className="space-y-4">
                    {/* Include Holidays in Total Paid Days */}
                    <div className="p-4 rounded-xl border bg-card flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <Label htmlFor="wager-include-holidays" className="font-semibold text-sm cursor-pointer">
                          Include Company Holidays in Total Paid Days
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          When enabled, company holidays &amp; weekly offs are added to paid days for daily wage salary calculation. When off, only worked days are paid.
                        </p>
                      </div>
                      <Switch
                        id="wager-include-holidays"
                        checked={includeHolidaysInPay}
                        onCheckedChange={setIncludeHolidaysInPay}
                      />
                    </div>

                    {/* Overtime Rate Configuration */}
                    <div className="p-4 rounded-xl border bg-card space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="font-semibold text-sm flex items-center gap-1.5">
                            <Clock className="w-4 h-4 text-amber-600" />
                            Overtime Rate (₹ / hour)
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Extra hours worked beyond standard shift are auto-calculated from Attendance Portal login &amp; logout.
                          </p>
                        </div>
                        {isDailyWager && wagerRate > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => {
                              const shiftHrs = Number(form.standard_shift_hours || 9);
                              handleFieldChange("overtime_rate_per_hour", +(wagerRate / shiftHrs).toFixed(2));
                            }}
                          >
                            Auto ({formatCurrency(+(wagerRate / (Number(form.standard_shift_hours || 9))).toFixed(2), currency)}/h)
                          </Button>
                        )}
                      </div>
                      <div className="relative w-full sm:w-56">
                        <span className="absolute left-3 top-2 text-xs text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          className="pl-7 h-9 text-sm font-semibold"
                          value={form.overtime_rate_per_hour || ""}
                          onChange={(e) => handleFieldChange("overtime_rate_per_hour", Number(e.target.value))}
                          placeholder="e.g. 60"
                        />
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/60 dark:bg-blue-950/30 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                      <p className="font-semibold">Automatic Overtime &amp; Zero Default Deductions</p>
                      <p className="text-blue-800/90 dark:text-blue-300/90">
                        • Overtime is automatically calculated from Attendance Portal check-in / check-out logs.<br />
                        • All statutory deductions (PF, ESIC, PT, TDS) remain <strong>₹0</strong> by default for daily/hourly wagers.
                      </p>
                    </div>
                  </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Basic Salary */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">Basic Salary</Label>
                      <span className="text-[10px] text-muted-foreground">50% of CTC</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm"
                        value={form.basic || ""}
                        onChange={(e) => handleFieldChange("basic", Number(e.target.value))}
                      />
                    </div>
                  </div>

                  {/* HRA */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">HRA (House Rent Allowance)</Label>
                      <span className="text-[10px] text-muted-foreground">20% of CTC (40% Basic)</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm"
                        value={form.hra || ""}
                        onChange={(e) => handleFieldChange("hra", Number(e.target.value))}
                      />
                    </div>
                  </div>

                  {/* Dearness Allowance (DA) */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">Dearness Allowance (DA)</Label>
                      <span className="text-[10px] text-muted-foreground">Cost of living</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm"
                        value={form.da || ""}
                        onChange={(e) => handleFieldChange("da", Number(e.target.value))}
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {/* Conveyance Allowance */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">Conveyance Allowance</Label>
                      <span className="text-[10px] text-muted-foreground">Transport support</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm"
                        value={form.conveyance || ""}
                        onChange={(e) => handleFieldChange("conveyance", Number(e.target.value))}
                        placeholder="1600"
                      />
                    </div>
                  </div>

                  {/* Medical Allowance */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">Medical Allowance</Label>
                      <span className="text-[10px] text-muted-foreground">Health benefit</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm"
                        value={form.medical || ""}
                        onChange={(e) => handleFieldChange("medical", Number(e.target.value))}
                        placeholder="1250"
                      />
                    </div>
                  </div>

                  {/* Special Allowance */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card border-blue-200 dark:border-blue-900 bg-blue-50/20">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs text-blue-700 dark:text-blue-300">Special Allowance</Label>
                      <span className="text-[10px] text-blue-600 font-medium">Balancing component</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm font-medium"
                        value={form.special_allowance || ""}
                        onChange={(e) => handleFieldChange("special_allowance", Number(e.target.value))}
                      />
                    </div>
                  </div>

                  {/* Food / Meal Coupons */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">Food / Meal Allowance</Label>
                      <span className="text-[10px] text-muted-foreground">Optional perk</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm"
                        value={form.food_allowance || ""}
                        onChange={(e) => handleFieldChange("food_allowance", Number(e.target.value))}
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {/* Performance Bonus / Regular Incentive */}
                  <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">Regular Monthly Bonus</Label>
                      <span className="text-[10px] text-muted-foreground">Performance incentive</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                      <Input
                        type="number"
                        className="pl-7 h-9 text-sm"
                        value={form.performance_bonus || ""}
                        onChange={(e) => handleFieldChange("performance_bonus", Number(e.target.value))}
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {/* Other Allowances */}
                  <div className="p-3 rounded-lg border bg-card col-span-1 sm:col-span-2 space-y-2">
                    <div className="flex justify-between items-center">
                      <Label className="font-semibold text-xs">Other Custom Allowances & Benefits</Label>
                      <span className="text-[10px] text-muted-foreground">Custom name & amount</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Allowance Name / Purpose</Label>
                        <Input
                          type="text"
                          className="h-9 text-sm"
                          value={form.other_allowances_label || ""}
                          onChange={(e) => handleFieldChange("other_allowances_label", e.target.value)}
                          placeholder="e.g. Internet, Travel, Fuel, Phone"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Monthly Amount (₹)</Label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                          <Input
                            type="number"
                            className="pl-7 h-9 text-sm"
                            value={form.other_allowances || ""}
                            onChange={(e) => handleFieldChange("other_allowances", Number(e.target.value))}
                            placeholder="0"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Overtime & Shift Timing Settings */}
                  <div className="space-y-2.5 p-3.5 rounded-lg border bg-amber-50/40 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900 col-span-1 sm:col-span-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 font-bold text-xs text-amber-900 dark:text-amber-300">
                          <Clock className="w-3.5 h-3.5 text-amber-600" />
                          Overtime Pay Configuration (Automatic Timing Detection)
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Auto-calculated when employee logs in beyond standard shift hours (e.g. &gt; 9 hours / day)
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs bg-white dark:bg-slate-900 border-amber-300 text-amber-800 dark:text-amber-300"
                        onClick={() => {
                          const stdH = Number(form.standard_shift_hours || 9);
                          const autoRate = Math.round(Number(form.monthly_gross || 0) / (26 * stdH));
                          handleFieldChange("overtime_rate_per_hour", autoRate);
                          toast({ title: "Overtime Rate Auto-Calculated", description: `Set to ₹${autoRate}/hr based on CTC.` });
                        }}
                      >
                        Auto-Calculate Rate
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Standard Work Hours / Day</Label>
                        <Input
                          type="number"
                          step="0.5"
                          min="1"
                          max="24"
                          className="h-8 text-xs bg-white dark:bg-slate-900"
                          value={form.standard_shift_hours || 9}
                          onChange={(e) => handleFieldChange("standard_shift_hours", Number(e.target.value))}
                          placeholder="9"
                        />
                        <span className="text-[10px] text-muted-foreground">Extra hours above this threshold count as Overtime</span>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Overtime Rate (₹ / Hour)</Label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-1.5 text-xs text-muted-foreground">₹</span>
                          <Input
                            type="number"
                            step="5"
                            className="pl-7 h-8 text-xs bg-white dark:bg-slate-900 font-semibold text-emerald-700"
                            value={form.overtime_rate_per_hour || ""}
                            onChange={(e) => handleFieldChange("overtime_rate_per_hour", Number(e.target.value))}
                            placeholder="e.g. 150 or 200"
                          />
                        </div>
                        <span className="text-[10px] text-muted-foreground">Hourly price added to employee's monthly payout</span>
                      </div>
                    </div>
                  </div>

                </div>
                )}
              </TabsContent>

              {/* TAB 2: Deductions & Statutory */}
              <TabsContent value="deductions" className="space-y-4 pt-2">
                {isWager ? (
                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-900 text-sm text-amber-900 dark:text-amber-200 space-y-1">
                    <p className="font-semibold">No Deductions Applicable for Daily / Hourly Wagers</p>
                    <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                      PF, ESIC, Professional Tax (PT), TDS, and statutory deductions are automatically disabled for daily and hourly wage staff.
                    </p>
                  </div>
                ) : (
                <div className="space-y-3">
                  
                  {/* PF Rule */}
                  <div className="p-3.5 rounded-lg border bg-card space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Label className="font-semibold text-sm">Provident Fund (EPF - Employee Contribution)</Label>
                          {form.pf_applicable && (
                            <Badge variant="outline" className="text-emerald-700 bg-emerald-50 border-emerald-200 text-[10px]">
                              {form.pf_percent || 12}% on Basic
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Statutory retirement contribution. Default 12% with optional ₹15,000 ceiling.
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Switch
                          checked={form.pf_applicable}
                          onCheckedChange={(c) => handleFieldChange("pf_applicable", c)}
                        />
                      </div>
                    </div>

                    {form.pf_applicable && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold">PF Percentage (%)</Label>
                          <div className="relative">
                            <Input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              className="h-8 text-xs font-semibold"
                              value={form.pf_percent !== undefined ? form.pf_percent : 12}
                              onChange={(e) => handleFieldChange("pf_percent", Number(e.target.value))}
                              placeholder="12"
                            />
                            <span className="absolute right-2.5 top-1.5 text-xs text-muted-foreground">%</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground">Default 12% on (Basic + DA)</span>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs font-semibold">Statutory Wage Cap</Label>
                          <div className="flex items-center justify-between p-1.5 px-2.5 bg-slate-50 dark:bg-slate-900 rounded border h-8">
                            <span className="text-xs text-muted-foreground">Cap at ₹15,000 / mo</span>
                            <Switch
                              id="pf-cap"
                              checked={form.pf_capped}
                              onCheckedChange={(c) => handleFieldChange("pf_capped", c)}
                            />
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {form.pf_capped ? `Max deduction ₹${Math.round(15000 * ((form.pf_percent || 12) / 100))}/mo` : "Calculated on actual basic"}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ESIC Rule */}
                  <div className="p-3.5 rounded-lg border bg-card space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Label className="font-semibold text-sm">Employee State Insurance (ESIC)</Label>
                          {form.esic_applicable && (
                            <Badge variant="outline" className="text-blue-700 bg-blue-50 border-blue-200 text-[10px]">
                              {form.esic_percent || 0.75}% on Gross
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Medical insurance for monthly wages up to ₹21,000 (default 0.75%).
                        </p>
                      </div>
                      <Switch
                        checked={form.esic_applicable}
                        onCheckedChange={(c) => handleFieldChange("esic_applicable", c)}
                      />
                    </div>

                    {form.esic_applicable && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold">ESIC Percentage (%)</Label>
                          <div className="relative">
                            <Input
                              type="number"
                              step="0.05"
                              min="0"
                              max="100"
                              className="h-8 text-xs font-semibold"
                              value={form.esic_percent !== undefined ? form.esic_percent : 0.75}
                              onChange={(e) => handleFieldChange("esic_percent", Number(e.target.value))}
                              placeholder="0.75"
                            />
                            <span className="absolute right-2.5 top-1.5 text-xs text-muted-foreground">%</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground">Statutory standard: 0.75%</span>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs font-semibold">Wage Limit Check</Label>
                          <div className="flex items-center justify-between p-1.5 px-2.5 bg-slate-50 dark:bg-slate-900 rounded border h-8">
                            <span className="text-xs text-muted-foreground">Apply to all (Ignore ₹21k limit)</span>
                            <Switch
                              id="esic-limit"
                              checked={!!form.esic_custom_limit}
                              onCheckedChange={(c) => handleFieldChange("esic_custom_limit", c)}
                            />
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {form.monthly_gross > 21000 && !form.esic_custom_limit ? "Exempt (> ₹21,000)" : "Eligible for deduction"}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Professional Tax (PT) */}
                  <div className="p-3.5 rounded-lg border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <Label className="font-semibold text-sm">Professional Tax (PT)</Label>
                      <p className="text-xs text-muted-foreground">State statutory tax (Typically ₹200/mo or custom state slab).</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {form.pt_applicable && (
                        <div className="relative w-28">
                          <span className="absolute left-2 top-1.5 text-xs text-muted-foreground">₹</span>
                          <Input
                            type="number"
                            className="pl-6 h-8 text-xs font-semibold"
                            value={form.pt_amount}
                            onChange={(e) => handleFieldChange("pt_amount", Number(e.target.value))}
                            placeholder="200"
                          />
                        </div>
                      )}
                      <Switch
                        checked={form.pt_applicable}
                        onCheckedChange={(c) => handleFieldChange("pt_applicable", c)}
                      />
                    </div>
                  </div>

                  {/* TDS & Advance Recovery */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                      <Label className="font-semibold text-xs">Monthly TDS / Income Tax (₹)</Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          className="pl-7 h-9 text-sm"
                          value={form.tds_amount || ""}
                          onChange={(e) => handleFieldChange("tds_amount", Number(e.target.value))}
                          placeholder="0"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 p-3 rounded-lg border bg-card">
                      <Label className="font-semibold text-xs">Loan / Advance EMI (₹)</Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          className="pl-7 h-9 text-sm"
                          value={form.loan_emi || ""}
                          onChange={(e) => handleFieldChange("loan_emi", Number(e.target.value))}
                          placeholder="0"
                        />
                      </div>
                    </div>

                    {/* Other Custom Deductions */}
                    <div className="p-3 rounded-lg border bg-card col-span-1 sm:col-span-2 space-y-2">
                      <div className="flex justify-between items-center">
                        <Label className="font-semibold text-xs">Other Custom Recurring Deductions</Label>
                        <span className="text-[10px] text-muted-foreground">Custom name & amount</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <Label className="text-[11px] text-muted-foreground">Deduction Name / Purpose</Label>
                          <Input
                            type="text"
                            className="h-9 text-sm"
                            value={form.other_deductions_label || ""}
                            onChange={(e) => handleFieldChange("other_deductions_label", e.target.value)}
                            placeholder="e.g. Uniform, Mess, Security Deposit, Advance"
                          />
                        </div>
                        <div>
                          <Label className="text-[11px] text-muted-foreground">Monthly Deduction (₹)</Label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                            <Input
                              type="number"
                              className="pl-7 h-9 text-sm"
                              value={form.other_deductions || ""}
                              onChange={(e) => handleFieldChange("other_deductions", Number(e.target.value))}
                              placeholder="0"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Payment Mode */}
                  <div className="space-y-1.5 pt-2">
                    <Label className="text-xs font-semibold">Default Salary Payment Mode</Label>
                    <Select
                      value={form.payment_mode || "bank_transfer"}
                      onValueChange={(v: any) => handleFieldChange("payment_mode", v)}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="bank_transfer">Bank Direct Transfer (NEFT/RTGS/IMPS)</SelectItem>
                        <SelectItem value="cheque">Bank Cheque</SelectItem>
                        <SelectItem value="upi">UPI / Digital Payment</SelectItem>
                        <SelectItem value="cash">Cash in Hand</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                </div>
                )}

                {/* Advance Payment & Deduction Schedule (Available for Both Regular & Daily/Hourly Wagers) */}
                <div className="p-4 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/30 dark:bg-rose-950/10 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <Wallet className="w-4 h-4 text-rose-600" />
                        Advance Payment &amp; Deduction Rule
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Add multiple advance entries and choose whether to deduct full in this month or divide monthly.
                      </p>
                    </div>
                    <Badge variant="outline" className="bg-white dark:bg-slate-900 border-rose-300 text-rose-700 font-bold text-xs w-fit">
                      Total Advance: {formatCurrency(totalAdvanceAmount, currency)}
                    </Badge>
                  </div>

                  {/* Deduction Mode Toggle: Full in This Month vs Divide Monthly vs Custom Schedule */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleFieldChange("advance_deduction_mode", "full_this_month")}
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        (form.advance_deduction_mode || "full_this_month") === "full_this_month"
                          ? "border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 ring-1 ring-blue-600"
                          : "border-slate-200 bg-white dark:bg-slate-900 hover:border-slate-300"
                      }`}
                    >
                      <div className="text-xs font-bold text-foreground">Full This Month</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        100% ({formatCurrency(totalAdvanceAmount, currency)}) in current month
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        handleFieldChange("advance_deduction_mode", "monthly_divide");
                        if (!form.advance_divide_months || form.advance_divide_months < 2) {
                          handleFieldChange("advance_divide_months", 2);
                          setDivideMonthsInput("2");
                        }
                      }}
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        form.advance_deduction_mode === "monthly_divide"
                          ? "border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 ring-1 ring-blue-600"
                          : "border-slate-200 bg-white dark:bg-slate-900 hover:border-slate-300"
                      }`}
                    >
                      <div className="text-xs font-bold text-foreground">Divide Monthly</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Equal split ({formatCurrency(estAdvanceDed, currency)} / mo)
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        handleFieldChange("advance_deduction_mode", "custom_schedule");
                        if (customScheduleMonths.length === 0) {
                          setCustomScheduleMonths(getUpcomingMonthKeys(format(new Date(), "yyyy-MM"), 3));
                        }
                      }}
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        form.advance_deduction_mode === "custom_schedule"
                          ? "border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 ring-1 ring-blue-600"
                          : "border-slate-200 bg-white dark:bg-slate-900 hover:border-slate-300"
                      }`}
                    >
                      <div className="text-xs font-bold text-foreground">Custom Schedule</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Set exact ₹ per month
                      </div>
                    </button>
                  </div>

                  {form.advance_deduction_mode === "monthly_divide" && (
                    <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200">
                      <Label className="text-xs font-semibold">Divide Over Months:</Label>
                      <Input
                        type="number"
                        min={1}
                        max={60}
                        className="h-8 w-24 text-xs font-bold"
                        value={divideMonthsInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "" || /^\d+$/.test(raw)) {
                            setDivideMonthsInput(raw);
                            const parsed = parseInt(raw, 10);
                            if (parsed >= 1) {
                              handleFieldChange("advance_divide_months", Math.min(60, parsed));
                            }
                          }
                        }}
                        onBlur={() => {
                          const parsed = parseInt(divideMonthsInput, 10);
                          const clamped = Math.max(1, Math.min(60, isNaN(parsed) ? 1 : parsed));
                          setDivideMonthsInput(String(clamped));
                          handleFieldChange("advance_divide_months", clamped);
                        }}
                      />
                      <span className="text-xs text-blue-700 font-semibold">
                        Monthly Deduction: {formatCurrency(estAdvanceDed, currency)} / mo
                      </span>
                    </div>
                  )}

                  {form.advance_deduction_mode === "custom_schedule" && (() => {
                    const currentMonthKey = format(new Date(), "yyyy-MM");
                    const nextMonthKey = format(addMonths(parseISO(`${currentMonthKey}-01`), 1), "yyyy-MM");
                    const scheduledTotal = customScheduleMonths.reduce(
                      (sum, mKey) => sum + Math.max(0, Number(customScheduleInputs[mKey]) || 0),
                      0
                    );
                    const remainingUnscheduled = +(totalAdvanceAmount - scheduledTotal).toFixed(2);
                    return (
                      <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold">Month-wise Deduction Plan (₹)</Label>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-[11px] px-2"
                            onClick={() => {
                              const last = customScheduleMonths[customScheduleMonths.length - 1] || currentMonthKey;
                              const nxt = format(addMonths(parseISO(`${last}-01`), 1), "yyyy-MM");
                              if (!customScheduleMonths.includes(nxt)) {
                                setCustomScheduleMonths((prev) => [...prev, nxt]);
                              }
                            }}
                          >
                            + Add Next Month
                          </Button>
                        </div>

                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {customScheduleMonths.map((mKey, idx) => (
                            <div key={mKey} className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded-md border">
                              <div className="flex-1 min-w-0 flex items-center gap-1.5">
                                <span className="text-xs font-semibold">{formatMonthKeyLabel(mKey)}</span>
                                {mKey === currentMonthKey && (
                                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-blue-100 text-blue-700">
                                    This Month
                                  </Badge>
                                )}
                                {mKey === nextMonthKey && (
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
                                  className="h-7 w-28 text-xs font-semibold text-right bg-white dark:bg-slate-900"
                                  value={customScheduleInputs[mKey] ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const nextInputs = { ...customScheduleInputs, [mKey]: val };
                                    setCustomScheduleInputs(nextInputs);
                                    const cleanSched: Record<string, number> = {};
                                    Object.entries(nextInputs).forEach(([k, v]) => {
                                      const n = Number(v);
                                      if (n > 0) cleanSched[k] = +n.toFixed(2);
                                    });
                                    handleFieldChange("advance_custom_schedule", cleanSched);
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
                                    setCustomScheduleMonths((prev) => prev.filter((k) => k !== mKey));
                                    const nextInputs = { ...customScheduleInputs };
                                    delete nextInputs[mKey];
                                    setCustomScheduleInputs(nextInputs);
                                    const cleanSched: Record<string, number> = {};
                                    Object.entries(nextInputs).forEach(([k, v]) => {
                                      const n = Number(v);
                                      if (n > 0) cleanSched[k] = +n.toFixed(2);
                                    });
                                    handleFieldChange("advance_custom_schedule", cleanSched);
                                  }}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              ) : (
                                <div className="w-6 shrink-0" />
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="flex items-center justify-between text-[11px] pt-1 border-t">
                          <span className="text-muted-foreground">
                            Scheduled: <strong className="text-foreground">{formatCurrency(scheduledTotal, currency)}</strong>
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
                    );
                  })()}

                  {/* Existing Advance Entries */}
                  {Array.isArray(form.advance_entries) && form.advance_entries.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {form.advance_entries.map((entry, idx) => (
                        <div
                          key={entry.id || idx}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[11px] text-muted-foreground shrink-0">{entry.date}</span>
                            <span className="font-bold text-rose-700 shrink-0">{formatCurrency(entry.amount, currency)}</span>
                            {entry.note && (
                              <span className="text-muted-foreground truncate">• {entry.note}</span>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-slate-400 hover:text-red-600 shrink-0"
                            onClick={() => handleRemoveAdvanceEntry(entry.id)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add New Advance Entry Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                    <div className="sm:col-span-3">
                      <Input
                        type="number"
                        placeholder="Amount ₹"
                        className="h-8 text-xs bg-white dark:bg-slate-900"
                        value={newAdvAmount}
                        onChange={(e) => setNewAdvAmount(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Input
                        type="date"
                        className="h-8 text-xs bg-white dark:bg-slate-900"
                        value={newAdvDate}
                        onChange={(e) => setNewAdvDate(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <Input
                        type="text"
                        placeholder="Note (e.g. Site advance)"
                        className="h-8 text-xs bg-white dark:bg-slate-900"
                        value={newAdvNote}
                        onChange={(e) => setNewAdvNote(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleAddAdvanceEntry}
                        className="h-8 w-full text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add
                      </Button>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* TAB 3: Employee Signature */}
              <TabsContent value="signature" className="space-y-4 pt-2">
                <div className="border rounded-xl p-5 bg-slate-50/50 dark:bg-slate-900/50 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <PenLine className="w-4 h-4 text-blue-600" />
                        Employee Digital Signature
                      </h4>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        This signature will automatically appear on all monthly payslips generated for {employee?.name}.
                      </p>
                    </div>
                  </div>

                  {form.signature_url ? (
                    <div className="p-4 bg-white dark:bg-slate-950 rounded-lg border space-y-3 max-w-sm">
                      <div className="text-[11px] font-semibold text-muted-foreground">Active Signature Preview:</div>
                      <div className="h-20 border rounded bg-white flex items-center justify-center p-2">
                        <img src={form.signature_url} alt="Signature" className="max-h-full max-w-full object-contain" />
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-xs h-7 gap-1"
                          onClick={() => setSigDialogOpen(true)}
                        >
                          <PenLine className="w-3 h-3" />
                          Change Signature
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-xs h-7 text-red-600 hover:text-red-700 hover:bg-red-50 gap-1"
                          onClick={() => setForm((prev) => ({ ...prev, signature_url: "", signature_date: "" }))}
                        >
                          <Trash2 className="w-3 h-3" />
                          Remove
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-6 text-center bg-white dark:bg-slate-950 max-w-sm space-y-3">
                      <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 mx-auto flex items-center justify-center">
                        <PenLine className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-foreground">No signature added yet</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Upload an image or draw digital signature directly using touch or mouse.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="text-xs bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
                        onClick={() => setSigDialogOpen(true)}
                      >
                        <PenLine className="w-3.5 h-3.5" />
                        Upload or Draw Signature
                      </Button>
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>

          </div>

          {/* Right Column: Live Take-Home Preview Card */}
          <div className="lg:col-span-1 space-y-4">
            <Card className="border-blue-200 dark:border-blue-900 bg-slate-50/50 dark:bg-slate-900/50 shadow-sm sticky top-4">
              <CardContent className="p-4 space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <h3 className="font-bold text-sm text-foreground">
                    {isWager ? "Wage Structure Preview" : "Monthly Salary Preview"}
                  </h3>
                  <Badge variant="outline" className="text-xs font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">
                    Live Calculation
                  </Badge>
                </div>

                {isWager ? (
                  <>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between py-1">
                        <span className="text-muted-foreground">{isDailyWager ? "Daily Wage Rate:" : "Hourly Wage Rate:"}</span>
                        <span className="font-bold text-foreground">
                          {formatCurrency(wagerRate, currency)}{isDailyWager ? " / day" : " / hr"}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-t">
                        <span className="text-muted-foreground">Overtime Rate:</span>
                        <span className="font-semibold text-amber-700">
                          {formatCurrency(form.overtime_rate_per_hour || 0, currency)} / hr
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-t">
                        <span className="text-muted-foreground">Holidays in Paid Days:</span>
                        <span className="font-semibold">
                          {includeHolidaysInPay ? "Included" : "Not Included"}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-t text-emerald-700 dark:text-emerald-400">
                        <span>Statutory Deductions:</span>
                        <span className="font-bold">₹0.00</span>
                      </div>
                      {estAdvanceDed > 0 && (
                        <div className="flex justify-between py-1 border-t text-rose-600 dark:text-rose-400">
                          <span>
                            Advance Deduction{form.advance_deduction_mode === "monthly_divide" ? ` (÷${form.advance_divide_months || 2}m)` : form.advance_deduction_mode === "custom_schedule" ? " (Custom)" : " (Full)"}:
                          </span>
                          <span className="font-bold">- {formatCurrency(estAdvanceDed, currency)}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 text-center space-y-1">
                      <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                        {isDailyWager
                          ? (includeHolidaysInPay ? "Est. 30-Day Base Pay (26 + 4 Holidays)" : "Est. 26-Day Base Pay")
                          : (includeHolidaysInPay ? "Est. 240-Hr Base Pay (Incl. Holidays)" : "Est. 208-Hr Base Pay")}
                      </p>
                      <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(
                          isDailyWager
                            ? wagerRate * (includeHolidaysInPay ? 30 : 26)
                            : wagerRate * (includeHolidaysInPay ? 240 : 208),
                          currency
                        )}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Actual payout = Worked days {includeHolidaysInPay ? "+ Holidays " : ""}+ Auto Overtime
                      </p>
                    </div>
                  </>
                ) : (
                <>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1">
                    <span className="text-muted-foreground">Gross Monthly CTC:</span>
                    <span className="font-semibold text-foreground">{formatCurrency(form.monthly_gross, currency)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-t text-emerald-700 dark:text-emerald-400">
                    <span>Total Earnings (Sum):</span>
                    <span className="font-bold">{formatCurrency(totalEarnings, currency)}</span>
                  </div>
                  <div className="pl-2 space-y-1 text-[11px] text-muted-foreground">
                    <div className="flex justify-between">
                      <span>• Basic:</span> <span>{formatCurrency(form.basic, currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>• HRA:</span> <span>{formatCurrency(form.hra, currency)}</span>
                    </div>
                    {form.da > 0 && (
                      <div className="flex justify-between">
                        <span>• DA:</span> <span>{formatCurrency(form.da, currency)}</span>
                      </div>
                    )}
                    {form.conveyance > 0 && (
                      <div className="flex justify-between">
                        <span>• Conveyance:</span> <span>{formatCurrency(form.conveyance, currency)}</span>
                      </div>
                    )}
                    {form.medical > 0 && (
                      <div className="flex justify-between">
                        <span>• Medical:</span> <span>{formatCurrency(form.medical, currency)}</span>
                      </div>
                    )}
                    {form.special_allowance > 0 && (
                      <div className="flex justify-between">
                        <span>• Special Allw:</span> <span>{formatCurrency(form.special_allowance, currency)}</span>
                      </div>
                    )}
                    {form.food_allowance > 0 && (
                      <div className="flex justify-between">
                        <span>• Food/Meal:</span> <span>{formatCurrency(form.food_allowance, currency)}</span>
                      </div>
                    )}
                    {form.performance_bonus > 0 && (
                      <div className="flex justify-between">
                        <span>• Bonus/Incentive:</span> <span>{formatCurrency(form.performance_bonus, currency)}</span>
                      </div>
                    )}
                    {form.other_allowances > 0 && (
                      <div className="flex justify-between">
                        <span>• {form.other_allowances_label || "Other Allw"}:</span> <span>{formatCurrency(form.other_allowances, currency)}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between py-1 border-t text-red-600 dark:text-red-400">
                    <span>Total Deductions:</span>
                    <span className="font-bold">- {formatCurrency(totalDeductions, currency)}</span>
                  </div>
                  <div className="pl-2 space-y-1 text-[11px] text-muted-foreground">
                    {form.pf_applicable && (
                      <div className="flex justify-between">
                        <span>• PF ({form.pf_percent || 12}%):</span> <span>- {formatCurrency(estPf, currency)}</span>
                      </div>
                    )}
                    {estEsic > 0 && (
                      <div className="flex justify-between">
                        <span>• ESIC ({form.esic_percent || 0.75}%):</span> <span>- {formatCurrency(estEsic, currency)}</span>
                      </div>
                    )}
                    {estPt > 0 && (
                      <div className="flex justify-between">
                        <span>• Prof. Tax (PT):</span> <span>- {formatCurrency(estPt, currency)}</span>
                      </div>
                    )}
                    {estTds > 0 && (
                      <div className="flex justify-between">
                        <span>• TDS / Tax:</span> <span>- {formatCurrency(estTds, currency)}</span>
                      </div>
                    )}
                    {estLoan > 0 && (
                      <div className="flex justify-between">
                        <span>• Loan EMI:</span> <span>- {formatCurrency(estLoan, currency)}</span>
                      </div>
                    )}
                    {estOtherDed > 0 && (
                      <div className="flex justify-between">
                        <span>• {form.other_deductions_label || "Other Ded"}:</span> <span>- {formatCurrency(estOtherDed, currency)}</span>
                      </div>
                    )}
                    {estAdvanceDed > 0 && (
                      <div className="flex justify-between text-rose-600">
                        <span>
                          • Advance{form.advance_deduction_mode === "monthly_divide" ? ` (÷${form.advance_divide_months || 2}m)` : form.advance_deduction_mode === "custom_schedule" ? " (Custom)" : " (Full)"}:
                        </span>{" "}
                        <span>- {formatCurrency(estAdvanceDed, currency)}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 text-center space-y-1">
                  <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                    Net Take-Home Pay
                  </p>
                  <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(netTakeHome, currency)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Annual CTC: {formatCurrency(form.monthly_gross * 12, currency)}
                  </p>
                </div>

                <div className="text-[11px] text-muted-foreground space-y-1 bg-white dark:bg-slate-900 p-2.5 rounded-lg border">
                  <p className="font-semibold text-foreground flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                    Attendance Pro-Rata Note:
                  </p>
                  <p>
                    When calculating payroll for a custom period (e.g. 21st to 20th), unapproved leaves / loss of pay (LOP) will automatically deduct from these earnings proportionately.
                  </p>
                </div>
                </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <DialogFooter className="border-t pt-3">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={loading} className="bg-blue-600 hover:bg-blue-700 text-white">
            {loading ? "Saving Structure..." : "Save Salary Structure"}
          </Button>
        </DialogFooter>
      {sigDialogOpen && (
        <PayrollSignatureDialog
          open={sigDialogOpen}
          onOpenChange={setSigDialogOpen}
          title={`Digital Signature: ${employee?.name}`}
          subtitle="Draw signature or upload transparent PNG image for this employee."
          currentSignatureUrl={form.signature_url}
          storageFolder="employee-signatures"
          onSave={(url) => {
            setForm((prev) => ({
              ...prev,
              signature_url: url,
              signature_date: new Date().toISOString(),
            }));
          }}
        />
      )}
      </DialogContent>
    </Dialog>
  );
}
