"use client";

import { useState } from "react";
import { verifyOtp } from "@/lib/api";
import { useOtpInput } from "@/hooks/useOtpInput";
import { useCountdown } from "@/hooks/useCountdown";

interface OtpCardProps {
  email: string;
  onSuccess?: () => void;
  onBack?: () => void;
}

const OTP_TTL_SECONDS = 300; // 5 minutes

export default function OtpCard({ email, onSuccess, onBack }: OtpCardProps) {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // 1. Digit inputs management
  const {
    digits,
    otpValue,
    isComplete,
    inputRefs,
    handleChange,
    handleKeyDown,
    handlePaste,
  } = useOtpInput({ length: 6 });

  // 2. 5-minute validity countdown
  const { formattedTime, isExpired } = useCountdown(OTP_TTL_SECONDS);

  const handleVerify = async (e?: React.SubmitEvent<HTMLFormElement>) => {
    if (e) e.preventDefault();
    if (!isComplete || isLoading) return;

    setError(null);
    setIsLoading(true);

    try {
      await verifyOtp(email, otpValue);
      onSuccess?.();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Invalid or expired OTP. Please try again.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-2xl border border-gray-400 bg-white p-8 shadow-xl shadow-black-950/5">
      <div className="flex flex-col items-center text-center">
        <h1 className="text-xl font-semibold text-black-900">
          Enter verification code
        </h1>
        {email && (
          <p className="mt-1.5 text-sm text-gray-600">
            Sent to <span className="font-medium text-gray-900">{email}</span>
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="ml-2 text-xs text-blue-600 hover:underline hover:cursor-pointer"
              >
                Change
              </button>
            )}
          </p>
        )}
      </div>

      <form onSubmit={handleVerify} className="mt-6 space-y-5">
        <div className="flex justify-between gap-2">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              disabled={isLoading}
              onChange={(e) => {
                handleChange(index, e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={(e) => {
                handlePaste(e);
                if (error) setError(null);
              }}
              className={`h-12 w-11 rounded-lg border bg-white text-center text-xl font-semibold text-black-900 outline-none transition disabled:opacity-50 ${
                error
                  ? "border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                  : "border-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              }`}
            />
          ))}
        </div>

        {/* 5-minute validity countdown */}
        <div className="text-center text-xs text-gray-500">
          {isExpired ? (
            <span>Code expired</span>
          ) : (
            <span>
              Expires in{" "}
              <span className="font-semibold text-gray-800">
                {formattedTime}
              </span>
            </span>
          )}
        </div>

        {error && (
          <p className="text-center text-xs text-red-500">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!isComplete || isLoading}
          className="group inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-50 hover:cursor-pointer"
        >
          {isLoading ? (
            <span className="inline-flex items-center gap-2">
              <span>Verifying OTP...</span>
            </span>
          ) : (
            <span>Verify OTP</span>
          )}
        </button>
      </form>
    </div>
  );
}
