import { z } from "zod";

const emailSchema = z
    .string({ error: "Valid email is required" })
    .trim()
    .min(1, { error: "Valid email is required" })
    .max(254, { error: "Email address is too long" })
    .pipe(z.email({ error: "Please enter a valid email address" }))
    .transform((val) => val.toLowerCase());

export const requestOtpSchema = z.object({
    email: emailSchema,
});

export const verifyOtpSchema = z.object({
    email: emailSchema,
    otp: z
        .string({ error: "Valid OTP is required" })
        .trim()
        .regex(/^\d{6}$/, { error: "OTP must be a 6-digit code" }),
});

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
