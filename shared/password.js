export const rules = [
  ["8–128 characters", (s) => Array.from(s).length >= 8 && s.length <= 128],
  ["One uppercase letter", (s) => /\p{Lu}/u.test(s)],
  ["One number", (s) => /[0-9]/.test(s)],
  ["One special character", (s) => /[\p{P}\p{S}]/u.test(s)],
  ["No spaces or whitespace", (s) => !/[\s\p{C}]/u.test(s)],
];
export const validPassword = (value) =>
  rules.every(([, check]) => check(value));
