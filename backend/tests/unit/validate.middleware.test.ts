import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { validateBody } from "../../src/middleware/validate.middleware.js";
import { requestOtpSchema } from "../../src/modules/otp.schema.js";

function createMockResponse() {
    const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn().mockReturnThis(),
    };
    return res as unknown as Response & {
        status: ReturnType<typeof vi.fn>;
        json: ReturnType<typeof vi.fn>;
    };
}

describe("validateBody middleware", () => {
    it("normalizes req.body and calls next() on valid input", () => {
        const middleware = validateBody(requestOtpSchema);
        const req = { body: { email: "  Alice@Example.COM " } } as Request;
        const res = createMockResponse();
        const next = vi.fn() as unknown as NextFunction;

        middleware(req, res, next);

        expect(req.body).toEqual({ email: "alice@example.com" });
        expect(next).toHaveBeenCalledOnce();
        expect(res.status).not.toHaveBeenCalled();
    });

    it("returns 400 with error message and does not call next() on invalid input", () => {
        const middleware = validateBody(requestOtpSchema);
        const req = { body: { email: "bad-email" } } as Request;
        const res = createMockResponse();
        const next = vi.fn() as unknown as NextFunction;

        middleware(req, res, next);

        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            error: "Please enter a valid email address",
        });
    });
});
