export interface PasswordPolicyResult {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  isValid: boolean;
}

export function evaluatePasswordPolicy(password: string): PasswordPolicyResult {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    isValid: minLength && hasUpper && hasLower && hasNumber && hasSpecial,
  };
}

export function getPasswordPolicyError(password: string): string | null {
  const res = evaluatePasswordPolicy(password);
  if (res.isValid) return null;

  const missing: string[] = [];
  if (!res.minLength) missing.push("at least 8 characters");
  if (!res.hasUpper) missing.push("1 uppercase letter (A-Z)");
  if (!res.hasLower) missing.push("1 lowercase letter (a-z)");
  if (!res.hasNumber) missing.push("1 number (0-9)");
  if (!res.hasSpecial) missing.push("1 special character (!@#$...)");

  return `Password must include ${missing.join(", ")}.`;
}
