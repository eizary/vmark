import "reflect-metadata";

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import * as fs from "fs";
import * as path from "path";

import { AppModule } from "./app.module";
import { config } from "./config";

/** Console build that is served from the same process when present. */
const CONSOLE_DIR = path.resolve(__dirname, "..", "..", "web", "dist");
/** Marketing site that is served under /site when present. */
const SITE_DIR = path.resolve(__dirname, "..", "..", "..", "site");

function assertSecrets(): void {
  if (!config.requireSecrets) {
    return;
  }
  if (config.usingDevSecrets || config.weakSecrets) {
    Logger.error(
      "VW_JWT_SECRET and VW_KEY_ENCRYPTION_SECRET must be set to at least 32 characters before starting in production.",
      undefined,
      "Bootstrap"
    );
    process.exit(1);
  }
}

function securityHeaders(_request: unknown, response: any, next: () => void): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  if (config.isProduction) {
    response.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  }
  next();
}

async function bootstrap(): Promise<void> {
  assertSecrets();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const express = require("express");
  app.disable("x-powered-by");
  if (config.trustProxy) {
    app.set("trust proxy", true);
  }
  app.use(securityHeaders);
  app.use(express.json({ limit: "24mb" }));
  // An empty allow list keeps the API same-origin; the console is served here.
  app.enableCors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    credentials: true,
  });
  app.setGlobalPrefix("api/v1");

  if (fs.existsSync(path.join(SITE_DIR, "index.html"))) {
    app.use("/site", express.static(SITE_DIR));
    Logger.log(`Serving website from ${SITE_DIR} at /site`, "Bootstrap");
  }

  if (fs.existsSync(path.join(CONSOLE_DIR, "index.html"))) {
    app.use(express.static(CONSOLE_DIR));
    app.use((request: any, response: any, next: () => void) => {
      if (request.method !== "GET" || request.path.startsWith("/api") || request.path.startsWith("/site")) {
        next();
        return;
      }
      response.sendFile(path.join(CONSOLE_DIR, "index.html"));
    });
    Logger.log(`Serving console from ${CONSOLE_DIR}`, "Bootstrap");
  }

  await app.listen(config.port);

  if (config.usingDevSecrets) {
    Logger.warn("Running with development secrets. Set VW_JWT_SECRET and VW_KEY_ENCRYPTION_SECRET.", "Bootstrap");
  }
  Logger.log(`VMark API listening on http://localhost:${config.port}/api/v1`, "Bootstrap");
}

bootstrap().catch((error) => {
  Logger.error(error instanceof Error ? error.message : String(error), undefined, "Bootstrap");
  process.exit(1);
});
