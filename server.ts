import dotenv from "dotenv";
dotenv.config();

import express from "express";
import { createServer as createViteServer } from "vite";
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
} from "./server/aiProvider";
import { setupMcpRoutes } from "./server/mcpServer";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: "25mb" }));

  // Log API requests
  app.use((req, res, next) => {
    if (req.url.startsWith("/api/") || req.url.startsWith("/mcp")) {
      console.log(`${req.method} ${req.url} - ${new Date().toISOString()}`);
    }
    next();
  });

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Mount AuraMD Remote Model Context Protocol (MCP) and REST endpoints for Claude and ChatGPT
  setupMcpRoutes(app);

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
      const text = await handleGeneratePeerReply(patientData || {}, Array.isArray(chatHistory) ? chatHistory : [], pluginSettings);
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
      console.error("AI plugin test error:", error?.message || error);
      res.status(400).json({
        ok: false,
        error: error?.message || "Plugin verification failed.",
      });
    }
  });

  // Endpoint to save content to a file (Pricing, Privacy Policy)
  app.post("/api/save-content", (req, res) => {
    const { pricing, privacyPolicy } = req.body;
    const contentPath = path.join(process.cwd(), 'content.json');
    
    try {
      fs.writeFileSync(contentPath, JSON.stringify({ pricing, privacyPolicy }, null, 2));
      res.json({ success: true });
    } catch (error: any) {
      console.error("Error saving content:", error);
      res.status(500).json({ error: "Failed to save content" });
    }
  });

  // Endpoint to load content from a file
  app.get("/api/load-content", (req, res) => {
    const contentPath = path.join(process.cwd(), 'content.json');
    const legacyPath = path.join(process.cwd(), 'src', 'constants', 'content.json');
    
    try {
      if (fs.existsSync(contentPath)) {
        const content = fs.readFileSync(contentPath, 'utf-8');
        res.json(JSON.parse(content));
      } else if (fs.existsSync(legacyPath)) {
        const content = fs.readFileSync(legacyPath, 'utf-8');
        res.json(JSON.parse(content));
      } else {
        res.json({ pricing: "", privacyPolicy: "" });
      }
    } catch (error: any) {
      console.error("Error loading content:", error);
      res.status(500).json({ error: "Failed to load content" });
    }
  });

  // Endpoint to provide non-secret runtime configuration to the client
  app.get("/api/config", (req, res) => {
    res.json({
      IS_DEV: process.env.NODE_ENV !== 'production'
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, { index: false }));
    
    app.use((req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        let html = fs.readFileSync(indexPath, 'utf-8');
        
        const envScript = `<script>
      window.process = window.process || { env: {} };
      window.process.env = window.process.env || {};
      window.process.env.IS_DEV = ${JSON.stringify(process.env.NODE_ENV !== 'production')};
    </script>`;
        
        const placeholderRegex = /<!-- ENV_VARIABLES_START -->[\s\S]*<!-- ENV_VARIABLES_END -->/;
        if (placeholderRegex.test(html)) {
          html = html.replace(placeholderRegex, envScript);
        } else {
          html = html.replace('</head>', `${envScript}</head>`);
        }
        
        res.send(html);
      } else {
        res.status(404).send('Not found. Did you run npm run build?');
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
