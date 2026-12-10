import { CheckCircle2, Circle, Info, ShieldAlert, Sparkles, XCircle } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { evaluatePasswordPolicy, generateStrongPassword } from "@/lib/password-policy";

interface PasswordPolicyChecklistProps {
  password: string;
  onGenerate?: (pwd: string) => void;
}

export function getPasswordRules(password: string) {
  const status = evaluatePasswordPolicy(password);
  return {
    status,
    rules: [
      { key: "minLength", label: "Minimum 8 characters", met: status.minLength },
      { key: "hasUpper", label: "One uppercase letter (A-Z)", met: status.hasUpper },
      { key: "hasLower", label: "One lowercase letter (a-z)", met: status.hasLower },
      { key: "hasNumber", label: "One number (0-9)", met: status.hasNumber },
      { key: "hasSpecial", label: "One special character (!@#$%^&*)", met: status.hasSpecial },
    ],
  };
}

export function PasswordPolicyChecklist({ password, onGenerate }: PasswordPolicyChecklistProps) {
  const { status, rules } = getPasswordRules(password);

  return (
    <div className="inline-flex items-center gap-2">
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

      {onGenerate && (
        <button
          type="button"
          onClick={() => onGenerate(generateStrongPassword(12))}
          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
          title="Generate a strong random password"
        >
          <Sparkles className="h-3 w-3" />
          Generate Password
        </button>
      )}
    </div>
  );
}

interface WeakPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  password: string;
  onUseGeneratedPassword: (pwd: string) => void;
}

export function WeakPasswordDialog({
  open,
  onOpenChange,
  password,
  onUseGeneratedPassword,
}: WeakPasswordDialogProps) {
  const { rules } = getPasswordRules(password);

  const handleGenerateAndUse = () => {
    const generated = generateStrongPassword(12);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(generated).catch(() => {});
    }
    onUseGeneratedPassword(generated);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-full bg-rose-100 text-rose-600 shrink-0">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Weak Password — Strong Password Required
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-600 mt-0.5">
                Please include all 5 items below to create a secure password.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
            {rules.map((r) => (
              <div
                key={r.key}
                className={`flex items-center gap-2 text-xs ${
                  r.met ? "text-emerald-700 font-medium" : "text-rose-600 font-semibold"
                }`}
              >
                {r.met ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                )}
                <span>{r.label}</span>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900">
            <strong>Example strong password:</strong>{" "}
            <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-indigo-200">
              Aassay@2026
            </code>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="w-full sm:w-auto text-xs"
          >
            I&apos;ll Type Manually
          </Button>
          <Button
            type="button"
            onClick={handleGenerateAndUse}
            className="w-full sm:w-auto gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate Strong Password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
