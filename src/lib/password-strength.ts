export type PasswordStrength = {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Too short" | "Weak" | "Fair" | "Good" | "Strong";
  checks: { id: string; label: string; met: boolean }[];
  acceptable: boolean;
};

const COMMON = new Set([
  "password", "password1", "password123", "12345678", "123456789", "1234567890",
  "qwerty123", "qwertyuiop", "iloveyou", "11111111", "00000000", "abcd1234",
  "letmein1", "welcome1", "admin123", "football", "baseball", "sunshine",
]);

/** Shared by the sign-up form (live meter) and the server action (enforcement). */
export function checkPasswordStrength(password: string): PasswordStrength {
  const checks = [
    { id: "length", label: "At least 8 characters", met: password.length >= 8 },
    { id: "case", label: "Upper and lower case letters", met: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { id: "number", label: "A number", met: /\d/.test(password) },
    { id: "symbol", label: "A symbol (e.g. ! @ # ?)", met: /[^A-Za-z0-9]/.test(password) },
  ];

  if (password.length < 8) return { score: 0, label: "Too short", checks, acceptable: false };

  let points = checks.filter((check) => check.met).length - 1; // length check is the entry ticket
  if (password.length >= 12) points += 1;
  if (/^(.)\1+$/.test(password) || COMMON.has(password.toLowerCase())) points = 0;

  const score = Math.max(1, Math.min(4, points)) as 1 | 2 | 3 | 4;
  const label = (["Weak", "Fair", "Good", "Strong"] as const)[score - 1];
  return { score, label, checks, acceptable: score >= 2 };
}
