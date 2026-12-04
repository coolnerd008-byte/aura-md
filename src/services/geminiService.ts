import {
  ClinicalState,
  ClinicalLabs,
  Vitals,
  Differential,
  ManagementStep,
  AdversarialPoint,
  PatientProfile,
  AIProviderId,
  PluginTestResult,
} from "../types";
import { loadAIPluginSettings } from "./pluginSettingsService";
import { getAuthHeaders } from "./authService";

export interface ExtractedClinicalData {
  labs: Partial<ClinicalLabs>;
  vitals: Partial<Vitals>;
  status?: ClinicalState["status"];
  weightKg?: number;
  age?: number;
  gender?: "Male" | "Female";
  patientName?: string;
  historyNote: string;
  scores: ClinicalState["scores"];
  missingData: string[];
  differentials: Differential[];
  provisionalDiagnosis?: string;
  directionalQuery?: string;
  managementPlan?: ManagementStep[];
  adversarialAnalysis?: {
    summary: string;
    points: AdversarialPoint[];
  };
  trendAnalysis?: string;
  suggestedSteps?: {
    type: "history" | "exam" | "test";
    label: string;
    reason: string;
  }[];
  trajectory?: ClinicalState["trajectory"];
  blindspots?: ClinicalState["blindspots"];
  debate?: ClinicalState["debate"];
  timeline?: ClinicalState["timeline"];
  references?: { citation: string; url?: string }[];
}

export interface ClinicalReasoningResult {
  executiveSummary: string;
  criticalTriggers?: {
    trigger: string;
    action: string;
    priority: "EMERGENT" | "URGENT" | "ROUTINE";
  }[];
  missingCriticalData?: string[];
  guidelines: string;
  managementSteps: string;
  clinicalReasoning: string;
  blindspots: string;
  complications: string;
  keyTrials: {
    name: string;
    year: string;
    summary: string;
  }[];
  references: {
    citation: string;
    url?: string;
  }[];
}

async function postAI<T>(endpoint: string, payload: Record<string, any>): Promise<T> {
  const pluginSettings = loadAIPluginSettings();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ ...payload, pluginSettings }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `AI request failed (${response.status})`);
  }
  return data as T;
}

export const extractNotesFromImages = async (
  images: { data: string; mimeType: string }[]
): Promise<string> => {
  const data = await postAI<{ text: string }>("/api/ai/extract-notes", { images });
  return data.text || "Failed to extract notes from images.";
};

export const interpretMedicalImage = async (
  base64Image: string,
  mimeType: string,
  context: string = ""
): Promise<string> => {
  const data = await postAI<{ text: string }>("/api/ai/interpret-image", {
    base64Image,
    mimeType,
    context,
  });
  return data.text || "No interpretation provided.";
};

export const compileTranscript = async (transcript: string): Promise<string> => {
  const data = await postAI<{ text: string }>("/api/ai/compile-transcript", {
    transcript,
  });
  return data.text || "Failed to compile SOAP notes.";
};

export const parseAmbientTranscript = async (
  transcript: string,
  previousHistory: string = ""
): Promise<ExtractedClinicalData> => {
  return postAI<ExtractedClinicalData>("/api/ai/parse-ambient", {
    transcript,
    previousHistory,
  });
};

export const generateManagementPlan = async (
  clinicalState: string
): Promise<ManagementStep[]> => {
  const data = await postAI<{ plan: ManagementStep[] }>("/api/ai/management-plan", {
    clinicalState,
  });
  return data.plan || [];
};

export const simulateWhatIf = async (scenario: string, clinicalContext: string) => {
  return postAI<{ predictedEffects: string[]; reasoning: string }>(
    "/api/ai/simulate-whatif",
    {
      scenario,
      clinicalContext,
    }
  );
};

export const generatePeerReply = async (patientData: any, chatHistory: any[]) => {
  try {
    const data = await postAI<{ text: string }>("/api/ai/peer-reply", {
      patientData,
      chatHistory,
    });
    return data.text || "I'm currently reviewing the case details. Please hold on.";
  } catch (error) {
    console.error("Error generating peer reply:", error);
    return "I'm having trouble connecting right now. Please try again later.";
  }
};

export const generateManuscript = async (patientData: any): Promise<string> => {
  const data = await postAI<{ text: string }>("/api/ai/manuscript", {
    patientData,
  });
  return data.text || "Failed to generate manuscript.";
};

export const fetchClinicalReasoning = async (
  query: string,
  patientData?: PatientProfile
): Promise<ClinicalReasoningResult> => {
  return postAI<ClinicalReasoningResult>("/api/ai/clinical-reasoning", {
    query,
    patientData,
  });
};

export const analyzeVitalsTrend = async (
  history: any[]
): Promise<{ interpretation: string; prediction: string }> => {
  return postAI<{ interpretation: string; prediction: string }>("/api/ai/vitals-trend", {
    history,
  });
};

export const generateSpeech = async (text: string): Promise<string> => {
  const data = await postAI<{ audioDataUrl: string }>("/api/ai/tts", { text });
  return data.audioDataUrl;
};

export const testAIPlugin = async (
  provider: AIProviderId,
  model?: string
): Promise<PluginTestResult> => {
  try {
    const response = await fetch("/api/ai/test", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ provider, model }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        provider,
        model: model || "",
        ok: false,
        latencyMs: 0,
        message: data?.message || data?.error || `Verification failed (${response.status})`,
      };
    }
    return data as PluginTestResult;
  } catch (err: any) {
    return {
      provider,
      model: model || "",
      ok: false,
      latencyMs: 0,
      message: err?.message || "Failed to contact verification endpoint.",
    };
  }
};
