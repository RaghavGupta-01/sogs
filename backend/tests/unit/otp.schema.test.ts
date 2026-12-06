import { describe, expect, it } from "vitest";
import { requestOtpSchema, verifyOtpSchema } from "../../src/modules/otp.schema.js";

describe("otp.schema", () => {
    describe("requestOtpSchema", () => {
        it("trims and lowercases valid email", () => {
            const result = requestOtpSchema.safeParse({
                email: "  User.Name@Example.COM  ",
            });

            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.email).toBe("user.name@example.com");
            }
        });

        it("rejects empty or missing email", () => {
            expect(requestOtpSchema.safeParse({}).success).toBe(false);
            expect(requestOtpSchema.safeParse({ email: "   " }).success).toBe(false);
            expect(requestOtpSchema.safeParse({ email: 123 }).success).toBe(false);
        });

        it("rejects invalid email format or emails over 254 chars", () => {
            expect(requestOtpSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
            const tooLong = `${"a".repeat(245)}@example.com`;
            expect(requestOtpSchema.safeParse({ email: tooLong }).success).toBe(false);
        });
    });

    describe("verifyOtpSchema", () => {
        it("accepts normalized email and 6-digit numeric OTP", () => {
            const result = verifyOtpSchema.safeParse({
                email: "  TEST@Example.com ",
                otp: " 012345 ",
            });

            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data).toEqual({
                    email: "test@example.com",
                    otp: "012345",
                });
            }
        });

        it("rejects non-6-digit or non-numeric OTPs", () => {
            expect(verifyOtpSchema.safeParse({ email: "a@b.com", otp: "12345" }).success).toBe(false);
            expect(verifyOtpSchema.safeParse({ email: "a@b.com", otp: "1234567" }).success).toBe(false);
            expect(verifyOtpSchema.safeParse({ email: "a@b.com", otp: "12ab56" }).success).toBe(false);
            expect(verifyOtpSchema.safeParse({ email: "a@b.com", otp: 123456 }).success).toBe(false);
        });
    });
});
