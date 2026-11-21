import { useState, useRef, type ClipboardEvent, type KeyboardEvent } from "react";

interface UseOtpInputOptions {
  length?: number;
  onComplete?: (code: string) => void;
}

export function useOtpInput({ length = 6, onComplete }: UseOtpInputOptions = {}) {
  const [digits, setDigits] = useState<string[]>(Array(length).fill(""));
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const otpValue = digits.join("");
  const isComplete = otpValue.length === length;

  const handleChange = (index: number, value: string) => {
    const numericChar = value.replace(/\D/g, "").slice(-1);

    const nextDigits = [...digits];
    nextDigits[index] = numericChar;
    setDigits(nextDigits);

    // Auto-advance to next input
    if (numericChar && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    // Trigger onComplete callback if all digits are entered
    const newOtpValue = nextDigits.join("");
    if (newOtpValue.length === length && onComplete) {
      onComplete(newOtpValue);
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (!digits[index] && index > 0) {
        const nextDigits = [...digits];
        nextDigits[index - 1] = "";
        setDigits(nextDigits);
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, length);

    if (!pastedData) return;

    const nextDigits = [...digits];
    for (let i = 0; i < length; i++) {
      nextDigits[i] = pastedData[i] || "";
    }
    setDigits(nextDigits);

    const focusIndex = Math.min(pastedData.length, length - 1);
    inputRefs.current[focusIndex]?.focus();

    const newOtpValue = nextDigits.join("");
    if (newOtpValue.length === length && onComplete) {
      onComplete(newOtpValue);
    }
  };

  const resetDigits = () => {
    setDigits(Array(length).fill(""));
    inputRefs.current[0]?.focus();
  };

  return {
    digits,
    otpValue,
    isComplete,
    inputRefs,
    handleChange,
    handleKeyDown,
    handlePaste,
    resetDigits,
  };
}
