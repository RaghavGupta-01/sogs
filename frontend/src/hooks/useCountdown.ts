import { useState, useEffect, useCallback } from "react";

export function useCountdown(initialSeconds: number = 300) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    if (secondsLeft <= 0) return;

    const interval = setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [secondsLeft]);

  const reset = useCallback(
    (newSeconds: number = initialSeconds) => {
      setSecondsLeft(newSeconds);
    },
    [initialSeconds]
  );

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${mins.toString().padStart(2, "0")}:${secs
    .toString()
    .padStart(2, "0")}`;

  return {
    secondsLeft,
    formattedTime,
    isExpired: secondsLeft === 0,
    reset,
  };
}
