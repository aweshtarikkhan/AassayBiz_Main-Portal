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

export function generateStrongPassword(length = 12): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const special = "!@#$%^&*";
  const all = upper + lower + digits + special;

  const randIndex = (max: number) => {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars: string[] = [
    upper[randIndex(upper.length)],
    upper[randIndex(upper.length)],
    lower[randIndex(lower.length)],
    lower[randIndex(lower.length)],
    digits[randIndex(digits.length)],
    digits[randIndex(digits.length)],
    special[randIndex(special.length)],
    special[randIndex(special.length)],
  ];

  while (chars.length < length) {
    chars.push(all[randIndex(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join("");
}
