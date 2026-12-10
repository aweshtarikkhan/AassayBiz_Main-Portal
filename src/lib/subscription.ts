export type PlanType = 'free' | 'accounting' | 'hr' | 'crm' | 'promotion' | 'suite';
export type ModuleType = 'accounting' | 'hr' | 'crm' | 'promotion' | 'admin' | 'outreach';

export const PLAN_NAMES: Record<string, string> = {
  free: 'Business Starter',
  plan_1: 'Business Starter',
  accounting: 'Business Accounting',
  plan_2: 'Business Accounting',
  hr: 'Business HR',
  plan_4: 'Business HR',
  crm: 'Business CRM',
  plan_5: 'Business CRM',
  promotion: 'Business Promotion',
  plan_6: 'Business Promotion',
  suite: 'Business Suite',
  plan_3: 'Business Suite',
};

export function normalizePlanKey(plan: string = ''): string {
  const p = String(plan || '').toLowerCase().trim();
  if (p.includes('suite') || p.includes('plan_3') || p.includes('flagship') || p.includes('enterprise')) return 'suite';
  if (p.includes('hr') || p.includes('plan_4') || p.includes('people')) return 'hr';
  if (p.includes('accounting') || p.includes('plan_2') || p.includes('sales')) return 'accounting';
  if (p.includes('crm') || p.includes('plan_5')) return 'crm';
  if (p.includes('promotion') || p.includes('marketing') || p.includes('plan_6')) return 'promotion';
  if (p.includes('free') || p.includes('plan_1') || p.includes('starter')) return 'free';
  return p || 'free';
}

export function getPlanDisplayName(plan: string = 'free', employeeLimit?: number | null): string {
  const p = normalizePlanKey(plan);
  if (p === 'free') {
    if (typeof employeeLimit === 'number' && employeeLimit > 4) {
      return 'Business Suite';
    }
    if (typeof employeeLimit === 'number' && employeeLimit > 3) {
      return 'Business Accounting';
    }
    return 'Business Starter';
  }
  return PLAN_NAMES[p] || 'Business Suite';
}

/**
 * Check if the given plan has full access to a specific module.
 */
export function hasModuleAccess(plan: string = 'free', module: ModuleType): boolean {
  const p = normalizePlanKey(plan);
  if (p === 'suite') return true;
  if (p === module) return true;

  switch (module) {
    case 'accounting':
      return true; // Accounting & Invoices is visible to all plans, limits apply on free plan
    case 'hr':
      return true; // HR is visible to all plans, limits apply instead
    case 'crm':
      return true; // CRM is visible to all plans, limits apply instead
    case 'promotion':
      return p !== 'free'; // Business Promotion max features locked on Free Plan
    case 'outreach':
      return p !== 'free'; // Business Integration requires paid plan
    case 'admin':
      return p !== 'free';
    default:
      return true;
  }
}

/**
 * Calculates the exact employee limit for a given plan configuration.
 * 
 * Rules:
 * 1. Base Plan Limits:
 *    - Business Starter (Free): 3 employees
 *    - Business Accounting: 3 employees
 *    - Business CRM: 3 employees
 *    - Business Promotion: 3 employees
 *    - Business HR: 10 employees (expandable via add-on)
 *    - Business Suite: 10 employees (expandable via add-on)
 * 
 * 2. No Accidental Summing:
 *    Even if multiple plans are active (or Business Suite is active),
 *    limits are NOT summed up.
 *    The highest base limit among active tiers applies (10 for Suite/HR).
 * 
 * 3. Dynamic Capacity Expansion:
 *    Extra employee capacity can be purchased/applied
 *    for Business HR or Business Suite. Other plans (Accounting, Free, CRM, Promotion)
 *    are strictly capped at 3 employees.
 */
export function calculateEmployeeLimit(planStr: string = 'free', purchasedLimit?: number | null): number {
  const p = normalizePlanKey(planStr);

  // Base employee limits:
  // Business Suite & Business HR: 10 base employees
  // Business Accounting, Starter, CRM, Promotion: 3 base employees
  let baseLimit = 3;
  if (p === 'suite' || p === 'hr') {
    baseLimit = 10;
  } else {
    baseLimit = 3;
  }

  // Self-heal: If plan was marked 'free' but has purchased capacity (>4), it's Suite/HR scale
  if (p === 'free' && typeof purchasedLimit === 'number' && purchasedLimit > 4) {
    baseLimit = 10;
  }

  // Extra employee capacity add-ons or purchased limits:
  if (typeof purchasedLimit === 'number' && purchasedLimit > baseLimit) {
    return purchasedLimit;
  }

  return baseLimit;
}

/**
 * Limits for the Free Plan
 */
export const FREE_PLAN_LIMITS = {
  invoices: 100,
  estimates: 100,
  bills: 100,
  purchase_orders: 100,
  employees: 3,
  leads: 50,
  platform_users: 0,
  outreach_messages: 0,
};

export const PAID_PLAN_LIMITS = {
  employees: 5,
  platform_users_suite: 5,
  platform_users_standard: 3,
  outreach_messages: 500,
};

/**
 * Check if the current plan or active modular plans include Business Suite or Business CRM.
 * - Business Suite & Business CRM: Unlimited Leads
 * - Other plans (Starter/Free, Accounting, HR, Promotion): 50 leads maximum
 */
export function hasUnlimitedLeads(planStr: string = '', activePlans: string[] = []): boolean {
  if (Array.isArray(activePlans) && activePlans.length > 0) {
    const hasActiveCrmOrSuite = activePlans.some(p => {
      const norm = normalizePlanKey(p);
      return norm === 'suite' || norm === 'crm';
    });
    if (hasActiveCrmOrSuite) return true;
  }
  const p = String(planStr || '').toLowerCase();
  return (
    p.includes('suite') ||
    p.includes('crm') ||
    p.includes('plan_3') ||
    p.includes('plan_5') ||
    p.includes('flagship') ||
    p.includes('enterprise')
  );
}

export function getLeadLimit(planStr: string = '', activePlans: string[] = []): number {
  return hasUnlimitedLeads(planStr, activePlans) ? Infinity : 50;
}

/**
 * Check if the current plan or active modular plans include Business Suite or Business Accounting.
 * - Business Suite & Business Accounting: Unlimited Invoices, Quotations, PI (Bills), PO
 * - Other plans (Starter/Free, HR, CRM, Promotion): 100 maximum
 */
export function hasUnlimitedInvoices(planStr: string = '', activePlans: string[] = []): boolean {
  if (Array.isArray(activePlans) && activePlans.length > 0) {
    const hasActiveAccountingOrSuite = activePlans.some(p => {
      const norm = normalizePlanKey(p);
      return norm === 'suite' || norm === 'accounting';
    });
    if (hasActiveAccountingOrSuite) return true;
  }
  const p = String(planStr || '').toLowerCase();
  return (
    p.includes('suite') ||
    p.includes('accounting') ||
    p.includes('plan_2') ||
    p.includes('plan_3') ||
    p.includes('flagship') ||
    p.includes('enterprise')
  );
}

export function getInvoiceLimit(planStr: string = '', activePlans: string[] = []): number {
  return hasUnlimitedInvoices(planStr, activePlans) ? Infinity : 100;
}

export function hasUnlimitedEstimates(planStr: string = '', activePlans: string[] = []): boolean {
  return hasUnlimitedInvoices(planStr, activePlans);
}

export function getEstimateLimit(planStr: string = '', activePlans: string[] = []): number {
  return hasUnlimitedEstimates(planStr, activePlans) ? Infinity : 100;
}

export function hasUnlimitedBills(planStr: string = '', activePlans: string[] = []): boolean {
  return hasUnlimitedInvoices(planStr, activePlans);
}

export function getBillLimit(planStr: string = '', activePlans: string[] = []): number {
  return hasUnlimitedBills(planStr, activePlans) ? Infinity : 100;
}

export function hasUnlimitedPurchaseOrders(planStr: string = '', activePlans: string[] = []): boolean {
  return hasUnlimitedInvoices(planStr, activePlans);
}

export function getPurchaseOrderLimit(planStr: string = '', activePlans: string[] = []): number {
  return hasUnlimitedPurchaseOrders(planStr, activePlans) ? Infinity : 100;
}

/**
 * Platform Access / Team Sharing:
 * - Free Plan: NO access (0 users allowed, cannot invite or share platform)
 * - Business Suite: 5 users (extra ₹99/mo)
 * - Standard Paid: 3 users
 */
export function canSharePlatform(planStr: string = '', activePlans: string[] = []): boolean {
  const p = normalizePlanKey(planStr);
  if (p === 'free') {
    if (Array.isArray(activePlans) && activePlans.some(ap => normalizePlanKey(ap) !== 'free')) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Direct Email / WhatsApp document sending:
 * - Free Plan: Locked (requires upgrade)
 * - Paid Plans: Allowed
 */
export function canSendDirectEmailOrWhatsApp(planStr: string = '', activePlans: string[] = []): boolean {
  const p = normalizePlanKey(planStr);
  if (p === 'free') {
    if (Array.isArray(activePlans) && activePlans.some(ap => normalizePlanKey(ap) !== 'free')) {
      return true;
    }
    return false;
  }
  return true;
}


/**
 * Add-on Monthly Rates (Add-ons always bill at flat monthly rate × billing months;
 * e.g. × 12 for a full yearly cycle, or prorated to remaining months mid-cycle)
 */
export const PLATFORM_ADDON_COST_PER_MONTH = 99;
export const HR_EXTRA_EMPLOYEE_COST_PER_MONTH = 49;
export const TASK_ADDON_COST_PER_MONTH = 99;
export const EXPENSE_ADDON_COST_PER_MONTH = 499;

/**
 * CRM Portal Access Limits:
 * - Included in CRM / Suite plan: 2 Sales Team portal logins
 * - Additional Sales Team Member login: ₹99/month per member (₹99 × 12 = ₹1,188/year)
 */
export const CRM_BASE_PORTAL_USERS_LIMIT = 2;
export const CRM_ADDITIONAL_USER_COST_PER_MONTH = 99;

export function getCrmPortalUserLimit(purchasedCrmLimit?: number | null): number {
  if (typeof purchasedCrmLimit === 'number' && purchasedCrmLimit > CRM_BASE_PORTAL_USERS_LIMIT) {
    return purchasedCrmLimit;
  }
  return CRM_BASE_PORTAL_USERS_LIMIT;
}

function toLocalCalendarDate(input: string | Date): Date | null {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnly) {
      return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    }
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function addCalendarMonthsClamped(baseDate: Date, monthsToAdd: number): Date {
  const targetMonthIndex = baseDate.getMonth() + monthsToAdd;
  const targetYear = baseDate.getFullYear() + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(baseDate.getDate(), daysInTargetMonth);
  return new Date(targetYear, normalizedMonth, clampedDay);
}

/**
 * Calculates how many billing months remain until the main plan expires.
 * Example: Plan bought 10 Oct 2026 expiring 09 Oct 2027 -> add-on bought 15 Nov 2026 -> 11 months.
 */
export function calculateRemainingAddonMonths(
  periodEnd: string | Date | null | undefined,
  billingCycle: 'monthly' | 'yearly',
  referenceDate: string | Date = new Date()
): number {
  const maxMonths = billingCycle === 'monthly' ? 1 : 12;
  if (!periodEnd) return maxMonths;

  const endDay = toLocalCalendarDate(periodEnd);
  const startDay = toLocalCalendarDate(referenceDate);
  if (!endDay || !startDay) return maxMonths;

  if (endDay.getTime() <= startDay.getTime()) {
    return 1;
  }

  let fullMonths = 0;
  while (fullMonths < maxMonths) {
    const nextCursor = addCalendarMonthsClamped(startDay, fullMonths + 1);
    if (nextCursor.getTime() <= endDay.getTime()) {
      fullMonths += 1;
    } else {
      break;
    }
  }

  const cursor = addCalendarMonthsClamped(startDay, fullMonths);
  const hasPartialMonth = cursor.getTime() < endDay.getTime();
  const computedMonths = hasPartialMonth ? fullMonths + 1 : fullMonths;

  return Math.max(1, Math.min(maxMonths, computedMonths));
}

export function calculateAddonTotalCost(
  count: number,
  monthlyRate: number,
  billingMonths: number
): number {
  if (!count || count <= 0) return 0;
  return count * monthlyRate * Math.max(1, billingMonths);
}

/**
 * Single source of truth for whether Task Management & HR Expense Management
 * are enabled for an organization (via Add-on purchase or Platform Admin grant).
 * Used identically across AppLayout, App.tsx, AppSidebar, EmployeesPage, TasksPage, and HRExpensesPage.
 */
export function resolveOrgModuleAccess(
  org: any,
  featureStore?: {
    taskManagementEnabled?: boolean;
    taskEmployeeLimit?: number | null;
    expenseManagementEnabled?: boolean;
    expenseEmployeeLimit?: number | null;
  }
) {
  const prefs = org?.invoice_preferences || {};

  const taskEnabledFlag =
    prefs.task_management_enabled !== undefined
      ? Boolean(prefs.task_management_enabled)
      : Boolean(featureStore?.taskManagementEnabled);

  const taskLimit =
    prefs.task_employee_limit !== undefined && prefs.task_employee_limit !== null
      ? Number(prefs.task_employee_limit)
      : Number(featureStore?.taskEmployeeLimit ?? 0);

  const expenseEnabledFlag =
    prefs.expense_management_enabled !== undefined
      ? Boolean(prefs.expense_management_enabled)
      : Boolean(featureStore?.expenseManagementEnabled);

  const expenseLimit =
    prefs.expense_employee_limit !== undefined && prefs.expense_employee_limit !== null
      ? Number(prefs.expense_employee_limit)
      : Number(featureStore?.expenseEmployeeLimit ?? 0);

  const taskNotExpired =
    !prefs.task_management_expires_at ||
    new Date(prefs.task_management_expires_at).getTime() > Date.now();

  const expenseNotExpired =
    !prefs.expense_management_expires_at ||
    new Date(prefs.expense_management_expires_at).getTime() > Date.now();

  return {
    isTaskEnabled: taskEnabledFlag && taskLimit > 0 && taskNotExpired,
    taskLimit,
    isExpenseEnabled: expenseEnabledFlag && expenseLimit > 0 && expenseNotExpired,
    expenseLimit,
  };
}
