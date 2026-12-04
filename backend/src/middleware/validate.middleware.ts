import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";

export const validateBody = <T extends z.ZodType>(schema: T) => {
    return (req: Request, res: Response, next: NextFunction) => {
        const result = schema.safeParse(req.body ?? {});

        if (!result.success) {
            const primaryError = result.error.issues[0]?.message ?? "Invalid request payload";

            return res.status(400).json({
                success: false,
                error: primaryError,
            });
        }

        req.body = result.data;
        next();
    };
};
