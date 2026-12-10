import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Clock,
  CalendarOff,
  Users,
  Plus,
  Trash2,
  Save,
  Sliders,
  CheckCircle2,
  Info,
} from "lucide-react";
import {
  PayrollRuleProfile,
  PayrollRulesConfig,
  SandwichLeaveMode,
  DEFAULT_PAYROLL_RULE,
  DEFAULT_PAYROLL_RULES_CONFIG,
} from "@/lib/salary-calculator";

interface PayrollSettingsTabProps {
  employees: any[];
  config: PayrollRulesConfig;
  onSaveConfig: (nextConfig: PayrollRulesConfig) => Promise<void>;
  saving: boolean;
}

export function PayrollSettingsTab({
  employees,
  config,
  onSaveConfig,
  saving,
}: PayrollSettingsTabProps) {
  const [draft, setDraft] = useState<PayrollRulesConfig>(() => ({
    default_rule: { ...DEFAULT_PAYROLL_RULE, ...(config?.default_rule || {}) },
    custom_rules: (config?.custom_rules || []).map((r) => ({ ...DEFAULT_PAYROLL_RULE, ...r })),
    employee_rule_map: { ...(config?.employee_rule_map || {}) },
  }));

  const [selectedRuleId, setSelectedRuleId] = useState<string>("default");
  const [empSearch, setEmpSearch] = useState("");

  useEffect(() => {
    setDraft({
      default_rule: { ...DEFAULT_PAYROLL_RULE, ...(config?.default_rule || {}) },
      custom_rules: (config?.custom_rules || []).map((r) => ({ ...DEFAULT_PAYROLL_RULE, ...r })),
      employee_rule_map: { ...(config?.employee_rule_map || {}) },
    });
  }, [config]);

  const activeRule: PayrollRuleProfile =
    selectedRuleId === "default"
      ? draft.default_rule
      : draft.custom_rules.find((r) => r.id === selectedRuleId) || draft.default_rule;

  const updateActiveRule = (patch: Partial<PayrollRuleProfile>) => {
    if (selectedRuleId === "default") {
      setDraft((prev) => ({
        ...prev,
        default_rule: { ...prev.default_rule, ...patch },
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        custom_rules: prev.custom_rules.map((r) =>
          r.id === selectedRuleId ? { ...r, ...patch } : r
        ),
      }));
    }
  };

  const handleAddCustomRule = () => {
    const id = `rule_${Date.now()}`;
    const newRule: PayrollRuleProfile = {
      ...DEFAULT_PAYROLL_RULE,
      id,
      name: `Custom Rule ${draft.custom_rules.length + 1}`,
    };
    setDraft((prev) => ({
      ...prev,
      custom_rules: [...prev.custom_rules, newRule],
    }));
    setSelectedRuleId(id);
  };

  const handleDeleteCustomRule = (ruleId: string) => {
    setDraft((prev) => {
      const nextMap = { ...prev.employee_rule_map };
      Object.keys(nextMap).forEach((empId) => {
        if (nextMap[empId] === ruleId) delete nextMap[empId];
      });
      return {
        ...prev,
        custom_rules: prev.custom_rules.filter((r) => r.id !== ruleId),
        employee_rule_map: nextMap,
      };
    });
    if (selectedRuleId === ruleId) setSelectedRuleId("default");
  };

  const setEmployeeRule = (empId: string, ruleId: string) => {
    setDraft((prev) => {
      const nextMap = { ...prev.employee_rule_map };
      if (ruleId === "default") {
        delete nextMap[empId];
      } else {
        nextMap[empId] = ruleId;
      }
      return { ...prev, employee_rule_map: nextMap };
    });
  };

  const filteredEmployees = employees.filter((e) => {
    if (!empSearch.trim()) return true;
    const q = empSearch.toLowerCase();
    return (
      (e.name || "").toLowerCase().includes(q) ||
      (e.employee_code || "").toLowerCase().includes(q) ||
      (e.designation || "").toLowerCase().includes(q)
    );
  });

  const halfDayPresetValue =
    activeRule.half_day_deduction_days === 0.5
      ? "0.5"
      : activeRule.half_day_deduction_days === 1
      ? "1"
      : activeRule.half_day_deduction_days === 0
      ? "0"
      : "custom";

  return (
    <div className="space-y-5">
      {/* Header */}
      <Card className="border-slate-200 dark:border-slate-800 shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
          <div>
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Sliders className="w-5 h-5 text-blue-600" />
              Payroll Rules & Deduction Settings
            </CardTitle>
            <CardDescription className="mt-1">
              Set company-wide rules or create custom rules for Half-Day, Late Coming, and Sandwich Leave, and assign them to specific employees.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleAddCustomRule}>
              <Plus className="w-4 h-4 mr-1.5" />
              New Custom Rule
            </Button>
            <Button
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => onSaveConfig(draft)}
              disabled={saving}
            >
              <Save className="w-4 h-4 mr-1.5" />
              {saving ? "Saving..." : "Save Payroll Rules"}
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* Rule Profiles Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedRuleId("default")}
          className={`px-3.5 py-2 rounded-lg border text-sm font-medium transition-all flex items-center gap-2 ${
            selectedRuleId === "default"
              ? "bg-blue-600 text-white border-blue-600 shadow-sm"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-300"
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {draft.default_rule.name || "Company Standard Rule"}
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
            Default
          </Badge>
        </button>

        {draft.custom_rules.map((r) => {
          const assignedCount = Object.values(draft.employee_rule_map).filter(
            (id) => id === r.id
          ).length;
          return (
            <div key={r.id} className="flex items-center">
              <button
                type="button"
                onClick={() => setSelectedRuleId(r.id)}
                className={`px-3.5 py-2 rounded-lg border text-sm font-medium transition-all flex items-center gap-2 ${
                  selectedRuleId === r.id
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-300"
                }`}
              >
                <span>{r.name}</span>
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                  {assignedCount} staff
                </Badge>
              </button>
            </div>
          );
        })}
      </div>

      {/* Active Rule Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left Column: Rule Name + Half-Day + Late Coming */}
        <div className="space-y-5">
          {/* Rule Name */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base font-semibold">
                  Editing: {activeRule.name}
                </CardTitle>
                {selectedRuleId !== "default" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 h-8"
                    onClick={() => handleDeleteCustomRule(selectedRuleId)}
                  >
                    <Trash2 className="w-4 h-4 mr-1" />
                    Delete Rule
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground">Rule Name</Label>
                <Input
                  value={activeRule.name}
                  onChange={(e) => updateActiveRule({ name: e.target.value })}
                  placeholder="e.g. Standard Staff Rule, Field Team Rule"
                  className="mt-1"
                />
              </div>
            </CardContent>
          </Card>

          {/* Half-Day Deduction Rule */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                Half-Day Deduction Rule
              </CardTitle>
              <CardDescription>
                Choose how much salary/day is deducted when an employee is marked Half Day.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label className="text-xs font-medium">
                  Free Half-Days Allowed per Month (No Deduction)
                </Label>
                <div className="flex items-center gap-2 mt-1">
                  <Input
                    type="number"
                    min={0}
                    max={31}
                    value={activeRule.half_day_grace_count ?? 0}
                    onChange={(e) =>
                      updateActiveRule({
                        half_day_grace_count: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      })
                    }
                    className="w-28"
                  />
                  <span className="text-xs text-muted-foreground">
                    half-day(s)/month will have full pay (0 deduction)
                  </span>
                </div>
              </div>

              <div>
                <Label className="text-xs font-medium mb-1.5 block">
                  Deduction After Free Limit
                </Label>
                <div className="grid grid-cols-2 gap-2">
                {[
                  { val: "0.5", label: "0.5 Day Cut (Standard)", desc: "50% day salary paid" },
                  { val: "1", label: "1.0 Day Cut (Full LOP)", desc: "Full day deducted" },
                  { val: "0", label: "0 Day Cut (Paid)", desc: "No salary deduction" },
                  { val: "custom", label: "Custom Days Cut", desc: "Set any fraction (e.g. 0.25)" },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => {
                      if (opt.val !== "custom") {
                        updateActiveRule({ half_day_deduction_days: Number(opt.val) });
                      } else if (halfDayPresetValue !== "custom") {
                        updateActiveRule({ half_day_deduction_days: 0.25 });
                      }
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-all ${
                      halfDayPresetValue === opt.val
                        ? "border-blue-600 bg-blue-50/70 dark:bg-blue-950/40"
                        : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] text-muted-foreground">{opt.desc}</div>
                  </button>
                ))}
              </div>

              {halfDayPresetValue === "custom" && (
                <div className="pt-1">
                  <Label className="text-xs">Custom Deduction per Half Day (in days, 0 to 1)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={activeRule.half_day_deduction_days}
                    onChange={(e) =>
                      updateActiveRule({
                        half_day_deduction_days: Math.min(1, Math.max(0, Number(e.target.value) || 0)),
                      })
                    }
                    className="mt-1 w-40"
                  />
                </div>
              )}
              </div>
            </CardContent>
          </Card>

          {/* Late Coming Deduction Rule */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Clock className="w-4 h-4 text-rose-600" />
                Late Coming Deduction Rule
              </CardTitle>
              <CardDescription>
                Set how many late arrivals per month are allowed free without deduction, and what happens after that.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label className="text-xs font-medium">
                  Free Late Comings Allowed per Month (No Deduction)
                </Label>
                <div className="flex items-center gap-2 mt-1">
                  <Input
                    type="number"
                    min={0}
                    max={31}
                    value={activeRule.late_grace_count}
                    onChange={(e) =>
                      updateActiveRule({
                        late_grace_count: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      })
                    }
                    className="w-28"
                  />
                  <span className="text-xs text-muted-foreground">
                    late(s)/month will have ₹0 / 0 day deduction
                  </span>
                </div>
              </div>

              <div>
                <Label className="text-xs font-medium">Deduction After Free Limit</Label>
                <Select
                  value={activeRule.late_deduction_mode}
                  onValueChange={(v: any) => updateActiveRule({ late_deduction_mode: v })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No Deduction (Late is Always Paid)</SelectItem>
                    <SelectItem value="per_n_lates">Every N Lates = Cut Days (e.g. 3 Lates = Half Day)</SelectItem>
                    <SelectItem value="per_late_day">Every Single Extra Late = Cut Days</SelectItem>
                    <SelectItem value="fixed_amount">Fixed ₹ Fine per Extra Late</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {activeRule.late_deduction_mode === "per_n_lates" && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border">
                  <div>
                    <Label className="text-xs">Every N Extra Lates</Label>
                    <Input
                      type="number"
                      min={1}
                      max={31}
                      value={activeRule.late_every_n}
                      onChange={(e) =>
                        updateActiveRule({ late_every_n: Math.max(1, Math.floor(Number(e.target.value) || 1)) })
                      }
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Deduct Days</Label>
                    <Input
                      type="number"
                      min={0}
                      max={5}
                      step={0.25}
                      value={activeRule.late_deduct_days}
                      onChange={(e) =>
                        updateActiveRule({ late_deduct_days: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-1"
                    />
                  </div>
                  <p className="col-span-2 text-[11px] text-muted-foreground">
                    Example: If free limit is {activeRule.late_grace_count}, and employee is late {activeRule.late_grace_count + activeRule.late_every_n} times → {activeRule.late_deduct_days} day(s) salary deducted.
                  </p>
                </div>
              )}

              {activeRule.late_deduction_mode === "per_late_day" && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border">
                  <Label className="text-xs">Days Deducted Per Extra Late</Label>
                  <Input
                    type="number"
                    min={0}
                    max={2}
                    step={0.1}
                    value={activeRule.late_deduct_days}
                    onChange={(e) =>
                      updateActiveRule({ late_deduct_days: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-1 w-32"
                  />
                </div>
              )}

              {activeRule.late_deduction_mode === "fixed_amount" && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border">
                  <Label className="text-xs">Fixed Deduction Amount (₹) Per Extra Late</Label>
                  <Input
                    type="number"
                    min={0}
                    step={10}
                    value={activeRule.late_fixed_amount}
                    onChange={(e) =>
                      updateActiveRule({ late_fixed_amount: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-1 w-40"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Sandwich Leave Rule */}
        <div className="space-y-5">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <CalendarOff className="w-4 h-4 text-purple-600" />
                Sandwich Leave & Week-Off Rule
              </CardTitle>
              <CardDescription>
                Decide whether company Week-Offs (e.g. Sat/Sun) or Holidays next to Leaves stay Paid Holidays or count as Leave.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                {
                  mode: "never" as SandwichLeaveMode,
                  title: "Always Paid Holiday (No Sandwich Rule)",
                  example:
                    "Even if employee takes Leave Mon–Fri AND Monday (or Present Fri + Leave Mon), Sat & Sun always stay Paid Holidays.",
                },
                {
                  mode: "both_sides" as SandwichLeaveMode,
                  title: "Sandwich Rule — Only When Leave on Both Sides",
                  example:
                    "Leave Mon–Fri + Sat/Sun Off + Leave Mon → Sat & Sun become Leave (LOP). If Present on Fri + Leave Mon → Sat & Sun stay Paid Holidays.",
                },
                {
                  mode: "either_side" as SandwichLeaveMode,
                  title: "Strict Adjacent Rule — Leave on Either Side",
                  example:
                    "If employee is on Leave/Absent on Friday OR Monday (even Present Fri + Leave Mon), Sat & Sun in between also become Leave (LOP).",
                },
              ].map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => updateActiveRule({ sandwich_mode: opt.mode })}
                  className={`w-full p-3.5 rounded-xl border text-left transition-all ${
                    activeRule.sandwich_mode === opt.mode
                      ? "border-purple-600 bg-purple-50/60 dark:bg-purple-950/30 ring-1 ring-purple-600"
                      : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{opt.title}</span>
                    {activeRule.sandwich_mode === opt.mode && (
                      <Badge className="bg-purple-600 text-white text-[10px]">Active</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    {opt.example}
                  </p>
                </button>
              ))}

              {activeRule.sandwich_mode !== "never" && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border mt-2">
                  <div className="pr-3">
                    <div className="text-xs font-semibold">
                      Trigger Sandwich on Approved Paid Leaves too
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      ON: Both Approved Leave & Absent trigger sandwich. OFF: Only Absent / Unpaid LWP triggers sandwich.
                    </div>
                  </div>
                  <Switch
                    checked={activeRule.sandwich_include_paid_leaves}
                    onCheckedChange={(v) =>
                      updateActiveRule({ sandwich_include_paid_leaves: v })
                    }
                  />
                </div>
              )}

              <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-300">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Click <strong>Save Payroll Rules</strong> at the top after making changes so calculations in Monthly Salaried & Exports update immediately.
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Per-Employee Rule Assignment */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              Assign Rules per Employee
            </CardTitle>
            <CardDescription>
              By default every employee uses <strong>{draft.default_rule.name}</strong>. Override any employee to use a different custom rule.
            </CardDescription>
          </div>
          <Input
            placeholder="Search employee..."
            value={empSearch}
            onChange={(e) => setEmpSearch(e.target.value)}
            className="w-full sm:w-64 h-9 text-xs"
          />
        </CardHeader>
        <CardContent>
          {draft.custom_rules.length === 0 ? (
            <div className="text-sm text-muted-foreground py-4 text-center border border-dashed rounded-lg">
              Currently all employees use <strong>{draft.default_rule.name}</strong>. Click <strong>+ New Custom Rule</strong> above to create separate rules for specific employees.
            </div>
          ) : (
            <div className="divide-y rounded-lg border">
              {filteredEmployees.map((emp) => {
                const assignedId = draft.employee_rule_map[emp.id] || "default";
                return (
                  <div
                    key={emp.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">{emp.name}</span>
                      {emp.is_active === false && (
                        <Badge variant="outline" className="text-[10px] bg-slate-100 text-slate-600 border-slate-300">
                          Left
                        </Badge>
                      )}
                      {emp.designation && (
                        <span className="text-xs text-muted-foreground">• {emp.designation}</span>
                      )}
                    </div>
                    <Select
                      value={assignedId}
                      onValueChange={(v) => setEmployeeRule(emp.id, v)}
                    >
                      <SelectTrigger className="w-full sm:w-64 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="default">
                          {draft.default_rule.name} (Default)
                        </SelectItem>
                        {draft.custom_rules.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
