import { addMonths, eachDayOfInterval, format, parseISO } from "date-fns";
import { isEmployeeScheduledOff } from "./attendance-roster";

export interface AdvancePaymentEntry {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface SalaryStructure {
  monthly_gross: number;
  basic: number;
  basic_percent: number;
  hra: number;
  hra_percent: number;
  da: number;
  conveyance: number;
  medical: number;
  special_allowance: number;
  food_allowance: number;
  performance_bonus: number;
  other_allowances: number;
  other_allowances_label?: string; // Custom name for other allowances (e.g. "Internet Allowance")
  
  // Overtime & Shift settings
  overtime_rate_per_hour: number; // ₹ per hour (e.g. ₹150 / ₹200)
  standard_shift_hours: number;    // default 9 hours
  overtime_rate_type?: 'fixed' | 'auto_calculated';

  // Daily / Hourly Wager settings
  daily_rate?: number;
  hourly_rate?: number;
  include_holidays_in_pay?: boolean;

  // Deductions
  pf_applicable: boolean;
  pf_percent?: number; // default 12%
  pf_capped: boolean; // Capped at 12% of ₹15,000 = ₹1,800
  esic_applicable: boolean;
  esic_percent?: number; // default 0.75%
  esic_custom_limit?: boolean; // allow ESIC calculation regardless of 21k gross limit
  pt_applicable: boolean;
  pt_amount: number;
  tds_amount: number;
  loan_emi: number;
  advance_entries?: AdvancePaymentEntry[];
  advance_deduction_mode?: 'full_this_month' | 'monthly_divide' | 'custom_schedule';
  advance_divide_months?: number;
  advance_custom_schedule?: Record<string, number>;
  other_deductions: number;
  other_deductions_label?: string; // Custom name for other deductions (e.g. "Uniform Charge", "Mess Fee")
  
  payment_mode?: 'bank_transfer' | 'cheque' | 'cash' | 'upi';
  signature_url?: string; // Digital signature image / data URL
  signature_date?: string;
}

export const DEFAULT_SALARY_STRUCTURE: SalaryStructure = {
  monthly_gross: 0,
  basic: 0,
  basic_percent: 50,
  hra: 0,
  hra_percent: 20,
  da: 0,
  conveyance: 1600,
  medical: 1250,
  special_allowance: 0,
  food_allowance: 0,
  performance_bonus: 0,
  other_allowances: 0,
  other_allowances_label: "Other Allowances",
  
  overtime_rate_per_hour: 0, // 0 = auto-calculated based on daily wage / 9 hrs
  standard_shift_hours: 9,
  overtime_rate_type: 'auto_calculated',

  pf_applicable: true,
  pf_percent: 12,
  pf_capped: true,
  esic_applicable: false,
  esic_percent: 0.75,
  esic_custom_limit: false,
  pt_applicable: true,
  pt_amount: 200,
  tds_amount: 0,
  loan_emi: 0,
  advance_entries: [],
  advance_deduction_mode: 'full_this_month',
  advance_divide_months: 2,
  advance_custom_schedule: {},
  other_deductions: 0,
  other_deductions_label: "Other Deductions",
  payment_mode: 'bank_transfer'
};

/**
 * Auto-balances Indian standard salary components given a Monthly Gross / CTC.
 * - Basic: 50% of Gross
 * - HRA: 20% of Gross (40% of Basic)
 * - Conveyance: ₹1,600 (or prorated)
 * - Medical: ₹1,250 (or prorated)
 * - Special Allowance: Balance remaining
 * - Overtime: Default auto hourly rate based on standard 9 hours
 * - PF: 12% on Basic (capped at ₹1,800 if pf_capped is true)
 * - ESI: 0.75% on Gross if Gross <= ₹21,000
 * - PT: ₹200
 */
export function generateStandardIndianSalaryStructure(gross: number, options: Partial<SalaryStructure> = {}): SalaryStructure {
  const g = Math.max(0, Number(gross) || 0);
  const basic = +(g * 0.50).toFixed(2);
  const hra = +(g * 0.20).toFixed(2);
  const conveyance = g >= 20000 ? 1600 : +(g * 0.05).toFixed(2);
  const medical = g >= 25000 ? 1250 : +(g * 0.04).toFixed(2);
  const da = options.da || 0;
  const food = options.food_allowance || 0;
  const bonus = options.performance_bonus || 0;
  const otherAllw = options.other_allowances || 0;

  const currentSum = basic + hra + conveyance + medical + da + food + bonus + otherAllw;
  const special_allowance = Math.max(0, +(g - currentSum).toFixed(2));

  // Overtime rate: if not specified, default to round(g / (26 working days * 9 hrs)) or round(g / (30 * 9))
  const standard_shift_hours = options.standard_shift_hours ?? 9;
  const autoOvertimeRate = g > 0 ? Math.round(g / (26 * standard_shift_hours)) : 0;
  const overtime_rate_per_hour = options.overtime_rate_per_hour !== undefined ? options.overtime_rate_per_hour : autoOvertimeRate;

  const pf_applicable = options.pf_applicable !== undefined ? options.pf_applicable : (g >= 15000);
  const pf_percent = options.pf_percent !== undefined ? Number(options.pf_percent) : 12;
  const pf_capped = options.pf_capped !== undefined ? options.pf_capped : true;
  const esic_applicable = options.esic_applicable !== undefined ? options.esic_applicable : (g <= 21000 && g > 0);
  const esic_percent = options.esic_percent !== undefined ? Number(options.esic_percent) : 0.75;
  const esic_custom_limit = options.esic_custom_limit !== undefined ? options.esic_custom_limit : false;
  const pt_applicable = options.pt_applicable !== undefined ? options.pt_applicable : (g >= 10000);
  const pt_amount = pt_applicable ? (options.pt_amount ?? 200) : 0;

  return {
    monthly_gross: g,
    basic,
    basic_percent: 50,
    hra,
    hra_percent: 20,
    da,
    conveyance,
    medical,
    special_allowance,
    food_allowance: food,
    performance_bonus: bonus,
    other_allowances: otherAllw,
    other_allowances_label: options.other_allowances_label || "Other Allowances",
    overtime_rate_per_hour,
    standard_shift_hours,
    overtime_rate_type: options.overtime_rate_type || 'auto_calculated',
    pf_applicable,
    pf_percent,
    pf_capped,
    esic_applicable,
    esic_percent,
    esic_custom_limit,
    pt_applicable,
    pt_amount,
    tds_amount: options.tds_amount || 0,
    loan_emi: options.loan_emi || 0,
    other_deductions: options.other_deductions || 0,
    other_deductions_label: options.other_deductions_label || "Other Deductions",
    payment_mode: options.payment_mode || 'bank_transfer',
  };
}

export function getTotalAdvanceAmount(struct?: Partial<SalaryStructure> | null): number {
  const entries = Array.isArray(struct?.advance_entries) ? struct.advance_entries : [];
  return +entries.reduce((sum, e) => sum + (Number(e?.amount) || 0), 0).toFixed(2);
}

export function getUpcomingMonthKeys(baseMonthKey?: string, count = 3): string[] {
  const safeBase = baseMonthKey && /^\d{4}-\d{2}$/.test(baseMonthKey)
    ? parseISO(`${baseMonthKey}-01`)
    : new Date();
  return Array.from({ length: Math.max(1, count) }, (_, i) => format(addMonths(safeBase, i), 'yyyy-MM'));
}

export function formatMonthKeyLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  try {
    return format(parseISO(`${monthKey}-01`), 'MMM yyyy');
  } catch {
    return monthKey;
  }
}

export function getMonthlyAdvanceDeduction(
  struct?: Partial<SalaryStructure> | null,
  targetMonthKey?: string
): number {
  const total = getTotalAdvanceAmount(struct);
  if (total <= 0) return 0;
  if (struct?.advance_deduction_mode === 'custom_schedule') {
    const schedule = struct?.advance_custom_schedule;
    if (!schedule || typeof schedule !== 'object') return 0;
    const key = targetMonthKey && /^\d{4}-\d{2}$/.test(targetMonthKey)
      ? targetMonthKey
      : format(new Date(), 'yyyy-MM');
    return Math.max(0, +(Number(schedule[key]) || 0).toFixed(2));
  }
  if (struct?.advance_deduction_mode === 'monthly_divide') {
    const months = Math.max(1, Number(struct?.advance_divide_months) || 1);
    return +(total / months).toFixed(2);
  }
  return total;
}

export function parseEmployeeSalaryStructure(emp: any): SalaryStructure {
  const g = Number(emp.monthly_salary) || 0;
  const custom = emp.salary_structure && typeof emp.salary_structure === 'object' ? emp.salary_structure : {};

  const stdHours = Number(custom.standard_shift_hours ?? emp.standard_shift_hours ?? 9);
  const autoOt = g > 0 ? Math.round(g / (26 * stdHours)) : 0;
  const customOtRate = custom.overtime_rate_per_hour !== undefined ? Number(custom.overtime_rate_per_hour) : undefined;
  const empOtRate = emp.overtime_rate_per_hour !== undefined 
    ? Number(emp.overtime_rate_per_hour) 
    : (emp.overtime_hourly_rate !== undefined ? Number(emp.overtime_hourly_rate) : undefined);
  const effectiveOtRate = customOtRate !== undefined && customOtRate > 0
    ? customOtRate
    : (empOtRate !== undefined && empOtRate > 0 ? empOtRate : (customOtRate !== undefined ? customOtRate : autoOt));

  if (
    Object.keys(custom).length > 0 &&
    (custom.monthly_gross !== undefined ||
      custom.basic !== undefined ||
      custom.overtime_rate_per_hour !== undefined ||
      custom.advance_entries !== undefined ||
      custom.advance_custom_schedule !== undefined ||
      custom.daily_rate !== undefined ||
      custom.include_holidays_in_pay !== undefined)
  ) {
    return {
      ...DEFAULT_SALARY_STRUCTURE,
      ...custom,
      monthly_gross: Number(custom.monthly_gross ?? g),
      basic: Number(custom.basic ?? +(g * (Number(emp.basic_percent || 50) / 100)).toFixed(2)),
      hra: Number(custom.hra ?? +(g * (Number(emp.hra_percent || 20) / 100)).toFixed(2)),
      overtime_rate_per_hour: effectiveOtRate,
      standard_shift_hours: stdHours,
      pf_applicable: custom.pf_applicable !== undefined ? !!custom.pf_applicable : !!emp.pf_applicable,
      pf_percent: custom.pf_percent !== undefined ? Number(custom.pf_percent) : 12,
      pf_capped: custom.pf_capped !== undefined ? !!custom.pf_capped : true,
      esic_applicable: custom.esic_applicable !== undefined ? !!custom.esic_applicable : !!emp.esic_applicable,
      esic_percent: custom.esic_percent !== undefined ? Number(custom.esic_percent) : 0.75,
      esic_custom_limit: !!custom.esic_custom_limit,
      pt_applicable: custom.pt_applicable !== undefined ? !!custom.pt_applicable : true,
      pt_amount: custom.pt_amount !== undefined ? Number(custom.pt_amount) : 200,
      other_deductions_label: custom.other_deductions_label || "Other Deductions",
      other_allowances_label: custom.other_allowances_label || "Other Allowances",
    };
  }

  return generateStandardIndianSalaryStructure(g, {
    basic_percent: Number(emp.basic_percent || 50),
    hra_percent: Number(emp.hra_percent || 20),
    pf_applicable: !!emp.pf_applicable,
    esic_applicable: !!emp.esic_applicable,
    overtime_rate_per_hour: effectiveOtRate,
    standard_shift_hours: stdHours,
  });
}

export interface AttendanceRecordLike {
  employee_id: string;
  date?: string;
  attendance_date?: string;
  status: string;
  clock_in_time?: string | null;
  clock_out_time?: string | null;
}

export interface OvertimeDayBreakdown {
  date: string;
  clock_in?: string | null;
  clock_out?: string | null;
  worked_hours: number;
  standard_hours: number;
  overtime_hours: number;
}

export type SandwichLeaveMode = 'never' | 'both_sides' | 'either_side';

export interface PayrollRuleProfile {
  id: string;
  name: string;
  half_day_grace_count: number;    // free half-days/month with no deduction (default 0)
  half_day_deduction_days: number; // e.g. 0.5 (default), 1 (full day), 0 (none)
  late_grace_count: number;        // free lates/month before deduction starts
  late_deduction_mode: 'none' | 'per_n_lates' | 'per_late_day' | 'fixed_amount';
  late_every_n: number;            // used when mode === 'per_n_lates'
  late_deduct_days: number;        // days deducted per N lates or per late
  late_fixed_amount: number;       // INR deducted per excess late when mode === 'fixed_amount'
  sandwich_mode: SandwichLeaveMode;
  sandwich_include_paid_leaves: boolean;
}

export interface PayrollRulesConfig {
  default_rule: PayrollRuleProfile;
  custom_rules: PayrollRuleProfile[];
  employee_rule_map: Record<string, string>; // employee_id -> rule_id
}

export const DEFAULT_PAYROLL_RULE: PayrollRuleProfile = {
  id: 'default',
  name: 'Company Standard Rule',
  half_day_grace_count: 0,
  half_day_deduction_days: 0.5,
  late_grace_count: 3,
  late_deduction_mode: 'none',
  late_every_n: 3,
  late_deduct_days: 0.5,
  late_fixed_amount: 0,
  sandwich_mode: 'never',
  sandwich_include_paid_leaves: true,
};

export const DEFAULT_PAYROLL_RULES_CONFIG: PayrollRulesConfig = {
  default_rule: { ...DEFAULT_PAYROLL_RULE },
  custom_rules: [],
  employee_rule_map: {},
};

export function resolveEmployeePayrollRule(empId: string, config?: PayrollRulesConfig | null): PayrollRuleProfile {
  if (!config) return DEFAULT_PAYROLL_RULE;
  const mappedId = config.employee_rule_map?.[empId];
  if (mappedId) {
    const found = (config.custom_rules || []).find((r) => r.id === mappedId);
    if (found) return { ...DEFAULT_PAYROLL_RULE, ...found };
  }
  return { ...DEFAULT_PAYROLL_RULE, ...(config.default_rule || {}) };
}

export interface CalculateSalaryParams {
  employees: any[];
  startDate: string; // 'YYYY-MM-DD'
  endDate: string;   // 'YYYY-MM-DD'
  attendanceLogs: any[]; // from 'attendances' and/or 'attendance'
  leaves: any[];         // approved leaves
  holidays: any[];       // org holidays
  weeklyOffs: number[];  // e.g. [0] for Sunday
  employeeShifts?: Record<string, string>; // empId -> shiftId
  shifts?: any[];        // list of shifts (to calculate start_time vs end_time)
  payrollRules?: PayrollRulesConfig | null;
  org?: any;             // organization with attendance_roster_config & weekly_offs
  overrides?: Record<string, {
    bonus?: number;
    overtime?: number;
    overtime_hours?: number;
    overtime_rate?: number;
    other_deductions?: number;
    tds?: number;
    notes?: string;
  }>;
}

export interface EmployeeCalculatedSalary {
  employee_id: string;
  employee_name: string;
  employee_code?: string;
  designation?: string;
  is_active?: boolean;
  left_date?: string;
  pan?: string;
  bank_account?: string;
  bank_ifsc?: string;
  payment_mode?: string;
  
  // Date and Attendance
  start_date: string;
  end_date: string;
  total_days: number;
  working_days: number;
  present_days: number;
  half_days: number;
  paid_leave_days: number;
  holidays_and_offs: number;
  payable_days: number;
  lop_days: number;
  late_count?: number;
  late_deduction_days?: number;
  late_deduction_amount?: number;
  sandwich_days?: number;
  applied_rule_name?: string;
  
  // Base Salary Rate
  base_monthly_gross: number;
  per_day_salary: number;
  
  // Overtime Breakdown
  auto_overtime_hours: number;
  overtime_hours: number;
  overtime_hourly_rate: number;
  overtime_days_count: number;
  overtime_breakdown: OvertimeDayBreakdown[];
  overtime_pay: number;

  // Earned Gross components (Prorated based on payable days)
  earned_basic: number;
  earned_hra: number;
  earned_da: number;
  earned_conveyance: number;
  earned_medical: number;
  earned_special_allowance: number;
  earned_food_allowance: number;
  earned_other_allowances: number;
  bonus_incentive: number;
  total_earned_gross: number;
  
  // Deductions
  pf_employee: number;
  esic_employee: number;
  pt_deduction: number;
  tds_deduction: number;
  loan_deduction: number;
  other_deductions: number;
  total_deductions: number;
  
  // Net
  net_pay: number;
  payment_status: 'unpaid' | 'paid';
  employee_signature_url?: string;
  
  // Details JSON to save in payslip
  details: any;
}

// Check if punch record was closed automatically by system (Auto Logout at 08:59 AM)
export function isAutoClockOut(log: any): boolean {
  if (!log) return false;
  if (log.is_auto_clock_out === true || log.isAutoClockOut === true) return true;

  // Check clock_out_location
  let loc = log.clock_out_location;
  if (typeof loc === "string") {
    try {
      loc = JSON.parse(loc);
    } catch {
      const lower = loc.toLowerCase();
      if (
        lower.includes('"auto":true') ||
        lower.includes('"is_auto_clock_out":true') ||
        lower.includes("auto clock out") ||
        lower.includes("auto logout")
      ) {
        return true;
      }
    }
  }
  if (loc && typeof loc === "object") {
    if (loc.auto === true || loc.is_auto_clock_out === true) return true;
    if (typeof loc.reason === "string" && loc.reason.toLowerCase().includes("auto clock out")) return true;
  }

  // Check hr_note or notes
  if (typeof log.hr_note === "string" && log.hr_note.includes("[Auto Logout]")) return true;
  if (typeof log.notes === "string" && log.notes.includes("[Auto Logout]")) return true;

  // Check if clock_out_time is stale / overnight (> 15 hours difference from check-in)
  if (log.clock_in_time && log.clock_out_time) {
    try {
      const inTime = new Date(log.clock_in_time).getTime();
      const outTime = new Date(log.clock_out_time).getTime();
      const diffHours = (outTime - inTime) / (1000 * 60 * 60);
      if (diffHours >= 15) {
        return true;
      }
    } catch {}
  }

  return false;
}

// Calculate hours from employee login time up to shift end time (used on Auto Logout days)
export function calculateHoursLoginToShiftEnd(
  clockInTime: string,
  dateStr?: string,
  shiftDurationHours: number = 9,
  shiftStartTimeStr?: string,
  shiftEndTimeStr?: string
): number {
  try {
    const inDate = new Date(clockInTime);
    if (isNaN(inDate.getTime())) return shiftDurationHours;

    if (shiftStartTimeStr && shiftEndTimeStr) {
      const [sh, sm] = shiftStartTimeStr.slice(0, 5).split(":").map(Number);
      const [eh, em] = shiftEndTimeStr.slice(0, 5).split(":").map(Number);

      const shiftStart = new Date(inDate);
      shiftStart.setHours(sh, sm, 0, 0);

      const shiftEnd = new Date(inDate);
      shiftEnd.setHours(eh, em, 0, 0);

      // If clocked in on or before shift start, full standard shift hours
      if (inDate.getTime() <= shiftStart.getTime()) {
        return shiftDurationHours;
      }

      // If arrived late, calculate strictly from login time to shift end
      const workedMs = shiftEnd.getTime() - inDate.getTime();
      if (workedMs <= 0) return 0;
      const workedHrs = +(workedMs / (1000 * 60 * 60)).toFixed(2);
      return Math.min(shiftDurationHours, workedHrs);
    }

    return shiftDurationHours;
  } catch {
    return shiftDurationHours;
  }
}

export function calculateEmployeeSalaryForPeriod({
  employees,
  startDate,
  endDate,
  attendanceLogs,
  leaves,
  holidays,
  weeklyOffs = [0],
  employeeShifts = {},
  shifts = [],
  payrollRules,
  org,
  overrides = {},
}: CalculateSalaryParams): EmployeeCalculatedSalary[] {
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  const intervalDays = eachDayOfInterval({ start, end });
  const totalDays = intervalDays.length;
  if (totalDays <= 0) return [];

  // Build attendance lookup: empId|date -> full attendance log
  // Note: `attendances` has `date` + clock_in_time/clock_out_time; `attendance` (HR Monthly Overview) has `attendance_date` + explicit HR status/override
  const attLogMap: Record<string, any> = {};
  (attendanceLogs || []).forEach((a) => {
    const d = a.date || a.attendance_date;
    if (d && a.employee_id) {
      const key = `${a.employee_id}|${d}`;
      const existing = attLogMap[key];
      const isHrOverviewRow = !!a.attendance_date && !a.date;
      if (!existing) {
        attLogMap[key] = { ...a };
      } else if (isHrOverviewRow) {
        // Preserve clock timestamps from `attendances`, but let HR Monthly Overview status (`attendance`) override status when set
        const hrStatus = a.override_status || a.status;
        attLogMap[key] = {
          ...existing,
          ...(hrStatus ? { status: hrStatus, hr_override_applied: true } : {}),
          ...(a.hr_note ? { hr_note: a.hr_note } : {}),
          ...(a.notes ? { notes: a.notes } : {}),
        };
      } else {
        if (!existing.clock_out_time && a.clock_out_time) {
          attLogMap[key] = { ...existing, ...a, ...(existing.hr_override_applied ? { status: existing.status } : {}) };
        } else {
          if (a.is_auto_clock_out) existing.is_auto_clock_out = true;
          if (a.clock_out_location) existing.clock_out_location = a.clock_out_location;
        }
      }
    }
  });

  // Approved leave lookup: empId|date -> true
  const leaveMap: Record<string, boolean> = {};
  (leaves || []).filter(l => l.status === 'approved').forEach((l) => {
    try {
      const ls = parseISO(l.start_date);
      const le = parseISO(l.end_date);
      const lDays = eachDayOfInterval({ start: ls, end: le });
      lDays.forEach(ld => {
        leaveMap[`${l.employee_id}|${format(ld, 'yyyy-MM-dd')}`] = true;
      });
    } catch {}
  });

  // Holiday lookup: date -> true
  const holMap: Record<string, boolean> = {};
  (holidays || []).forEach(h => {
    if (h.date) holMap[h.date] = true;
  });

  return employees.map((emp) => {
    const struct = parseEmployeeSalaryStructure(emp);
    const empOverrides = overrides[emp.id] || {};
    const rule = resolveEmployeePayrollRule(emp.id, payrollRules);

    let present = 0;
    let halfDays = 0;
    let paidLeaves = 0;
    let holidaysAndOffs = 0;
    let absent = 0;
    let lateCount = 0;
    let sandwichDays = 0;

    let auto_overtime_hours = 0;
    let overtime_days_count = 0;
    const overtime_breakdown: OvertimeDayBreakdown[] = [];

    type DayCategory = 'off_or_holiday' | 'leave_or_absent' | 'paid_leave' | 'present';
    const evaluatedDays: { ds: string; category: DayCategory }[] = [];

    // Find assigned shift duration in hours
    const empShiftId = employeeShifts[emp.id];
    const shift = (shifts || []).find((s: any) => s.id === empShiftId);
    let shiftDurationHours = struct.standard_shift_hours || 9;
    let shiftStartTimeStr = "09:00:00";
    let shiftEndTimeStr = "18:00:00";

    if (shift && shift.start_time && shift.end_time) {
      shiftStartTimeStr = shift.start_time;
      shiftEndTimeStr = shift.end_time;
      const [sh, sm] = shift.start_time.slice(0, 5).split(':').map(Number);
      const [eh, em] = shift.end_time.slice(0, 5).split(':').map(Number);
      const diffMins = (eh * 60 + em) - (sh * 60 + sm);
      if (diffMins > 0) {
        shiftDurationHours = +(diffMins / 60).toFixed(2);
      }
    }

    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const empStartStr = (emp.joining_date || emp.created_at || '').slice(0, 10);
    const empEndStr = emp.is_active === false
      ? (emp.salary_structure?.left_date || emp.updated_at || todayStr).slice(0, 10)
      : '';

    intervalDays.forEach((dayDate) => {
      const ds = format(dayDate, 'yyyy-MM-dd');
      if (ds > todayStr) return; // Future dates are locked and never counted
      if ((empStartStr && ds < empStartStr) || (empEndStr && ds > empEndStr)) return; // Outside employee's active employment window

      const isOff = org
        ? isEmployeeScheduledOff(emp, dayDate.getDay(), ds, { ...org, weekly_offs: weeklyOffs }).isOff
        : weeklyOffs.includes(dayDate.getDay());
      const isHoliday = !!holMap[ds];

      if (leaveMap[`${emp.id}|${ds}`]) {
        paidLeaves++;
        evaluatedDays.push({ ds, category: 'paid_leave' });
        return;
      }

      if (isOff || isHoliday) {
        holidaysAndOffs++;
        evaluatedDays.push({ ds, category: 'off_or_holiday' });
        return;
      }

      const log = attLogMap[`${emp.id}|${ds}`];
      const status = log?.status;

      const PRESENT_STATUSES = ['present', 'wfh', 'od', 'on_duty'];
      const PAID_LEAVE_STATUSES = ['paid_leave', 'approved_leave', 'casual', 'sick', 'el_pl', 'comp_off', 'maternity', 'paternity'];

      if (status && PRESENT_STATUSES.includes(status)) {
        present++;
        evaluatedDays.push({ ds, category: 'present' });
      } else if (status === 'half_day' || status === 'half-day') {
        halfDays++;
        evaluatedDays.push({ ds, category: 'present' });
      } else if (status === 'late') {
        present++; // Late counts as present before late-rule deductions
        lateCount++;
        evaluatedDays.push({ ds, category: 'present' });
      } else if (status && PAID_LEAVE_STATUSES.includes(status)) {
        paidLeaves++;
        evaluatedDays.push({ ds, category: 'paid_leave' });
      } else if (status === 'holiday') {
        holidaysAndOffs++;
        evaluatedDays.push({ ds, category: 'off_or_holiday' });
      } else if (status === 'absent' || status === 'lwp' || status === 'ncns') {
        absent++;
        evaluatedDays.push({ ds, category: 'leave_or_absent' });
      } else if (log && log.clock_in_time) {
        // If has clock_in_time without explicit absent status
        present++;
        evaluatedDays.push({ ds, category: 'present' });
      } else {
        absent++;
        evaluatedDays.push({ ds, category: 'leave_or_absent' });
      }

      // --- AUTOMATIC OVERTIME CALCULATION ---
      // Rule: If system auto-logged out the employee (isAutoClockOut), OVERTIME IS NOT CALCULATED for that day!
      // Only normal time from login time to shift end time is considered.
      // If employee manually clocked out after shift end, overtime IS calculated.
      if (log?.clock_in_time && log?.clock_out_time) {
        try {
          const autoLogout = isAutoClockOut(log);

          if (!autoLogout) {
            // Employee manually clocked out after shift
            const inTime = new Date(log.clock_in_time).getTime();
            const outTime = new Date(log.clock_out_time).getTime();
            const durationHours = (outTime - inTime) / (1000 * 60 * 60);

            if (durationHours > shiftDurationHours) {
              const extraHours = +(durationHours - shiftDurationHours).toFixed(2);
              if (extraHours >= 0.25) { // At least 15 minutes
                auto_overtime_hours += extraHours;
                overtime_days_count++;
                overtime_breakdown.push({
                  date: ds,
                  clock_in: log.clock_in_time,
                  clock_out: log.clock_out_time,
                  worked_hours: +durationHours.toFixed(2),
                  standard_hours: shiftDurationHours,
                  overtime_hours: extraHours,
                });
              }
            }
          } else {
            // System Auto-Logout at 08:59 AM next morning:
            // Employee forgot to clock out -> NO OVERTIME for this day.
            // Working hours are strictly from login time to shift end time.
          }
        } catch {}
      }
    });

    // --- SANDWICH LEAVE EVALUATION ---
    if (rule.sandwich_mode !== 'never' && evaluatedDays.length > 0) {
      const isLeaveTrigger = (cat: DayCategory) =>
        cat === 'leave_or_absent' || (rule.sandwich_include_paid_leaves && cat === 'paid_leave');

      let i = 0;
      while (i < evaluatedDays.length) {
        if (evaluatedDays[i].category === 'off_or_holiday') {
          const blockStart = i;
          while (i < evaluatedDays.length && evaluatedDays[i].category === 'off_or_holiday') {
            i++;
          }
          const blockEnd = i - 1;
          const prevDay = blockStart > 0 ? evaluatedDays[blockStart - 1] : null;
          const nextDay = blockEnd + 1 < evaluatedDays.length ? evaluatedDays[blockEnd + 1] : null;
          const leftIsLeave = prevDay ? isLeaveTrigger(prevDay.category) : false;
          const rightIsLeave = nextDay ? isLeaveTrigger(nextDay.category) : false;

          const shouldDeductBlock =
            (rule.sandwich_mode === 'both_sides' && leftIsLeave && rightIsLeave) ||
            (rule.sandwich_mode === 'either_side' && (leftIsLeave || rightIsLeave));

          if (shouldDeductBlock) {
            const count = blockEnd - blockStart + 1;
            sandwichDays += count;
            holidaysAndOffs = Math.max(0, holidaysAndOffs - count);
            absent += count;
          }
        } else {
          i++;
        }
      }
    }

    // --- HALF-DAY DEDUCTION RULE ---
    const graceHalfDays = Math.max(0, Math.floor(Number(rule.half_day_grace_count ?? 0)));
    const freeHalfDays = Math.min(halfDays, graceHalfDays);
    const deductibleHalfDays = Math.max(0, halfDays - graceHalfDays);
    const halfDayDeductFraction = Math.min(1, Math.max(0, Number(rule.half_day_deduction_days ?? 0.5)));
    const halfDayPayCredit = +(freeHalfDays + deductibleHalfDays * (1 - halfDayDeductFraction)).toFixed(2);

    // --- LATE COMING DEDUCTION RULE ---
    const graceLates = Math.max(0, Math.floor(Number(rule.late_grace_count ?? 0)));
    const excessLates = Math.max(0, lateCount - graceLates);
    let lateDeductionDays = 0;
    let lateDeductionAmount = 0;

    if (excessLates > 0) {
      if (rule.late_deduction_mode === 'per_n_lates') {
        const everyN = Math.max(1, Math.floor(Number(rule.late_every_n || 3)));
        const deductDaysPerUnit = Math.max(0, Number(rule.late_deduct_days ?? 0.5));
        lateDeductionDays = +(Math.floor(excessLates / everyN) * deductDaysPerUnit).toFixed(2);
      } else if (rule.late_deduction_mode === 'per_late_day') {
        const deductDaysPerUnit = Math.max(0, Number(rule.late_deduct_days ?? 0.5));
        lateDeductionDays = +(excessLates * deductDaysPerUnit).toFixed(2);
      } else if (rule.late_deduction_mode === 'fixed_amount') {
        const amtPerLate = Math.max(0, Number(rule.late_fixed_amount || 0));
        lateDeductionAmount = +(excessLates * amtPerLate).toFixed(2);
      }
    }

    const rawPayableDays = present + halfDayPayCredit + paidLeaves + holidaysAndOffs - lateDeductionDays;
    const payableDays = +Math.max(0, rawPayableDays).toFixed(2);
    const lopDays = Math.max(0, +(totalDays - payableDays).toFixed(2));
    const prorationRatio = totalDays > 0 ? (payableDays / totalDays) : 0;

    const baseMonthlyGross = struct.monthly_gross;
    const perDayRate = totalDays > 0 ? +(baseMonthlyGross / totalDays).toFixed(2) : 0;

    // Prorated Earnings
    const earned_basic = +(struct.basic * prorationRatio).toFixed(2);
    const earned_hra = +(struct.hra * prorationRatio).toFixed(2);
    const earned_da = +(struct.da * prorationRatio).toFixed(2);
    const earned_conveyance = +(struct.conveyance * prorationRatio).toFixed(2);
    const earned_medical = +(struct.medical * prorationRatio).toFixed(2);
    const earned_special_allowance = +(struct.special_allowance * prorationRatio).toFixed(2);
    const earned_food_allowance = +(struct.food_allowance * prorationRatio).toFixed(2);
    const earned_other_allowances = +(struct.other_allowances * prorationRatio).toFixed(2);

    // Overtime Rate and Calculation
    const defaultHourlyRate = struct.overtime_rate_per_hour > 0
      ? struct.overtime_rate_per_hour
      : (baseMonthlyGross > 0 ? Math.round(baseMonthlyGross / (26 * shiftDurationHours)) : 0);

    const overtime_hourly_rate = Number(empOverrides.overtime_rate !== undefined && empOverrides.overtime_rate !== null ? empOverrides.overtime_rate : defaultHourlyRate);
    const overtime_hours = Number(empOverrides.overtime_hours ?? +auto_overtime_hours.toFixed(2));
    
    // Total Overtime Pay
    const autoOvertimePay = +(overtime_hours * overtime_hourly_rate).toFixed(2);
    const overtime_pay = Number(empOverrides.overtime !== undefined ? empOverrides.overtime : autoOvertimePay);

    // Bonus / Incentive
    const bonus_incentive = Number(empOverrides.bonus ?? struct.performance_bonus ?? 0);

    const total_earned_gross = +(
      earned_basic +
      earned_hra +
      earned_da +
      earned_conveyance +
      earned_medical +
      earned_special_allowance +
      earned_food_allowance +
      earned_other_allowances +
      bonus_incentive +
      overtime_pay
    ).toFixed(2);

    // Deductions Calculation (as per configured rates / Indian statutory guidelines)
    // 1. Employee PF: pf_percent % of (Earned Basic + Earned DA)
    let pf_employee = 0;
    const pfRate = (Number(struct.pf_percent) || 12) / 100;
    if (struct.pf_applicable) {
      const pfWage = earned_basic + earned_da;
      if (struct.pf_capped) {
        // Capped at pfRate of ₹15,000 (prorated if LOP)
        const cappedBase = Math.min(pfWage, 15000 * prorationRatio);
        pf_employee = +(cappedBase * pfRate).toFixed(2);
      } else {
        pf_employee = +(pfWage * pfRate).toFixed(2);
      }
    }

    // 2. Employee ESIC: esic_percent % of Gross
    let esic_employee = 0;
    const esicRate = (Number(struct.esic_percent) || 0.75) / 100;
    if (struct.esic_applicable && (struct.esic_custom_limit ? true : baseMonthlyGross <= 21000)) {
      esic_employee = +(total_earned_gross * esicRate).toFixed(2);
    }

    // 3. Professional Tax (PT): standard amount (if earned gross > 0)
    let pt_deduction = 0;
    if (struct.pt_applicable && total_earned_gross > 0) {
      pt_deduction = struct.pt_amount || 200;
    }

    // 4. TDS (Tax Deducted at Source)
    const tds_deduction = Number(empOverrides.tds ?? struct.tds_amount ?? 0);

    // 5. Loan / Advance Deduction
    const loan_deduction = +(Number(struct.loan_emi ?? 0) + getMonthlyAdvanceDeduction(struct, endDate.slice(0, 7))).toFixed(2);

    // 6. Other custom deductions (+ any fixed-amount late coming penalty)
    const other_deductions = +(Number(empOverrides.other_deductions ?? struct.other_deductions ?? 0) + lateDeductionAmount).toFixed(2);

    const total_deductions = +(
      pf_employee +
      esic_employee +
      pt_deduction +
      tds_deduction +
      loan_deduction +
      other_deductions
    ).toFixed(2);

    const net_pay = Math.max(0, +(total_earned_gross - total_deductions).toFixed(2));

    const details = {
      salary_structure: struct,
      pf_percent: struct.pf_percent || 12,
      esic_percent: struct.esic_percent || 0.75,
      other_deductions_label: struct.other_deductions_label || 'Other Deductions',
      other_allowances_label: struct.other_allowances_label || 'Other Allowances',
      attendance_breakdown: {
        total_days: totalDays,
        present_days: present,
        half_days: halfDays,
        paid_leave_days: paidLeaves,
        holidays_and_offs: holidaysAndOffs,
        absent_days: absent,
        payable_days: payableDays,
        lop_days: lopDays,
      },
      overtime: {
        auto_hours: +auto_overtime_hours.toFixed(2),
        billed_hours: overtime_hours,
        hourly_rate: overtime_hourly_rate,
        total_pay: overtime_pay,
        days_count: overtime_days_count,
        breakdown: overtime_breakdown,
      },
      earnings_breakdown: {
        basic: earned_basic,
        hra: earned_hra,
        da: earned_da,
        conveyance: earned_conveyance,
        medical: earned_medical,
        special_allowance: earned_special_allowance,
        food_allowance: earned_food_allowance,
        other_allowances: earned_other_allowances,
        other_allowances_label: struct.other_allowances_label || 'Other Allowances',
        bonus_incentive,
        overtime_pay,
      },
      deductions_breakdown: {
        pf_employee,
        pf_percent: struct.pf_percent || 12,
        esic_employee,
        esic_percent: struct.esic_percent || 0.75,
        professional_tax: pt_deduction,
        tds: tds_deduction,
        loan_recovery: loan_deduction,
        other_deductions,
        other_deductions_label: struct.other_deductions_label || 'Other Deductions',
      }
    };

    return {
      employee_id: emp.id,
      employee_name: emp.name,
      employee_code: emp.employee_code || '',
      designation: emp.designation || '',
      is_active: emp.is_active !== false,
      left_date: emp.is_active === false ? (struct.left_date || emp.updated_at || '') : undefined,
      pan: emp.pan || '',
      bank_account: emp.bank_account || '',
      bank_ifsc: emp.bank_ifsc || '',
      payment_mode: struct.payment_mode || 'bank_transfer',
      
      start_date: startDate,
      end_date: endDate,
      total_days: totalDays,
      working_days: totalDays - holidaysAndOffs,
      present_days: present,
      half_days: halfDays,
      paid_leave_days: paidLeaves,
      holidays_and_offs: holidaysAndOffs,
      payable_days: payableDays,
      lop_days: lopDays,
      late_count: lateCount,
      late_deduction_days: lateDeductionDays,
      late_deduction_amount: lateDeductionAmount,
      sandwich_days: sandwichDays,
      applied_rule_name: rule.name,
      
      base_monthly_gross: baseMonthlyGross,
      per_day_salary: perDayRate,

      auto_overtime_hours: +auto_overtime_hours.toFixed(2),
      overtime_hours,
      overtime_hourly_rate,
      overtime_days_count,
      overtime_breakdown,
      overtime_pay,
      
      earned_basic,
      earned_hra,
      earned_da,
      earned_conveyance,
      earned_medical,
      earned_special_allowance,
      earned_food_allowance,
      earned_other_allowances,
      bonus_incentive,
      total_earned_gross,
      
      pf_employee,
      esic_employee,
      pt_deduction,
      tds_deduction,
      loan_deduction,
      other_deductions,
      total_deductions,
      
      net_pay,
      payment_status: 'unpaid',
      employee_signature_url: struct.signature_url || (emp as any).signature_url || (emp as any).salary_structure?.signature_url || '',
      details,
    };
  });
}

export interface WagerDayRecord {
  date: string;
  day_name: string;
  status: string;
  clock_in: string | null;
  clock_out: string | null;
  hours_worked: number;
  regular_hours: number;
  overtime_hours: number;
  day_amount: number;
}

export interface WagerCalculatedSalary {
  employee_id: string;
  employee_name: string;
  employee_code?: string;
  designation?: string;
  is_active?: boolean;
  left_date?: string;
  phone?: string;
  wage_type: 'daily' | 'hourly';
  rate: number;
  overtime_rate: number;
  standard_shift_hours: number;
  
  start_date: string;
  end_date: string;
  total_days_in_period: number;
  days_worked: number;
  total_hours_worked: number;
  total_regular_hours: number;
  total_overtime_hours: number;
  
  base_wage_amount: number;
  overtime_amount: number;
  bonus_amount: number;
  advances_deductions: number;
  net_payable: number;
  
  day_records: WagerDayRecord[];
  notes?: string;
}

export interface CalculateWagersParams {
  employees: any[];
  startDate: string;
  endDate: string;
  attendanceLogs: any[];
  holidays?: any[];
  weeklyOffs?: number[];
  shifts?: any[];
  employeeShifts?: Record<string, string>;
  org?: any;
  overrides?: Record<string, {
    rate?: number;
    overtime_rate?: number;
    bonus?: number;
    deductions?: number;
    notes?: string;
  }>;
}

export function calculateWagerSalaryForPeriod({
  employees,
  startDate,
  endDate,
  attendanceLogs,
  holidays = [],
  weeklyOffs = [0],
  shifts = [],
  employeeShifts = {},
  org,
  overrides = {},
}: CalculateWagersParams): WagerCalculatedSalary[] {
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  const intervalDays = eachDayOfInterval({ start, end });
  const totalDaysInPeriod = intervalDays.length;
  if (totalDaysInPeriod <= 0) return [];

  // Holiday lookup: date -> true
  const holMap: Record<string, boolean> = {};
  (holidays || []).forEach((h) => {
    if (h.date) holMap[h.date] = true;
  });

  // Build attendance lookup: empId|date -> log
  const attLogMap: Record<string, any> = {};
  (attendanceLogs || []).forEach((a) => {
    const d = a.date || a.attendance_date;
    if (d && a.employee_id) {
      const key = `${a.employee_id}|${d}`;
      const existing = attLogMap[key];
      const isHrOverviewRow = !!a.attendance_date && !a.date;
      if (!existing) {
        attLogMap[key] = { ...a };
      } else if (isHrOverviewRow) {
        const hrStatus = a.override_status || a.status;
        attLogMap[key] = {
          ...existing,
          ...(hrStatus ? { status: hrStatus, hr_override_applied: true } : {}),
          ...(a.hr_note ? { hr_note: a.hr_note } : {}),
          ...(a.notes ? { notes: a.notes } : {}),
        };
      } else {
        if (!existing.clock_out_time && a.clock_out_time) {
          attLogMap[key] = { ...existing, ...a, ...(existing.hr_override_applied ? { status: existing.status } : {}) };
        } else {
          if (a.is_auto_clock_out) existing.is_auto_clock_out = true;
          if (a.clock_out_location) existing.clock_out_location = a.clock_out_location;
        }
      }
    }
  });

  // Filter only wager employees
  const wagerEmps = employees.filter((e) => e.wage_type === 'daily' || e.wage_type === 'hourly');

  return wagerEmps.map((emp) => {
    const wageType: 'daily' | 'hourly' = emp.wage_type === 'hourly' ? 'hourly' : 'daily';
    const struct = parseEmployeeSalaryStructure(emp);
    const empOverride = overrides[emp.id] || {};
    const includeHolidays = !!struct.include_holidays_in_pay;

    const defaultRate = wageType === 'daily' 
      ? Number(emp.daily_rate || struct.daily_rate || (emp.monthly_salary ? +(emp.monthly_salary / 26).toFixed(2) : 500))
      : Number(emp.hourly_rate || struct.hourly_rate || (emp.monthly_salary ? +(emp.monthly_salary / (26 * 8)).toFixed(2) : 75));

    const rate = Number(empOverride.rate !== undefined ? empOverride.rate : defaultRate);

    // Standard shift hours
    const empShiftId = employeeShifts[emp.id];
    const shift = (shifts || []).find((s: any) => s.id === empShiftId);
    let standardShiftHours = 9;

    if (shift && shift.start_time && shift.end_time) {
      const [sh, sm] = shift.start_time.slice(0, 5).split(':').map(Number);
      const [eh, em] = shift.end_time.slice(0, 5).split(':').map(Number);
      const diffMins = (eh * 60 + em) - (sh * 60 + sm);
      if (diffMins > 0) {
        standardShiftHours = +(diffMins / 60).toFixed(2);
      }
    }

    const defaultOtRate = wageType === 'daily'
      ? +(rate / standardShiftHours).toFixed(2)
      : rate;
    const configuredOtRate = Number(struct?.overtime_rate_per_hour || emp.overtime_rate_per_hour || 0);
    const effectiveDefaultOtRate = configuredOtRate > 0 ? configuredOtRate : defaultOtRate;
    const overtimeRate = Number(empOverride.overtime_rate !== undefined ? empOverride.overtime_rate : effectiveDefaultOtRate);

    let daysWorked = 0;
    let totalHoursWorked = 0;
    let totalRegularHours = 0;
    let totalOvertimeHours = 0;
    let baseWageAmount = 0;

    const dayRecords: WagerDayRecord[] = [];
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const empStartStr = (emp.joining_date || emp.created_at || '').slice(0, 10);
    const empEndStr = emp.is_active === false
      ? (emp.salary_structure?.left_date || emp.updated_at || todayStr).slice(0, 10)
      : '';

    intervalDays.forEach((dayDate) => {
      const ds = format(dayDate, 'yyyy-MM-dd');
      if (ds > todayStr) return; // Future dates are locked and never counted
      if ((empStartStr && ds < empStartStr) || (empEndStr && ds > empEndStr)) return; // Outside employee's active employment window

      const dayName = format(dayDate, 'EEE');
      const isOff = org
        ? isEmployeeScheduledOff(emp, dayDate.getDay(), ds, { ...org, weekly_offs: weeklyOffs }).isOff
        : weeklyOffs.includes(dayDate.getDay());
      const isHoliday = !!holMap[ds];
      const log = attLogMap[`${emp.id}|${ds}`];

      let hoursWorked = 0;
      let regularHours = 0;
      let overtimeHours = 0;
      let dayAmount = 0;
      let dayStatus = (isOff || isHoliday) ? 'holiday' : (log?.status || 'absent');

      const NON_WORKED_STATUSES = ['absent', 'lwp', 'ncns', 'holiday'];
      const isHolidayPaid = includeHolidays && wageType === 'daily' && dayStatus === 'holiday' && log?.status !== 'absent' && log?.status !== 'lwp' && log?.status !== 'ncns';
      const isNonWorked = !isHolidayPaid && NON_WORKED_STATUSES.includes(String(dayStatus).toLowerCase());

      const isAuto = isAutoClockOut(log);
      if (!isNonWorked && log?.clock_in_time && log?.clock_out_time) {
        try {
          if (isAuto) {
            // System Auto Logout: calculate only from login time to shift end, NO overtime
            hoursWorked = calculateHoursLoginToShiftEnd(
              log.clock_in_time,
              ds,
              standardShiftHours,
              shift?.start_time,
              shift?.end_time
            );
          } else {
            const inTime = new Date(log.clock_in_time).getTime();
            const outTime = new Date(log.clock_out_time).getTime();
            const diffHrs = Math.max(0, (outTime - inTime) / (1000 * 60 * 60));
            hoursWorked = +diffHrs.toFixed(2);
          }
        } catch {}
      } else if (!isNonWorked && log?.clock_in_time && !log?.clock_out_time) {
        // If checked in only, assume standard hours or 8 hours
        hoursWorked = standardShiftHours;
      }

      if (!isNonWorked && (isHolidayPaid || hoursWorked > 0 || dayStatus === 'present' || dayStatus === 'late' || dayStatus === 'half_day' || dayStatus === 'wfh' || dayStatus === 'od' || dayStatus === 'on_duty')) {
        if (dayStatus === 'half_day') {
          daysWorked += 0.5;
          if (hoursWorked === 0) hoursWorked = +(standardShiftHours / 2).toFixed(2);
        } else {
          daysWorked += 1;
          if (hoursWorked === 0) hoursWorked = standardShiftHours;
          if (dayStatus === 'absent') dayStatus = 'present';
        }

        totalHoursWorked += hoursWorked;

        if (isAuto) {
          // On auto-logout days, overtime is NOT calculated
          regularHours = hoursWorked;
          overtimeHours = 0;
        } else if (hoursWorked > standardShiftHours) {
          regularHours = standardShiftHours;
          overtimeHours = +(hoursWorked - standardShiftHours).toFixed(2);
        } else {
          regularHours = hoursWorked;
          overtimeHours = 0;
        }

        totalRegularHours += regularHours;
        totalOvertimeHours += overtimeHours;

        if (wageType === 'daily') {
          dayAmount = dayStatus === 'half_day' ? +(rate * 0.5).toFixed(2) : rate;
        } else {
          dayAmount = +(regularHours * rate).toFixed(2);
        }

        baseWageAmount += dayAmount;
      }

      dayRecords.push({
        date: ds,
        day_name: dayName,
        status: dayStatus,
        clock_in: log?.clock_in_time || null,
        clock_out: log?.clock_out_time || null,
        hours_worked: hoursWorked,
        regular_hours: regularHours,
        overtime_hours: overtimeHours,
        day_amount: dayAmount,
      });
    });

    const overtimeAmount = +(totalOvertimeHours * overtimeRate).toFixed(2);
    const bonusAmount = Number(empOverride.bonus ?? 0);
    const structAdvanceDeduction = getMonthlyAdvanceDeduction(struct, endDate.slice(0, 7));
    const advancesDeductions = empOverride.deductions !== undefined ? Number(empOverride.deductions) : structAdvanceDeduction;

    const netPayable = Math.max(0, +(baseWageAmount + overtimeAmount + bonusAmount - advancesDeductions).toFixed(2));

    return {
      employee_id: emp.id,
      employee_name: emp.name,
      employee_code: emp.employee_code || '',
      designation: emp.designation || '',
      is_active: emp.is_active !== false,
      left_date: emp.is_active === false ? (struct.left_date || emp.updated_at || '') : undefined,
      phone: emp.phone || '',
      wage_type: wageType,
      rate,
      overtime_rate: overtimeRate,
      standard_shift_hours: standardShiftHours,
      
      start_date: startDate,
      end_date: endDate,
      total_days_in_period: totalDaysInPeriod,
      days_worked: +daysWorked.toFixed(1),
      total_hours_worked: +totalHoursWorked.toFixed(2),
      total_regular_hours: +totalRegularHours.toFixed(2),
      total_overtime_hours: +totalOvertimeHours.toFixed(2),
      
      base_wage_amount: +baseWageAmount.toFixed(2),
      overtime_amount: overtimeAmount,
      bonus_amount: bonusAmount,
      advances_deductions: advancesDeductions,
      net_payable: netPayable,
      
      day_records: dayRecords,
      notes: empOverride.notes || '',
    };
  });
}
