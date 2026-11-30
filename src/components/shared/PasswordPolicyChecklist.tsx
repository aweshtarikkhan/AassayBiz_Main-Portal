import { CheckCircle2, Circle, Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { evaluatePasswordPolicy } from "@/lib/password-policy";

interface PasswordPolicyChecklistProps {
  password: string;
}

export function PasswordPolicyChecklist({ password }: PasswordPolicyChecklistProps) {
  const status = evaluatePasswordPolicy(password);

  const rules = [
    { key: "minLength", label: "Minimum 8 characters", met: status.minLength },
    { key: "hasUpper", label: "One uppercase letter (A-Z)", met: status.hasUpper },
    { key: "hasLower", label: "One lowercase letter (a-z)", met: status.hasLower },
    { key: "hasNumber", label: "One number (0-9)", met: status.hasNumber },
    { key: "hasSpecial", label: "One special character (!@#$%^&*)", met: status.hasSpecial },
  ];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center justify-center rounded-full p-0.5 transition-colors focus:outline-none ${
            password && status.isValid
              ? "text-emerald-600 hover:text-emerald-700"
              : "text-muted-foreground hover:text-foreground"
          }`}
          title="Password requirements"
          aria-label="Password requirements"
        >
          <Info className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-64 p-3 space-y-1.5 text-xs z-50">
        <p className="font-semibold text-foreground/80 text-[11px] uppercase tracking-wider mb-1">
          Password Requirements
        </p>
        {rules.map((r) => (
          <div
            key={r.key}
            className={`flex items-center gap-2 transition-colors ${
              r.met ? "text-emerald-600 dark:text-emerald-400 font-medium" : "text-muted-foreground"
            }`}
          >
            {r.met ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <Circle className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
            )}
            <span>{r.label}</span>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
