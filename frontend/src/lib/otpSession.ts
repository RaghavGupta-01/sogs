const SESSION_STORAGE_KEY = "sogs_otp_session";

export interface OtpSession {
  email: string;
  otpExpiresAt: number | null;
  step: "email" | "otp";
}

export function readOtpSession(): OtpSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;

    const { email, otpExpiresAt, step } = parsed as Record<string, unknown>;
    if (typeof email !== "string" || !email.trim()) return null;
    if (step !== "email" && step !== "otp") return null;
    if (otpExpiresAt !== null && typeof otpExpiresAt !== "number") return null;

    return { email, otpExpiresAt, step };
  } catch {
    return null;
  }
}

export function writeOtpSession(session: OtpSession): void {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors (e.g., private browsing / disabled storage)
  }
}

export function clearOtpSession(): void {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
