export type EmployeeScheduleMode = "roster" | "weekly_off" | "both";
export type HolidayWorkReward = "none" | "comp_off" | "leave_credit";
export type HolidayLeaveType = "comp_off" | "casual" | "sick" | "el_pl";

export interface AttendanceRosterConfig {
  roster_enabled: boolean;
  keep_weekly_off_with_roster: boolean;
  employee_schedule_modes: Record<string, EmployeeScheduleMode>;
  roster_off_dates: Record<string, string[]>;
  holiday_work_reward: HolidayWorkReward;
  holiday_work_leave_type: HolidayLeaveType;
  credited_holiday_logs?: Record<string, boolean>;
}

export const DEFAULT_ATTENDANCE_ROSTER_CONFIG: AttendanceRosterConfig = {
  roster_enabled: false,
  keep_weekly_off_with_roster: false,
  employee_schedule_modes: {},
  roster_off_dates: {},
  holiday_work_reward: "none",
  holiday_work_leave_type: "comp_off",
  credited_holiday_logs: {},
};

export function getAttendanceRosterConfig(org: any): AttendanceRosterConfig {
  const raw = org?.address?.attendance_roster_config;
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_ATTENDANCE_ROSTER_CONFIG };
  }
  return {
    roster_enabled: !!raw.roster_enabled,
    keep_weekly_off_with_roster: !!raw.keep_weekly_off_with_roster,
    employee_schedule_modes:
      raw.employee_schedule_modes && typeof raw.employee_schedule_modes === "object"
        ? raw.employee_schedule_modes
        : {},
    roster_off_dates:
      raw.roster_off_dates && typeof raw.roster_off_dates === "object"
        ? raw.roster_off_dates
        : {},
    holiday_work_reward:
      raw.holiday_work_reward === "comp_off" || raw.holiday_work_reward === "leave_credit"
        ? raw.holiday_work_reward
        : "none",
    holiday_work_leave_type:
      raw.holiday_work_leave_type === "casual" ||
      raw.holiday_work_leave_type === "sick" ||
      raw.holiday_work_leave_type === "el_pl"
        ? raw.holiday_work_leave_type
        : "comp_off",
    credited_holiday_logs:
      raw.credited_holiday_logs && typeof raw.credited_holiday_logs === "object"
        ? raw.credited_holiday_logs
        : {},
  };
}

/**
 * Determines whether a specific date is a scheduled Week-Off / Roster-Off for an employee.
 * - When Roster is OFF: uses company/individual Weekly Offs.
 * - When Roster is ON: respects per-employee mode ('roster', 'weekly_off', 'both')
 *   and the global 'keep_weekly_off_with_roster' toggle.
 */
export function isEmployeeScheduledOff(
  emp: any,
  dayOfWeek: number,
  dateStr: string,
  org: any,
  configOverride?: AttendanceRosterConfig
): { isWeeklyOff: boolean; isRosterOff: boolean; isOff: boolean } {
  const cfg = configOverride || getAttendanceRosterConfig(org);
  const orgWeeklyOffs: number[] = Array.isArray(org?.weekly_offs) ? org.weekly_offs : [0];
  const effectiveWeeklyOffs: number[] =
    org?.enable_individual_week_offs && Array.isArray(emp?.weekly_offs) && emp.weekly_offs.length > 0
      ? emp.weekly_offs
      : orgWeeklyOffs;

  const matchesFixedWeeklyOff = effectiveWeeklyOffs.includes(dayOfWeek);

  if (!cfg.roster_enabled) {
    return {
      isWeeklyOff: matchesFixedWeeklyOff,
      isRosterOff: false,
      isOff: matchesFixedWeeklyOff,
    };
  }

  const mode: EmployeeScheduleMode = cfg.employee_schedule_modes[emp?.id] || "roster";
  const empRosterDates = Array.isArray(cfg.roster_off_dates[emp?.id]) ? cfg.roster_off_dates[emp.id] : [];
  const matchesRosterOff = empRosterDates.includes(dateStr);

  if (mode === "weekly_off") {
    return {
      isWeeklyOff: matchesFixedWeeklyOff,
      isRosterOff: false,
      isOff: matchesFixedWeeklyOff,
    };
  }

  if (mode === "both") {
    return {
      isWeeklyOff: matchesFixedWeeklyOff,
      isRosterOff: matchesRosterOff,
      isOff: matchesFixedWeeklyOff || matchesRosterOff,
    };
  }

  // mode === "roster"
  const includeWeekly = !!cfg.keep_weekly_off_with_roster && matchesFixedWeeklyOff;
  return {
    isWeeklyOff: includeWeekly,
    isRosterOff: matchesRosterOff,
    isOff: matchesRosterOff || includeWeekly,
  };
}
