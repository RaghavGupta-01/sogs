"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import EmailCard from "@/components/EmailCard";
import OtpCard from "@/components/OtpCard";
import {
  clearOtpSession,
  readOtpSession,
  writeOtpSession,
} from "@/lib/otpSession";

const OTP_TTL_MS = 300 * 1000;
const emptySubscribe = () => () => {};

export default function Home() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [initialSession] = useState(() =>
    typeof window !== "undefined" ? readOtpSession() : null
  );
  const [step, setStep] = useState<"email" | "otp" | "success">(
    () => initialSession?.step ?? "email"
  );
  const [email, setEmail] = useState(() => initialSession?.email ?? "");
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(
    () => initialSession?.otpExpiresAt ?? null
  );
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setNow(Date.now()));
    return () => cancelAnimationFrame(id);
  }, []);

  const isOtpActive = otpExpiresAt !== null && now !== null && otpExpiresAt > now;
  const remainingSeconds =
    otpExpiresAt !== null && now !== null
      ? Math.max(0, Math.ceil((otpExpiresAt - now) / 1000))
      : 300;

  const handleEmailSubmitted = (submittedEmail: string) => {
    const currentNow = Date.now();
    const isSameActiveEmail =
      otpExpiresAt !== null &&
      otpExpiresAt > currentNow &&
      submittedEmail.toLowerCase() === email.toLowerCase();
    const nextExpiresAt = isSameActiveEmail ? otpExpiresAt : currentNow + OTP_TTL_MS;

    setNow(currentNow);
    setEmail(submittedEmail);
    setOtpExpiresAt(nextExpiresAt);
    setStep("otp");
    writeOtpSession({
      email: submittedEmail,
      otpExpiresAt: nextExpiresAt,
      step: "otp",
    });
  };

  const handleOtpSent = () => {
    const currentNow = Date.now();
    const nextExpiresAt = currentNow + OTP_TTL_MS;
    setNow(currentNow);
    setOtpExpiresAt(nextExpiresAt);
    writeOtpSession({
      email,
      otpExpiresAt: nextExpiresAt,
      step: "otp",
    });
  };

  const handleBackToEmail = () => {
    setNow(Date.now());
    setStep("email");
    writeOtpSession({
      email,
      otpExpiresAt,
      step: "email",
    });
  };

  const handleOtpVerified = () => {
    setOtpExpiresAt(null);
    setStep("success");
    clearOtpSession();
  };

  const handleReset = () => {
    setEmail("");
    setOtpExpiresAt(null);
    setStep("email");
    clearOtpSession();
  };

  if (!isClient) {
    return (
      <main className="flex min-h-screen flex-1 flex-col items-center justify-center p-4" />
    );
  }

  return (
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center p-4">
      {step === "email" && (
        <EmailCard
          initialEmail={email}
          isOtpActive={isOtpActive}
          onSubmit={handleEmailSubmitted}
        />
      )}

      {step === "otp" && (
        <OtpCard
          email={email}
          initialSeconds={remainingSeconds}
          onOtpSent={handleOtpSent}
          onSuccess={handleOtpVerified}
          onBack={handleBackToEmail}
        />
      )}

      {step === "success" && (
        <div className="w-full max-w-md rounded-2xl border border-gray-400 bg-white p-8 text-center shadow-xl shadow-black-950/5">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600">
            <svg
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-black-900">
            Verification Successful
          </h1>
          <p className="mt-1.5 text-sm text-gray-600">
            Your email <span className="font-medium text-gray-900">{email}</span> has been verified.
          </p>
          <button
            type="button"
            onClick={handleReset}
            className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 hover:cursor-pointer"
          >
            Start over
          </button>
        </div>
      )}
    </main>
  );
}
