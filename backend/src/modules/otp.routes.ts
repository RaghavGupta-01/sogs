import express from "express";
import { generateOtp, verifyOtp } from "./otp.controller.js";
import { validateBody } from "../middleware/validate.middleware.js";
import { requestOtpSchema, verifyOtpSchema } from "./otp.schema.js";

const router = express.Router();

router.post("/request", validateBody(requestOtpSchema), generateOtp);

router.post("/verify", validateBody(verifyOtpSchema), verifyOtp);

export default router;
