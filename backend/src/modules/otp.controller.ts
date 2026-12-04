import type { Request, Response } from "express";
import * as otpService from "./otp.service.js";
import { checkOtpRequestRateLimit } from "../infrastructure/rate-limit/rate-limiter.service.js";
import type { RequestOtpInput, VerifyOtpInput } from "./otp.schema.js";

export const generateOtp = async (req: Request, res: Response) => {
    try {
        const { email } = req.body as RequestOtpInput;

        const rateLimitResult = await checkOtpRequestRateLimit(email);

        if (!rateLimitResult.allowed) {
            res.set("Retry-After", String(rateLimitResult.retryAfter));
            return res.status(429).json({
                success: false,
                error: rateLimitResult.error ?? "Please wait before requesting another OTP.",
                retryAfter: rateLimitResult.retryAfter,
            });
        }

        await otpService.generateOtp(email);

        return res.status(200).json({
            success: true,
            message: "OTP generated successfully",
            retryAfter: rateLimitResult.retryAfter,
        });
    } catch (error) {
        console.error("Error generating OTP:", error);
        return res.status(500).json({
            success: false,
            error: "Failed to generate OTP"
        });
    }
};

export const verifyOtp = async (req: Request, res: Response) => {
    try {
        const { email, otp } = req.body as VerifyOtpInput;

        const result = await otpService.verifyOtp(email, otp);

        if (!result.success) {
            return res.status(400).json({
                success: false,
                error: result.error ?? "Invalid or expired OTP",
                ...(result.remainingAttempts !== undefined && { remainingAttempts: result.remainingAttempts }),
            });
        }

        return res.status(200).json({
            success: true,
            message: "OTP verified successfully"
        });
    } catch (error) {
        console.error("Error verifying OTP:", error);
        return res.status(500).json({
            success: false,
            error: "Failed to verify OTP"
        });
    }
};
