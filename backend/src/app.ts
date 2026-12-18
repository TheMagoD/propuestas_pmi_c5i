import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler, notFound } from "./middlewares/error.middleware";
import routes from "./routes";

export const app = express();

// Decide de dónde sale `req.ip` (contador del rate limit). Ver .env.example.
app.set("trust proxy", env.trustProxy);

app.use(helmet());
app.use(cors({ origin: env.cors.origenes, credentials: true }));

app.use(
  "/api",
  rateLimit({
    windowMs: env.apiRateLimit.windowMs,
    max: env.apiRateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// El JSON de PMI puede venir directo en el cuerpo (sin multipart).
app.use(express.json({ limit: env.importacionMaxBytes }));
app.use(express.urlencoded({ extended: true }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "rutaspmi-backend", env: env.nodeEnv });
});

app.use("/api", routes);

app.use(notFound);
app.use(errorHandler);
