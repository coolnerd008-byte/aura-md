import dotenv from "dotenv";
dotenv.config();

import express, { Express } from "express";
import path from "path";
import fs from "fs";
import cors from "cors";
import {
  handleExtractNotesFromImages,
  handleInterpretMedicalImage,
  handleCompileTranscript,
  handleParseAmbientTranscript,
  handleGenerateManagementPlan,
  handleSimulateWhatIf,
  handleGeneratePeerReply,
  handleGenerateManuscript,
  handleFetchClinicalReasoning,
  handleAnalyzeVitalsTrend,
  handleGenerateSpeech,
  handleTestPlugin,
} from "./aiProvider.js";
import { setupMcpRoutes } from "./mcpServer.js";
import { requireSessionAuth, setupAuthRoutes } from "./auth.js";

export function createApiApp(): Express {
  const app = express();

  app.set("trust proxy", true);
  // Scope wildcard CORS strictly to public/MCP/OpenAPI endpoints (never authenticated session routes)
  app.use(["/mcp", "/oauth", "/.well-known", "/api/v1", "/api/health"], cors());
  app.use(express.json({ limit: "25mb" }));

  // Log API & MCP requests
  app.use((req, res, next) => {
    if (
      req.url.startsWith("/api/") ||
      req.url.startsWith("/mcp") ||
      req.url.startsWith("/oauth") ||
      req.url.startsWith("/.well-known")
    ) {
      console.log(`${req.method} ${req.url} - ${new Date().toISOString()}`);
    }
    next();
  });

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Mount formal clinician authentication routes
  setupAuthRoutes(app);

  // Mount AuraMD Remote Model Context Protocol (MCP), OAuth 2.1, and REST endpoints
  setupMcpRoutes(app);

  // Protect internal AI proxy endpoints with server-verified session auth
  app.use("/api/ai", requireSessionAuth);

  // Multi-provider AI Plugin Proxy Routes (Gemini, Claude, ChatGPT)
  app.post("/api/ai/extract-notes", async (req, res) => {
    try {
      const { images, pluginSettings } = req.body || {};
      if (!Array.isArray(images) || images.length === 0) {
        return res.status(400).json({ error: "At least one image is required." });
      }
      const text = await handleExtractNotesFromImages(images, pluginSettings);
      res.json({ text });
    } catch (error: any) {
      console.error("AI extract-notes error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to extract notes from images." });
    }
  });

  app.post("/api/ai/interpret-image", async (req, res) => {
    try {
      const { base64Image, mimeType, context, pluginSettings } = req.body || {};
      if (typeof base64Image !== "string" || !base64Image) {
        return res.status(400).json({ error: "Image payload is required." });
      }
      const text = await handleInterpretMedicalImage(
        base64Image,
        typeof mimeType === "string" ? mimeType : "image/jpeg",
        typeof context === "string" ? context : "",
        pluginSettings
      );
      res.json({ text });
    } catch (error: any) {
      console.error("AI interpret-image error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to interpret medical image." });
    }
  });

  app.post("/api/ai/compile-transcript", async (req, res) => {
    try {
      const { transcript, pluginSettings } = req.body || {};
      if (typeof transcript !== "string" || !transcript.trim()) {
        return res.status(400).json({ error: "Transcript is required." });
      }
      const text = await handleCompileTranscript(transcript, pluginSettings);
      res.json({ text });
    } catch (error: any) {
      console.error("AI compile-transcript error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to compile transcript." });
    }
  });

  app.post("/api/ai/parse-ambient", async (req, res) => {
    try {
      const { transcript, previousHistory, pluginSettings } = req.body || {};
      if (typeof transcript !== "string" || !transcript.trim()) {
        return res.status(400).json({ error: "Transcript is required." });
      }
      const data = await handleParseAmbientTranscript(
        transcript,
        typeof previousHistory === "string" ? previousHistory : "",
        pluginSettings
      );
      res.json(data);
    } catch (error: any) {
      console.error("AI parse-ambient error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to parse ambient transcript." });
    }
  });

  app.post("/api/ai/management-plan", async (req, res) => {
    try {
      const { clinicalState, pluginSettings } = req.body || {};
      if (typeof clinicalState !== "string" || !clinicalState.trim()) {
        return res.status(400).json({ error: "Clinical state is required." });
      }
      const plan = await handleGenerateManagementPlan(clinicalState, pluginSettings);
      res.json({ plan });
    } catch (error: any) {
      console.error("AI management-plan error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to generate management plan." });
    }
  });

  app.post("/api/ai/simulate-whatif", async (req, res) => {
    try {
      const { scenario, clinicalContext, pluginSettings } = req.body || {};
      if (typeof scenario !== "string" || !scenario.trim()) {
        return res.status(400).json({ error: "Scenario is required." });
      }
      const result = await handleSimulateWhatIf(
        scenario,
        typeof clinicalContext === "string" ? clinicalContext : "",
        pluginSettings
      );
      res.json(result);
    } catch (error: any) {
      console.error("AI simulate-whatif error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to simulate scenario." });
    }
  });

  app.post("/api/ai/peer-reply", async (req, res) => {
    try {
      const { patientData, chatHistory, pluginSettings } = req.body || {};
      const text = await handleGeneratePeerReply(
        patientData || {},
        Array.isArray(chatHistory) ? chatHistory : [],
        pluginSettings
      );
      res.json({ text });
    } catch (error: any) {
      console.error("AI peer-reply error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to generate peer reply." });
    }
  });

  app.post("/api/ai/manuscript", async (req, res) => {
    try {
      const { patientData, pluginSettings } = req.body || {};
      const text = await handleGenerateManuscript(patientData || {}, pluginSettings);
      res.json({ text });
    } catch (error: any) {
      console.error("AI manuscript error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to generate manuscript." });
    }
  });

  app.post("/api/ai/clinical-reasoning", async (req, res) => {
    try {
      const { query, patientData, pluginSettings } = req.body || {};
      if (typeof query !== "string" || !query.trim()) {
        return res.status(400).json({ error: "Clinical query is required." });
      }
      const result = await handleFetchClinicalReasoning(query, patientData, pluginSettings);
      res.json(result);
    } catch (error: any) {
      console.error("AI clinical-reasoning error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Clinical reasoning failed." });
    }
  });

  app.post("/api/ai/vitals-trend", async (req, res) => {
    try {
      const { history, pluginSettings } = req.body || {};
      if (!Array.isArray(history)) {
        return res.status(400).json({ error: "Vitals history array is required." });
      }
      const result = await handleAnalyzeVitalsTrend(history, pluginSettings);
      res.json(result);
    } catch (error: any) {
      console.error("AI vitals-trend error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to analyze vitals." });
    }
  });

  app.post("/api/ai/tts", async (req, res) => {
    try {
      const { text, pluginSettings } = req.body || {};
      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Text is required for narration." });
      }
      const audioDataUrl = await handleGenerateSpeech(text, pluginSettings);
      res.json({ audioDataUrl });
    } catch (error: any) {
      console.error("AI tts error:", error?.message || error);
      res.status(500).json({ error: error?.message || "Failed to generate audio." });
    }
  });

  app.post("/api/ai/test", async (req, res) => {
    try {
      const { provider, model } = req.body || {};
      const result = await handleTestPlugin(provider, model);
      res.json(result);
    } catch (error: any) {
      res.json({
        provider: req.body?.provider || "gemini",
        model: req.body?.model || "",
        ok: false,
        latencyMs: 0,
        message: error?.message || "Plugin verification notice.",
      });
    }
  });

  app.post("/api/save-content", requireSessionAuth, (req, res) => {
    const { pricing, privacyPolicy } = req.body;
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const contentPath = isServerless
      ? path.join("/tmp", "content.json")
      : path.join(process.cwd(), "content.json");

    try {
      fs.writeFileSync(contentPath, JSON.stringify({ pricing, privacyPolicy }, null, 2));
      res.json({ success: true });
    } catch (error: any) {
      console.error("Error saving content:", error);
      res.status(500).json({ error: "Failed to save content" });
    }
  });

  app.get("/api/load-content", (req, res) => {
    const tmpPath = path.join("/tmp", "content.json");
    const contentPath = path.join(process.cwd(), "content.json");
    const legacyPath = path.join(process.cwd(), "src", "constants", "content.json");

    try {
      if (fs.existsSync(tmpPath)) {
        res.json(JSON.parse(fs.readFileSync(tmpPath, "utf-8")));
      } else if (fs.existsSync(contentPath)) {
        res.json(JSON.parse(fs.readFileSync(contentPath, "utf-8")));
      } else if (fs.existsSync(legacyPath)) {
        res.json(JSON.parse(fs.readFileSync(legacyPath, "utf-8")));
      } else {
        res.json({ pricing: "", privacyPolicy: "" });
      }
    } catch (error: any) {
      console.error("Error loading content:", error);
      res.status(500).json({ error: "Failed to load content" });
    }
  });

  app.get("/api/config", (req, res) => {
    res.json({
      IS_DEV: process.env.NODE_ENV !== "production",
    });
  });

  return app;
}
