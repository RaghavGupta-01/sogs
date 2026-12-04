import "dotenv/config";
import express, { type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import otpRoutes from "./modules/otp.routes.js";

const app = express();
const PORT = 5000;

app.set("trust proxy", 1);

app.use(helmet());
app.use(cors());
app.use(express.json());

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: "Too many requests from this IP, please try again after 15 minutes",
    },
});

app.use("/api", apiLimiter);

app.use("/api/otp", otpRoutes);

app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
        status: "ok",
    });
});

app.get("/", (_req: Request, res: Response) => {
    res.status(200).json({
        message: "SOGS Backend API",
        status: "ok",
    });
});

if (process.env.NODE_ENV !== "test") {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

export default app;
