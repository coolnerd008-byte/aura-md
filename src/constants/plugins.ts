import { AIPluginSettings, AIProviderId, AITaskCategory } from '../types';

export interface ProviderModelOption {
  id: string;
  label: string;
  tier: 'fast' | 'balanced' | 'deep';
  description: string;
}

export interface ProviderCatalogEntry {
  id: AIProviderId;
  name: string;
  vendor: string;
  tagline: string;
  capabilities: string[];
  models: ProviderModelOption[];
}

export const AI_PROVIDER_CATALOG: Record<AIProviderId, ProviderCatalogEntry> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    vendor: 'Google DeepMind',
    tagline: 'Multimodal clinical extraction, ambient multilingual scribing, and native medical audio.',
    capabilities: ['Ambient Scribe', 'Clinical Reasoning', 'Medical Imaging', 'Voice TTS'],
    models: [
      {
        id: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen',
        tier: 'balanced',
        description: 'Recommended default for fast clinical extraction, SOAP notes, and reasoning.',
      },
      {
        id: 'gemini-3.1-flash-lite',
        label: 'Gemini 3.1 Flash Lite',
        tier: 'fast',
        description: 'Ultra-low latency for rapid ambient dictation and quick summaries.',
      },
      {
        id: 'gemini-3.1-pro-preview',
        label: 'Gemini 3.1 Pro',
        tier: 'deep',
        description: 'High-precision multimodal analysis for imaging and complex differentials.',
      },
      {
        id: 'gemini-4-neon',
        label: 'Gemini 4 Neon',
        tier: 'deep',
        description: 'Deep medical reasoning and complex case synthesis (requires paid billing key).',
      },
    ],
  },
  claude: {
    id: 'claude',
    name: 'Anthropic Claude',
    vendor: 'Anthropic',
    tagline: 'Nuanced clinical prose, long-context chart synthesis, and rigorous differential reasoning.',
    capabilities: ['Ambient Scribe', 'Clinical Reasoning', 'Medical Imaging', 'Manuscripts'],
    models: [
      {
        id: 'claude-sonnet-4-5',
        label: 'Claude Sonnet 4.5',
        tier: 'balanced',
        description: 'Balanced clinical accuracy, structured SOAP formatting, and fast responses.',
      },
      {
        id: 'claude-opus-4-5',
        label: 'Claude Opus 4.5',
        tier: 'deep',
        description: 'Maximum diagnostic reasoning depth and peer-review manuscript drafting.',
      },
      {
        id: 'claude-3-7-sonnet-latest',
        label: 'Claude 3.7 Sonnet',
        tier: 'balanced',
        description: 'Reliable structured clinical analysis and guideline synthesis.',
      },
      {
        id: 'claude-3-5-haiku-latest',
        label: 'Claude 3.5 Haiku',
        tier: 'fast',
        description: 'High-speed ambient note cleaning and quick follow-up queries.',
      },
    ],
  },
  chatgpt: {
    id: 'chatgpt',
    name: 'OpenAI ChatGPT',
    vendor: 'OpenAI',
    tagline: 'Structured JSON clinical extraction, guideline protocols, and multimodal vision.',
    capabilities: ['Ambient Scribe', 'Clinical Reasoning', 'Medical Imaging', 'Voice TTS'],
    models: [
      {
        id: 'gpt-4o',
        label: 'GPT-4o',
        tier: 'balanced',
        description: 'Versatile multimodal model for clinical notes, vision, and reasoning.',
      },
      {
        id: 'gpt-4.1',
        label: 'GPT-4.1',
        tier: 'deep',
        description: 'High-instruction adherence for strict clinical protocols and citations.',
      },
      {
        id: 'o3-mini',
        label: 'o3-mini',
        tier: 'deep',
        description: 'Step-by-step clinical reasoning for complex differential diagnoses.',
      },
      {
        id: 'gpt-4o-mini',
        label: 'GPT-4o mini',
        tier: 'fast',
        description: 'Lightweight and fast for routine ambient scribing and summaries.',
      },
    ],
  },
};

export const AI_TASK_LABELS: Record<
  AITaskCategory,
  { label: string; description: string }
> = {
  ambientScribe: {
    label: 'Ambient Scribe & SOAP Notes',
    description: 'Live dictation compilation, multilingual translation, and clinical data extraction.',
  },
  clinicalReasoning: {
    label: 'Clinical Reasoning & DDx',
    description: 'Evidence-based assessments, management plans, vitals trends, and what-if simulations.',
  },
  medicalImaging: {
    label: 'Medical Imaging & OCR',
    description: 'ECG, radiograph, CT/MRI interpretation and handwritten note extraction.',
  },
  manuscript: {
    label: 'Manuscripts & Case Reports',
    description: 'Peer-review quality case report drafting and clinical synthesis.',
  },
};

export const SPECIALTY_PERSONAS = [
  'Attending Internal Medicine & Critical Care',
  'Emergency Medicine & Acute Stabilization',
  'Cardiology & Electrocardiology',
  'Pulmonology & ICU',
  'Endocrinology & Metabolic Disorders',
  'Primary Care & Family Medicine',
];

export const DEFAULT_AI_PLUGIN_SETTINGS: AIPluginSettings = {
  defaultProvider: 'gemini',
  taskRouting: {
    ambientScribe: 'gemini',
    clinicalReasoning: 'gemini',
    medicalImaging: 'gemini',
    manuscript: 'gemini',
  },
  clinicalGuardrails: {
    strictEvidenceCitations: true,
    zeroPiiMode: true,
    specialtyPersona: 'Attending Internal Medicine & Critical Care',
  },
  providers: {
    gemini: {
      enabled: true,
      model: 'gemini-4-hydrogen',
      reasoningEffort: 'balanced',
      customSystemDirective: '',
    },
    claude: {
      enabled: false,
      model: 'claude-sonnet-4-5',
      reasoningEffort: 'balanced',
      customSystemDirective: '',
    },
    chatgpt: {
      enabled: false,
      model: 'gpt-4o',
      reasoningEffort: 'balanced',
      customSystemDirective: '',
    },
  },
};
