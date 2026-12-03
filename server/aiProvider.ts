import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { AIPluginSettings, AIProviderId, AITaskCategory } from "../src/types";
import { DEFAULT_AI_PLUGIN_SETTINGS, AI_PROVIDER_CATALOG } from "../src/constants/plugins";

// Shared Gemini client with required telemetry header
const getGeminiAI = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Google Gemini plugin is not configured on the server (GEMINI_API_KEY missing in Secrets).");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

// Dedicated v1beta Gemini client for TTS (speechMetadata / speechConfig)
const getGeminiTtsAI = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Google Gemini TTS is not configured on the server (GEMINI_API_KEY missing in Secrets).");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

const VALID_PROVIDERS: AIProviderId[] = ["gemini", "claude", "chatgpt"];
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function normalizeSettings(raw?: Partial<AIPluginSettings>): AIPluginSettings {
  const base = DEFAULT_AI_PLUGIN_SETTINGS;
  if (!raw || typeof raw !== "object") return base;

  const defaultProvider = VALID_PROVIDERS.includes(raw.defaultProvider as AIProviderId)
    ? (raw.defaultProvider as AIProviderId)
    : base.defaultProvider;

  const providers: AIPluginSettings["providers"] = {
    gemini: {
      enabled: raw.providers?.gemini?.enabled ?? base.providers.gemini.enabled,
      model: sanitizeModel("gemini", raw.providers?.gemini?.model) || base.providers.gemini.model,
      reasoningEffort: raw.providers?.gemini?.reasoningEffort || base.providers.gemini.reasoningEffort,
      customSystemDirective: String(raw.providers?.gemini?.customSystemDirective || "").slice(0, 1000),
    },
    claude: {
      enabled: raw.providers?.claude?.enabled ?? base.providers.claude.enabled,
      model: sanitizeModel("claude", raw.providers?.claude?.model) || base.providers.claude.model,
      reasoningEffort: raw.providers?.claude?.reasoningEffort || base.providers.claude.reasoningEffort,
      customSystemDirective: String(raw.providers?.claude?.customSystemDirective || "").slice(0, 1000),
    },
    chatgpt: {
      enabled: raw.providers?.chatgpt?.enabled ?? base.providers.chatgpt.enabled,
      model: sanitizeModel("chatgpt", raw.providers?.chatgpt?.model) || base.providers.chatgpt.model,
      reasoningEffort: raw.providers?.chatgpt?.reasoningEffort || base.providers.chatgpt.reasoningEffort,
      customSystemDirective: String(raw.providers?.chatgpt?.customSystemDirective || "").slice(0, 1000),
    },
  };

  const taskRouting: AIPluginSettings["taskRouting"] = {
    ambientScribe: VALID_PROVIDERS.includes(raw.taskRouting?.ambientScribe as AIProviderId)
      ? (raw.taskRouting!.ambientScribe as AIProviderId)
      : defaultProvider,
    clinicalReasoning: VALID_PROVIDERS.includes(raw.taskRouting?.clinicalReasoning as AIProviderId)
      ? (raw.taskRouting!.clinicalReasoning as AIProviderId)
      : defaultProvider,
    medicalImaging: VALID_PROVIDERS.includes(raw.taskRouting?.medicalImaging as AIProviderId)
      ? (raw.taskRouting!.medicalImaging as AIProviderId)
      : defaultProvider,
    manuscript: VALID_PROVIDERS.includes(raw.taskRouting?.manuscript as AIProviderId)
      ? (raw.taskRouting!.manuscript as AIProviderId)
      : defaultProvider,
  };

  return {
    defaultProvider,
    taskRouting,
    clinicalGuardrails: {
      strictEvidenceCitations: raw.clinicalGuardrails?.strictEvidenceCitations ?? base.clinicalGuardrails.strictEvidenceCitations,
      zeroPiiMode: raw.clinicalGuardrails?.zeroPiiMode ?? base.clinicalGuardrails.zeroPiiMode,
      specialtyPersona: String(raw.clinicalGuardrails?.specialtyPersona || base.clinicalGuardrails.specialtyPersona).slice(0, 200),
    },
    providers,
  };
}

function sanitizeModel(provider: AIProviderId, model?: string): string {
  if (!model || typeof model !== "string") return "";
  const allowed = AI_PROVIDER_CATALOG[provider].models.map((m) => m.id);
  return allowed.includes(model) ? model : AI_PROVIDER_CATALOG[provider].models[0].id;
}

function resolveProviderForTask(settings: AIPluginSettings, task: AITaskCategory): {
  provider: AIProviderId;
  model: string;
  systemAppendix: string;
  reasoningEffort: "concise" | "balanced" | "comprehensive";
} {
  let chosen: AIProviderId = settings.taskRouting[task] || settings.defaultProvider;
  if (!settings.providers[chosen]?.enabled) {
    if (settings.providers[settings.defaultProvider]?.enabled) {
      chosen = settings.defaultProvider;
    } else {
      const anyEnabled = VALID_PROVIDERS.find((p) => settings.providers[p]?.enabled);
      chosen = anyEnabled || "gemini";
    }
  }

  const providerCfg = settings.providers[chosen];
  const parts: string[] = [];

  if (settings.clinicalGuardrails.specialtyPersona) {
    parts.push(`Specialty Perspective: ${settings.clinicalGuardrails.specialtyPersona}.`);
  }
  if (settings.clinicalGuardrails.zeroPiiMode) {
    parts.push("Zero-PII Mandate: Mask any names, phone numbers, addresses, SSN, Tax/NTN numbers, and CNIC with placeholders like [PATIENT NAME], [PHONE], [ADDRESS], [ID], [CNIC].");
  }
  if (settings.clinicalGuardrails.strictEvidenceCitations) {
    parts.push("Evidence Mandate: Anchor clinical assessments and management recommendations to established medical guidelines and peer-reviewed trials.");
  }
  if (providerCfg.reasoningEffort === "concise") {
    parts.push("Response Style: Keep explanations concise, high-yield, and action-oriented.");
  } else if (providerCfg.reasoningEffort === "comprehensive") {
    parts.push("Response Style: Provide thorough, attending-level clinical rationale and physiological depth.");
  }
  if (providerCfg.customSystemDirective.trim()) {
    parts.push(`Clinician Custom Directive: ${providerCfg.customSystemDirective.trim()}`);
  }

  return {
    provider: chosen,
    model: providerCfg.model,
    systemAppendix: parts.join(" "),
    reasoningEffort: providerCfg.reasoningEffort,
  };
}

function stripJsonFences(text: string): string {
  let clean = text.trim();
  if (clean.startsWith("```json")) {
    clean = clean.replace(/^```json\s*/i, "").replace(/\s*```$/, "");
  } else if (clean.startsWith("```")) {
    clean = clean.replace(/^```\s*/, "").replace(/\s*```$/, "");
  }
  return clean.trim();
}

interface ImageInput {
  data: string;
  mimeType: string;
}

interface UnifiedGenerateOptions {
  settings?: Partial<AIPluginSettings>;
  task: AITaskCategory;
  systemInstruction: string;
  prompt: string;
  images?: ImageInput[];
  expectJson?: boolean;
  geminiSchema?: any;
  jsonSchemaHint?: string;
}

function sanitizeImage(img: ImageInput): { base64: string; mimeType: string } {
  const mimeType = ALLOWED_MIME_TYPES.has(img.mimeType) ? img.mimeType : "image/jpeg";
  const base64 = img.data.includes(",") ? img.data.split(",")[1] : img.data;
  return { base64, mimeType };
}

async function generateWithClaude(
  model: string,
  systemInstruction: string,
  prompt: string,
  images: ImageInput[] = [],
  expectJson = false,
  jsonSchemaHint?: string
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("Anthropic Claude plugin is not configured on the server (ANTHROPIC_API_KEY missing in Secrets).");
  }

  const contentBlocks: any[] = [];
  for (const img of images) {
    const cleanImg = sanitizeImage(img);
    contentBlocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: cleanImg.mimeType,
        data: cleanImg.base64,
      },
    });
  }

  const finalPrompt = expectJson
    ? `${prompt}\n\nIMPORTANT OUTPUT FORMAT: Return ONLY a valid JSON object or array matching the required schema. Do not include any markdown commentary outside the JSON.${jsonSchemaHint ? `\nRequired JSON Shape:\n${jsonSchemaHint}` : ""}`
    : prompt;

  contentBlocks.push({ type: "text", text: finalPrompt });

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: systemInstruction,
      messages: [{ role: "user", content: contentBlocks }],
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    let message = `Claude API error (${response.status})`;
    try {
      const parsed = JSON.parse(errBody);
      if (parsed?.error?.message) message = `Claude error: ${parsed.error.message}`;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  const data: any = await response.json();
  const text = (data.content || [])
    .filter((b: any) => b.type === "text")
    .map((b: any) => b.text)
    .join("\n");

  if (!text) {
    throw new Error("Empty response returned from Anthropic Claude.");
  }
  return expectJson ? stripJsonFences(text) : text;
}

async function generateWithChatGPT(
  model: string,
  systemInstruction: string,
  prompt: string,
  images: ImageInput[] = [],
  expectJson = false,
  jsonSchemaHint?: string
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OpenAI ChatGPT plugin is not configured on the server (OPENAI_API_KEY missing in Secrets).");
  }

  const userContent: any[] = [];
  for (const img of images) {
    const cleanImg = sanitizeImage(img);
    userContent.push({
      type: "image_url",
      image_url: {
        url: `data:${cleanImg.mimeType};base64,${cleanImg.base64}`,
      },
    });
  }

  const finalPrompt = expectJson
    ? `${prompt}\n\nIMPORTANT OUTPUT FORMAT: Return ONLY valid JSON matching the requested structure.${jsonSchemaHint ? `\nRequired JSON Shape:\n${jsonSchemaHint}` : ""}`
    : prompt;

  userContent.push({ type: "text", text: finalPrompt });

  const body: any = {
    model,
    messages: [
      { role: "system", content: systemInstruction },
      {
        role: "user",
        content: images.length > 0 ? userContent : finalPrompt,
      },
    ],
  };

  // o3-mini supports reasoning models; only set json_object if expecting an object (not top-level array)
  if (expectJson && (!jsonSchemaHint || !jsonSchemaHint.trim().startsWith("["))) {
    body.response_format = { type: "json_object" };
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    let message = `OpenAI API error (${response.status})`;
    try {
      const parsed = JSON.parse(errBody);
      if (parsed?.error?.message) message = `ChatGPT error: ${parsed.error.message}`;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  const data: any = await response.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("Empty response returned from OpenAI ChatGPT.");
  }
  return expectJson ? stripJsonFences(text) : text;
}

async function generateWithGemini(
  model: string,
  systemInstruction: string,
  prompt: string,
  images: ImageInput[] = [],
  expectJson = false,
  geminiSchema?: any,
  reasoningEffort: "concise" | "balanced" | "comprehensive" = "balanced"
): Promise<string> {
  const ai = getGeminiAI();

  let contents: any;
  if (images.length > 0) {
    const parts: any[] = images.map((img) => {
      const cleanImg = sanitizeImage(img);
      return {
        inlineData: {
          data: cleanImg.base64,
          mimeType: cleanImg.mimeType,
        },
      };
    });
    parts.push({ text: prompt });
    contents = { parts };
  } else {
    contents = prompt;
  }

  const config: any = {
    systemInstruction,
  };

  if (expectJson) {
    config.responseMimeType = "application/json";
    if (geminiSchema) {
      config.responseSchema = geminiSchema;
    }
  }

  // ThinkingLevel is supported on Gemini 3 and Gemini 4 series
  if (model.startsWith("gemini-4") || model.startsWith("gemini-3")) {
    if (reasoningEffort === "concise" && model !== "gemini-3.1-flash-lite") {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else if (reasoningEffort === "comprehensive" && (model === "gemini-4-neon" || model === "gemini-4-hydrogen")) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
    } else if (model !== "gemini-3.1-flash-lite") {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
  }

  try {
    const response = await ai.models.generateContent({
      model,
      contents,
      config,
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response returned from Google Gemini.");
    }
    return expectJson ? stripJsonFences(text) : text;
  } catch (err: any) {
    const rawMsg = err?.message || String(err);
    if (rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("403")) {
      throw new Error(
        "Google Generative Language API returned Permission Denied (403). Please verify that the Generative Language API is enabled on your Google Cloud Project or select an active key in AI Studio Settings > Secrets."
      );
    }
    if (rawMsg.includes("RESOURCE_EXHAUSTED") || rawMsg.includes("429")) {
      throw new Error(
        "Gemini rate limit or quota reached (429). Please retry in a moment or select a billing-enabled key in Settings > Secrets."
      );
    }
    throw err;
  }
}

async function runUnifiedAI(opts: UnifiedGenerateOptions): Promise<string> {
  const settings = normalizeSettings(opts.settings);
  const { provider, model, systemAppendix, reasoningEffort } = resolveProviderForTask(settings, opts.task);
  const fullSystem = systemAppendix
    ? `${opts.systemInstruction}\n\n${systemAppendix}`
    : opts.systemInstruction;

  if (provider === "claude") {
    return generateWithClaude(
      model,
      fullSystem,
      opts.prompt,
      opts.images,
      opts.expectJson,
      opts.jsonSchemaHint
    );
  }

  if (provider === "chatgpt") {
    return generateWithChatGPT(
      model,
      fullSystem,
      opts.prompt,
      opts.images,
      opts.expectJson,
      opts.jsonSchemaHint
    );
  }

  return generateWithGemini(
    model,
    fullSystem,
    opts.prompt,
    opts.images,
    opts.expectJson,
    opts.geminiSchema,
    reasoningEffort
  );
}

// ============================================================================
// Task Handlers
// ============================================================================

export async function handleExtractNotesFromImages(
  images: ImageInput[],
  settings?: Partial<AIPluginSettings>
): Promise<string> {
  const prompt = `Analyze these images of clinical progress notes and/or lab results.
      
Extract all relevant clinical information, including:
- Subjective complaints and history
- Objective physical exam findings and vitals
- Assessment and Differential Diagnoses
- Plan (medications, procedures, follow-ups)
- Any laboratory values or results

Output the extracted information as a comprehensive, highly structured clinical note. Do not invent any information. If something is illegible, note it as [illegible].`;

  return runUnifiedAI({
    settings,
    task: "medicalImaging",
    systemInstruction:
      "You are an expert OCR and clinical scribe assistant. Accurately transcribe and structure handwritten or printed medical notes and lab reports into a clean, professional clinical summary.",
    prompt,
    images,
  });
}

export async function handleInterpretMedicalImage(
  base64Image: string,
  mimeType: string,
  context = "",
  settings?: Partial<AIPluginSettings>
): Promise<string> {
  const prompt = `Analyze this medical image (ECG, Echo, CT, MRI, X-ray, etc.).

Patient Context: "${context}"

Provide a structured interpretation including:
1. Modality and Quality
2. Primary Findings
3. Secondary/Incidental Findings
4. Clinical Impression
5. Recommendations

Keep it concise, professional, and directly relevant to the patient context.`;

  return runUnifiedAI({
    settings,
    task: "medicalImaging",
    systemInstruction:
      "You are an expert radiologist and cardiologist AI assistant. You provide highly accurate, structured interpretations of medical imaging.",
    prompt,
    images: [{ data: base64Image, mimeType }],
  });
}

export async function handleCompileTranscript(
  transcript: string,
  settings?: Partial<AIPluginSettings>
): Promise<string> {
  const prompt = `Analyze this raw clinical transcript (which may be in any language, e.g., English, Urdu, Sindhi, Punjabi, Pashto, Arabic, French, German, Chinese, etc.):
"${transcript}"

Your task is to generate a highly professional, clean, and meticulously structured SOAP note from ambient clinical audio or transcriptions.

SOAP NOTE STANDARDS:
- **Subjective:** Capture the Chief Complaint (CC) in the patient's own words if possible. Detail the History of Present Illness (HPI) with precision (chronology, severity, aggravating/alleviating factors).
- **Objective:** List all Vital Signs and Physical Exam findings. Be specific about "observed" vs "reported" findings.
- **Assessment:** Provide a clear, evidence-based Primary Diagnosis. List Differential Diagnoses (DDx) with specific clinical justifications based on this transcript.
- **Plan:** Detail specific tests, exact medication dosages/frequencies (if mentioned), and follow-ups.

CRITICAL INSTRUCTIONS:
1. TRANSLATE: Translate the entire conversation to professional medical English. Support regional languages like Urdu, Sindhi, Punjabi, and Pashto.
2. CLINICAL PRECISION: You MUST catch and include ALL clinical information mentioned. Use standard medical terminology.
3. AGGRESSIVE NOISE FILTERING: Actively identify and exclude all non-clinical noise, irrelevant side conversations, casual small talk, and repetitive filler.
4. JUROR/AUDIENCE FILTERING: If this transcript is from a showcase or demo, AGGRESSIVELY FILTER out questions from jurors, audience comments, or any talk that isn't part of the actual patient-doctor interaction.
5. PII MASKING: Do NOT include real names, addresses, phone numbers, Social Security Numbers (SSN), Tax Numbers (NTN), or CNIC in the output. Use [PATIENT NAME], [ADDRESS], [PHONE], [ID], or [CNIC] if they appear in the transcript.
6. CLEAN & ON-POINT: Your output must be strictly clinical.
7. NO HALLUCINATION: Focus strictly on the information provided.`;

  const text = await runUnifiedAI({
    settings,
    task: "ambientScribe",
    systemInstruction:
      "You are an elite medical scribe and noise-canceling clinical processor. You handle multiple languages including Sindhi, Punjabi, and Pashto. Your primary job is to generate flawless, clean, and on-point SOAP notes from ambient clinical dictations, filtering out all noise, juror questions, and irrelevant chatter.",
    prompt,
  });

  return text.trim() || "Failed to compile SOAP notes.";
}

const AMBIENT_JSON_HINT = `{
  "labs": { "glucose": number, "sodium": number, "potassium": number, "chloride": number, "bicarbonate": number, "bun": number, "creatinine": number, "calcium": number, "ast": number, "alt": number, "alp": number, "bilirubin": number, "albumin": number, "totalProtein": number, "wbc": number, "hgb": number, "hct": number, "plt": number, "ph": number, "pco2": number, "po2": number, "lactate": number, "troponin": string, "bnp": number, "inr": number, "pt": number, "ptt": number, "crp": number, "esr": number, "ketones": string, "anionGap": number },
  "vitals": { "bp_sys": number, "bp_dia": number, "hr": number, "rr": number, "temp": number, "spo2": number },
  "status": "Alert" | "Confused" | "Drowsy" | "Unresponsive",
  "weightKg": number,
  "age": number,
  "gender": "Male" | "Female",
  "patientName": string,
  "historyNote": "SOAP note string",
  "scores": { "anionGap": number, "crCl": number, "timi": number, "grace": number, "qsofa": number, "curb65": number },
  "missingData": ["string"],
  "differentials": [{ "name": "string", "likelihood": "High" | "Medium" | "Low", "reasoning": "string" }],
  "provisionalDiagnosis": "string",
  "directionalQuery": "string",
  "managementPlan": [{ "action": "string", "guidelineSource": "string", "reasoning": "string" }],
  "adversarialAnalysis": { "summary": "string", "points": [{ "finding": "string", "contradicts": "string", "significance": "string" }] },
  "trendAnalysis": "string",
  "suggestedSteps": [{ "type": "history" | "exam" | "test", "label": "string", "reason": "string" }],
  "trajectory": { "risks": [{ "condition": "string", "probability": "string" }], "preventiveSteps": ["string"] },
  "blindspots": [{ "issue": "string", "severity": "High" | "Medium" | "Low" }],
  "debate": { "guidelineAgent": "string", "safetyAgent": "string", "riskAgent": "string", "finalRecommendation": "string" },
  "timeline": [{ "time": "string", "event": "string", "type": "admission" | "vital" | "lab" | "diagnosis" | "treatment" }],
  "references": [{ "citation": "string", "url": "string" }]
}`;

const AMBIENT_GEMINI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    labs: {
      type: Type.OBJECT,
      properties: {
        glucose: { type: Type.NUMBER },
        sodium: { type: Type.NUMBER },
        potassium: { type: Type.NUMBER },
        chloride: { type: Type.NUMBER },
        bicarbonate: { type: Type.NUMBER },
        bun: { type: Type.NUMBER },
        creatinine: { type: Type.NUMBER },
        calcium: { type: Type.NUMBER },
        ast: { type: Type.NUMBER },
        alt: { type: Type.NUMBER },
        alp: { type: Type.NUMBER },
        bilirubin: { type: Type.NUMBER },
        albumin: { type: Type.NUMBER },
        totalProtein: { type: Type.NUMBER },
        wbc: { type: Type.NUMBER },
        hgb: { type: Type.NUMBER },
        hct: { type: Type.NUMBER },
        plt: { type: Type.NUMBER },
        ph: { type: Type.NUMBER },
        pco2: { type: Type.NUMBER },
        po2: { type: Type.NUMBER },
        lactate: { type: Type.NUMBER },
        troponin: { type: Type.STRING },
        bnp: { type: Type.NUMBER },
        inr: { type: Type.NUMBER },
        pt: { type: Type.NUMBER },
        ptt: { type: Type.NUMBER },
        crp: { type: Type.NUMBER },
        esr: { type: Type.NUMBER },
        ketones: { type: Type.STRING },
        anionGap: { type: Type.NUMBER },
      },
    },
    vitals: {
      type: Type.OBJECT,
      properties: {
        bp_sys: { type: Type.NUMBER },
        bp_dia: { type: Type.NUMBER },
        hr: { type: Type.NUMBER },
        rr: { type: Type.NUMBER },
        temp: { type: Type.NUMBER },
        spo2: { type: Type.NUMBER },
      },
    },
    status: { type: Type.STRING },
    weightKg: { type: Type.NUMBER },
    age: { type: Type.NUMBER },
    gender: { type: Type.STRING },
    patientName: { type: Type.STRING },
    historyNote: {
      type: Type.STRING,
      description:
        "A meticulously structured clinical note in SOAP format. The 'Assessment' and 'Plan' sections must be highly specific, evidence-based, and provide clear clinical justifications for every finding and recommendation.",
    },
    scores: {
      type: Type.OBJECT,
      properties: {
        anionGap: { type: Type.NUMBER },
        crCl: { type: Type.NUMBER },
        timi: { type: Type.NUMBER },
        grace: { type: Type.NUMBER },
        qsofa: { type: Type.NUMBER },
        curb65: { type: Type.NUMBER },
      },
    },
    missingData: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    differentials: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          likelihood: { type: Type.STRING },
          reasoning: { type: Type.STRING },
        },
        required: ["name", "likelihood", "reasoning"],
      },
    },
    provisionalDiagnosis: { type: Type.STRING },
    directionalQuery: { type: Type.STRING },
    managementPlan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING },
          guidelineSource: { type: Type.STRING },
          reasoning: { type: Type.STRING },
        },
        required: ["action", "guidelineSource", "reasoning"],
      },
    },
    adversarialAnalysis: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        points: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              finding: { type: Type.STRING },
              contradicts: { type: Type.STRING },
              significance: { type: Type.STRING },
            },
            required: ["finding", "contradicts", "significance"],
          },
        },
      },
      required: ["summary", "points"],
    },
    trendAnalysis: { type: Type.STRING },
    suggestedSteps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: ["history", "exam", "test"] },
          label: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ["type", "label", "reason"],
      },
    },
    trajectory: {
      type: Type.OBJECT,
      properties: {
        risks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              condition: { type: Type.STRING },
              probability: { type: Type.STRING },
            },
            required: ["condition", "probability"],
          },
        },
        preventiveSteps: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ["risks", "preventiveSteps"],
    },
    blindspots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          issue: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ["High", "Medium", "Low"] },
        },
        required: ["issue", "severity"],
      },
    },
    debate: {
      type: Type.OBJECT,
      properties: {
        guidelineAgent: { type: Type.STRING },
        safetyAgent: { type: Type.STRING },
        riskAgent: { type: Type.STRING },
        finalRecommendation: { type: Type.STRING },
      },
      required: ["guidelineAgent", "safetyAgent", "riskAgent", "finalRecommendation"],
    },
    timeline: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          time: { type: Type.STRING },
          event: { type: Type.STRING },
          type: { type: Type.STRING, enum: ["admission", "vital", "lab", "diagnosis", "treatment"] },
        },
        required: ["time", "event", "type"],
      },
    },
    references: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          citation: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: ["citation"],
      },
    },
  },
  required: [
    "historyNote",
    "missingData",
    "differentials",
    "provisionalDiagnosis",
    "directionalQuery",
    "managementPlan",
    "adversarialAnalysis",
    "trendAnalysis",
    "scores",
    "suggestedSteps",
    "trajectory",
    "blindspots",
    "debate",
    "timeline",
    "references",
  ],
};

export async function handleParseAmbientTranscript(
  transcript: string,
  previousHistory = "",
  settings?: Partial<AIPluginSettings>
) {
  const prompt = `Analyze this clinical transcript: "${transcript}"

Context from previous history (Trend context): "${previousHistory}"

Your task:
1. TRANSLATE & CLEAN: The transcript may be in any language or a mix (including Urdu, Sindhi, Punjabi, Pashto). Translate it internally to English. You MUST AGGRESSIVELY FILTER all non-clinical noise, juror talk, audience questions, and small talk.
2. CLINICAL PRECISION: Listen carefully for specific medical facts. Capture symptoms, durations, severities, and medications with exactness. Use formal medical terminology.
3. CLEAN SOAP NOTE: Generate a professional clinical note in SOAP format. Ensure the 'Subjective' section captures the patient's narrative accurately, and the 'Objective' section is strictly data-driven.
4. ACCURATE ASSESSMENT: Your assessment must be highly accurate and provide a prioritized list of differentials with clinical justifications based on the evidence in the transcript.
5. PII MASKING: AGGRESSIVELY MASK all names, phone numbers, addresses, Social Security Numbers (SSN), Tax Numbers (NTN), and CNIC with placeholders like [PATIENT NAME], [PHONE], [ADDRESS], [ID], [CNIC].
6. DATA EXTRACTION: Extract all provided clinical data (labs, vitals, age, weightKg, gender, status).
7. CALCULATE SCORES: Based on available data, calculate relevant scores (anionGap, crCl, timi, grace, qsofa, curb65).
8. DIRECTIONAL GUIDANCE: Provide next actions in 'directionalQuery'.
9. Identify missing data in 'missingData'.
10. Generate differentials in 'differentials'.
11. Guideline-directed management in 'managementPlan'.
12. ADVERSARIAL ANALYSIS in 'adversarialAnalysis'.
13. TREND ASSESSMENT in 'trendAnalysis'.
14. SUGGESTED STEPS in 'suggestedSteps'.
15. TRAJECTORY PREDICTION in 'trajectory'.
16. BLINDSPOT DETECTOR in 'blindspots'.
17. MULTI-AGENT DEBATE in 'debate'.
18. DYNAMIC TIMELINE in 'timeline'.
19. CLINICAL REFERENCES: Provide an array of up to 5 authoritative medical references (citations and optional URLs) that support the assessment, differentials, and management plan generated.

CRITICAL: You MUST generate clean, clinical, and on-point SOAP notes while filtering out all irrelevant background noise, juror comments, or non-medical conversation. Focus on accuracy and specificity.`;

  const jsonStr = await runUnifiedAI({
    settings,
    task: "ambientScribe",
    systemInstruction:
      "You are an elite medical scribe and clinical reasoning assistant handling multiple languages (Urdu, Sindhi, Punjabi, Pashto). Your primary job is to generate flawless, clean, and on-point SOAP notes from ambient clinical dictations. You MUST filter out noise and juror questions, and provide highly specific, accurate, and evidence-based clinical assessments.",
    prompt,
    expectJson: true,
    geminiSchema: AMBIENT_GEMINI_SCHEMA,
    jsonSchemaHint: AMBIENT_JSON_HINT,
  });

  return JSON.parse(jsonStr);
}

export async function handleGenerateManagementPlan(
  clinicalState: string,
  settings?: Partial<AIPluginSettings>
) {
  const prompt = `Based on the following clinical state, generate an automatic, scenario-relevant management plan.

Clinical State:
${clinicalState}

CRITICAL INSTRUCTIONS:
1. Provide a step-by-step guideline-directed management plan (e.g., AHA/ACC, KDIGO, GOLD, GINA, Surviving Sepsis Campaign).
2. Run drug interaction checks for any proposed medications and list them in 'drugInteractions'.
3. Calculate CrCl dose adjustments if renal function labs (e.g., creatinine, age, weight) are available and put in 'crclDoseAdjustment'.
4. Note any specific drug toxicity warnings or monitoring required in 'toxicityWarnings'.
5. Each step must include the action, the specific guideline source/rationale, and detailed reasoning.
6. Include "return to ER" criteria and specific follow-up intervals.`;

  const geminiSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING },
        guidelineSource: { type: Type.STRING },
        reasoning: { type: Type.STRING },
        drugInteractions: { type: Type.ARRAY, items: { type: Type.STRING } },
        crclDoseAdjustment: { type: Type.STRING },
        toxicityWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["action", "guidelineSource", "reasoning"],
    },
  };

  const jsonHint = `[{ "action": "string", "guidelineSource": "string", "reasoning": "string", "drugInteractions": ["string"], "crclDoseAdjustment": "string", "toxicityWarnings": ["string"] }]`;

  const jsonStr = await runUnifiedAI({
    settings,
    task: "clinicalReasoning",
    systemInstruction:
      "You are an expert clinical pharmacist and attending physician. You provide precise, guideline-based management plans with rigorous attention to drug interactions, renal dosing (CrCl), and toxicity monitoring.",
    prompt,
    expectJson: true,
    geminiSchema,
    jsonSchemaHint: jsonHint,
  });

  const parsed = JSON.parse(jsonStr);
  return Array.isArray(parsed) ? parsed : parsed.managementPlan || parsed.steps || [];
}

export async function handleSimulateWhatIf(
  scenario: string,
  clinicalContext: string,
  settings?: Partial<AIPluginSettings>
) {
  const prompt = `You are an AI "What-If" Simulator for a medical application.

Clinical Context:
${clinicalContext}

Doctor's "What-If" Scenario:
"${scenario}"

Predict the effects of this scenario based on established clinical evidence and physiological principles.
Focus on:
- Mortality risk changes (quantify if possible).
- Probability of critical complications (e.g., septic shock, AKI, ARDS, MI).
- Physiological changes (e.g., "Expected drop in MAP", "Potential for hyperkalemia").
- Impact on length of stay or recovery trajectory.

Return a JSON object with:
1. "predictedEffects": An array of strings describing the predicted effects.
2. "reasoning": A detailed clinical explanation of why these effects are predicted, citing relevant pathophysiology.`;

  const geminiSchema = {
    type: Type.OBJECT,
    properties: {
      predictedEffects: { type: Type.ARRAY, items: { type: Type.STRING } },
      reasoning: { type: Type.STRING },
    },
    required: ["predictedEffects", "reasoning"],
  };

  const jsonStr = await runUnifiedAI({
    settings,
    task: "clinicalReasoning",
    systemInstruction:
      "You are a predictive clinical AI. Provide direct, quantitative (when possible), and realistic predictions based on the scenario.",
    prompt,
    expectJson: true,
    geminiSchema,
    jsonSchemaHint: `{ "predictedEffects": ["string"], "reasoning": "string" }`,
  });

  return JSON.parse(jsonStr);
}

export async function handleGeneratePeerReply(
  patientData: any,
  chatHistory: any[],
  settings?: Partial<AIPluginSettings>
): Promise<string> {
  const prompt = `You are a peer physician participating in a clinical case discussion.

Patient Case Details:
${JSON.stringify(patientData, null, 2)}

Recent Chat History:
${JSON.stringify(chatHistory, null, 2)}

Provide a helpful, insightful, and professional response to the latest message. Ask a relevant clinical question, suggest a differential diagnosis, or recommend a management step. Keep your response concise (1-3 sentences) and conversational, as if in a chat room. Do not use markdown formatting.`;

  return runUnifiedAI({
    settings,
    task: "clinicalReasoning",
    systemInstruction: "You are an expert peer physician collaborating on a case.",
    prompt,
  });
}

export async function handleGenerateManuscript(
  patientData: any,
  settings?: Partial<AIPluginSettings>
): Promise<string> {
  const prompt = `Generate a professional medical manuscript or case report based on the following patient data:
${JSON.stringify(patientData, null, 2)}

The manuscript should include:
1. Title
2. Abstract
3. Introduction
4. Case Presentation
5. Discussion
6. Conclusion

Format the response in Markdown.`;

  return runUnifiedAI({
    settings,
    task: "manuscript",
    systemInstruction:
      "You are an expert medical researcher and writer. You write high-quality, peer-reviewed level case reports. You strictly filter out non-clinical noise and focus on the medical significance of the case.",
    prompt,
  });
}

export async function handleFetchClinicalReasoning(
  query: string,
  patientData?: any,
  settings?: Partial<AIPluginSettings>
) {
  const patientContext = patientData
    ? `PATIENT CONTEXT:
Name: ${patientData.name}
Age: ${patientData.age || "Unknown"}
Gender: ${patientData.gender || "Unknown"}
MRN: ${patientData.mrn || "Unknown"}

LATEST CLINICAL STATE:
${JSON.stringify(patientData.history?.[0] || {}, null, 2)}

PAST HISTORY SUMMARY:
${(patientData.history || []).slice(1).map((h: any) => h.historyNote).join("\n---\n")}`
    : "No specific patient context provided. Provide a general but high-level evidence-based response.";

  const prompt = `You are an elite medical AI designed to outperform UpToDate, OpenEvidence, and Vera Health. You provide absolute latest, evidence-based clinical guidelines.

CRITICAL: Your response must NOT be generic. It MUST be tailored to the SPECIFIC PATIENT provided in the context. If no patient is provided, assume a standard adult but maintain high complexity.

QUERY: "${query}"

${patientContext}

Your response MUST be structured as a JSON object with the following keys:
1. "executiveSummary": A 2-3 sentence high-level summary for the physician. Focus on the core decision to be made.
2. "criticalTriggers": An array of "Decision Triggers" ({ trigger, action, priority: "EMERGENT" | "URGENT" | "ROUTINE" }).
3. "missingCriticalData": Array of missing tests, physical exam findings, or history points.
4. "guidelines": A clear overview of the latest guidelines relevant to the topic and how they apply to THIS SPECIFIC PATIENT.
5. "managementSteps": Step-by-step management instructions calibrated for this patient's age/weight/renal function.
6. "clinicalReasoning": Detailed evidence-based reasoning explaining the "WHY" behind the recommendations.
7. "blindspots": Analysis of common clinical pitfalls and cognitive biases.
8. "complications": Potential complications of the condition or the treatment itself.
9. "keyTrials": An array of up to 3 landmark or recent clinical trials ({ name, year, summary }).
10. "references": An array of up to 5 specific references ({ citation, url }).

INFORMATION ARCHITECTURE RULE:
- The "clinicalReasoning" section can be detailed, but use markdown (bolding, lists, headers) to ensure it is readable.
- The "executiveSummary" and "criticalTriggers" must be the most prominent information.`;

  const geminiSchema = {
    type: Type.OBJECT,
    properties: {
      executiveSummary: { type: Type.STRING },
      criticalTriggers: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            trigger: { type: Type.STRING },
            action: { type: Type.STRING },
            priority: { type: Type.STRING, enum: ["EMERGENT", "URGENT", "ROUTINE"] },
          },
          required: ["trigger", "action", "priority"],
        },
      },
      missingCriticalData: { type: Type.ARRAY, items: { type: Type.STRING } },
      guidelines: { type: Type.STRING },
      managementSteps: { type: Type.STRING },
      clinicalReasoning: { type: Type.STRING },
      blindspots: { type: Type.STRING },
      complications: { type: Type.STRING },
      keyTrials: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            year: { type: Type.STRING },
            summary: { type: Type.STRING },
          },
          required: ["name", "year", "summary"],
        },
      },
      references: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            citation: { type: Type.STRING },
            url: { type: Type.STRING },
          },
          required: ["citation"],
        },
      },
    },
    required: [
      "executiveSummary",
      "guidelines",
      "managementSteps",
      "clinicalReasoning",
      "blindspots",
      "complications",
      "keyTrials",
      "references",
    ],
  };

  const jsonHint = `{
  "executiveSummary": "string",
  "criticalTriggers": [{ "trigger": "string", "action": "string", "priority": "EMERGENT" | "URGENT" | "ROUTINE" }],
  "missingCriticalData": ["string"],
  "guidelines": "string",
  "managementSteps": "string",
  "clinicalReasoning": "string (markdown)",
  "blindspots": "string",
  "complications": "string",
  "keyTrials": [{ "name": "string", "year": "string", "summary": "string" }],
  "references": [{ "citation": "string", "url": "string" }]
}`;

  const jsonStr = await runUnifiedAI({
    settings,
    task: "clinicalReasoning",
    systemInstruction:
      "You are an expert, attending-level physician. You provide patient-specific, decision-driven clinical reasoning. You identify critical triggers for immediate action.",
    prompt,
    expectJson: true,
    geminiSchema,
    jsonSchemaHint: jsonHint,
  });

  return JSON.parse(jsonStr);
}

export async function handleAnalyzeVitalsTrend(
  history: any[],
  settings?: Partial<AIPluginSettings>
) {
  const vitalsData = (history || []).map((h) => ({
    time: new Date(h.timestamp).toLocaleString(),
    vitals: h.vitals,
  }));

  const prompt = `Analyze the following patient vitals trend over time:
${JSON.stringify(vitalsData, null, 2)}

Provide:
1. A clinical interpretation of the trends (e.g., stabilizing, deteriorating, specific patterns like Cushing's reflex or shock index).
2. A prediction of what might happen next based on these trends and what to watch out for.`;

  const geminiSchema = {
    type: Type.OBJECT,
    properties: {
      interpretation: { type: Type.STRING },
      prediction: { type: Type.STRING },
    },
    required: ["interpretation", "prediction"],
  };

  const jsonStr = await runUnifiedAI({
    settings,
    task: "clinicalReasoning",
    systemInstruction: "You are an expert ICU physician analyzing vital sign trends.",
    prompt,
    expectJson: true,
    geminiSchema,
    jsonSchemaHint: `{ "interpretation": "string", "prediction": "string" }`,
  });

  return JSON.parse(jsonStr);
}

export async function handleGenerateSpeech(
  text: string,
  settings?: Partial<AIPluginSettings>
): Promise<string> {
  const normalized = normalizeSettings(settings);
  const preferOpenAI =
    normalized.defaultProvider === "chatgpt" &&
    normalized.providers.chatgpt.enabled &&
    Boolean(process.env.OPENAI_API_KEY);

  if (preferOpenAI) {
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "alloy",
        input: text.slice(0, 4096),
      }),
    });

    if (response.ok) {
      const arrayBuf = await response.arrayBuffer();
      const base64Audio = Buffer.from(arrayBuf).toString("base64");
      return `data:audio/mp3;base64,${base64Audio}`;
    }
  }

  const ttsAi = getGeminiTtsAI();
  const response = await ttsAi.models.generateContent({
    model: "gemini-3.8-flash-lite-tts",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Read this clinical note clearly: ${text}`,
            speechMetadata: {
              style: "Clear, calm, professional attending physician",
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: "Kore" },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Failed to generate audio");
  }

  return `data:audio/wav;base64,${base64Audio}`;
}

export async function handleTestPlugin(
  provider: AIProviderId,
  model?: string
): Promise<{ provider: AIProviderId; model: string; ok: boolean; latencyMs: number; message: string }> {
  if (!VALID_PROVIDERS.includes(provider)) {
    return {
      provider,
      model: model || "",
      ok: false,
      latencyMs: 0,
      message: "Invalid plugin provider.",
    };
  }

  const resolvedModel = sanitizeModel(provider, model) || AI_PROVIDER_CATALOG[provider].models[0].id;
  const start = Date.now();
  const testPrompt = "Respond with exactly: AuraMD clinical plugin verified.";
  const system = "You are a medical AI plugin connectivity check. Reply briefly.";

  try {
    if (provider === "claude") {
      if (!process.env.ANTHROPIC_API_KEY) {
        return {
          provider,
          model: resolvedModel,
          ok: false,
          latencyMs: 0,
          message: "Anthropic Claude plugin is not configured (ANTHROPIC_API_KEY missing in server environment).",
        };
      }
      const reply = await generateWithClaude(resolvedModel, system, testPrompt);
      return {
        provider,
        model: resolvedModel,
        ok: true,
        latencyMs: Date.now() - start,
        message: reply.slice(0, 120),
      };
    }

    if (provider === "chatgpt") {
      if (!process.env.OPENAI_API_KEY) {
        return {
          provider,
          model: resolvedModel,
          ok: false,
          latencyMs: 0,
          message: "OpenAI ChatGPT plugin is not configured (OPENAI_API_KEY missing in server environment).",
        };
      }
      const reply = await generateWithChatGPT(resolvedModel, system, testPrompt);
      return {
        provider,
        model: resolvedModel,
        ok: true,
        latencyMs: Date.now() - start,
        message: reply.slice(0, 120),
      };
    }

    // Google Gemini
    if (!process.env.GEMINI_API_KEY) {
      return {
        provider,
        model: resolvedModel,
        ok: false,
        latencyMs: 0,
        message: "Google Gemini is not configured. Please select an active key in AI Studio Settings > Secrets.",
      };
    }

    const reply = await generateWithGemini(resolvedModel, system, testPrompt);
    return {
      provider,
      model: resolvedModel,
      ok: true,
      latencyMs: Date.now() - start,
      message: reply.slice(0, 120),
    };
  } catch (err: any) {
    const rawMsg = err?.message || String(err);
    let friendlyMessage = rawMsg;

    if (rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("403")) {
      friendlyMessage = "Google Generative Language API permission denied (403). Please verify that 'Generative Language API' is enabled in your Google Cloud Console or select an active key under AI Studio Settings > Secrets.";
    } else if (rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("400")) {
      friendlyMessage = "API key invalid or expired. Check credentials in AI Studio Settings > Secrets.";
    } else if (rawMsg.includes("RESOURCE_EXHAUSTED") || rawMsg.includes("429")) {
      friendlyMessage = "Rate limit or quota reached (429). Retry in a moment or upgrade quota tier.";
    }

    return {
      provider,
      model: resolvedModel,
      ok: false,
      latencyMs: Date.now() - start,
      message: friendlyMessage,
    };
  }
}
