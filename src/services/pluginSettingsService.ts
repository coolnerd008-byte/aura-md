import { AIPluginSettings, AIProviderId } from '../types';
import { AI_PROVIDER_CATALOG, DEFAULT_AI_PLUGIN_SETTINGS } from '../constants/plugins';

const STORAGE_KEY = 'auramd_ai_plugin_settings_v1';
const VALID_PROVIDERS: AIProviderId[] = ['gemini', 'claude', 'chatgpt'];

function validProvider(value: unknown, fallback: AIProviderId): AIProviderId {
  return typeof value === 'string' && VALID_PROVIDERS.includes(value as AIProviderId)
    ? (value as AIProviderId)
    : fallback;
}

function validModel(provider: AIProviderId, model: unknown): string {
  const models = AI_PROVIDER_CATALOG[provider].models.map((m) => m.id);
  return typeof model === 'string' && models.includes(model)
    ? model
    : DEFAULT_AI_PLUGIN_SETTINGS.providers[provider].model;
}

export const loadAIPluginSettings = (): AIPluginSettings => {
  if (typeof window === 'undefined') {
    return DEFAULT_AI_PLUGIN_SETTINGS;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AI_PLUGIN_SETTINGS;
    const parsed = JSON.parse(raw);
    const defaultProvider = validProvider(
      parsed?.defaultProvider,
      DEFAULT_AI_PLUGIN_SETTINGS.defaultProvider
    );
    return {
      defaultProvider,
      taskRouting: {
        ambientScribe: validProvider(
          parsed?.taskRouting?.ambientScribe,
          DEFAULT_AI_PLUGIN_SETTINGS.taskRouting.ambientScribe
        ),
        clinicalReasoning: validProvider(
          parsed?.taskRouting?.clinicalReasoning,
          DEFAULT_AI_PLUGIN_SETTINGS.taskRouting.clinicalReasoning
        ),
        medicalImaging: validProvider(
          parsed?.taskRouting?.medicalImaging,
          DEFAULT_AI_PLUGIN_SETTINGS.taskRouting.medicalImaging
        ),
        manuscript: validProvider(
          parsed?.taskRouting?.manuscript,
          DEFAULT_AI_PLUGIN_SETTINGS.taskRouting.manuscript
        ),
      },
      clinicalGuardrails: {
        ...DEFAULT_AI_PLUGIN_SETTINGS.clinicalGuardrails,
        ...(parsed?.clinicalGuardrails || {}),
      },
      providers: {
        gemini: {
          ...DEFAULT_AI_PLUGIN_SETTINGS.providers.gemini,
          ...(parsed?.providers?.gemini || {}),
          model: validModel('gemini', parsed?.providers?.gemini?.model),
        },
        claude: {
          ...DEFAULT_AI_PLUGIN_SETTINGS.providers.claude,
          ...(parsed?.providers?.claude || {}),
          model: validModel('claude', parsed?.providers?.claude?.model),
        },
        chatgpt: {
          ...DEFAULT_AI_PLUGIN_SETTINGS.providers.chatgpt,
          ...(parsed?.providers?.chatgpt || {}),
          model: validModel('chatgpt', parsed?.providers?.chatgpt?.model),
        },
      },
    };
  } catch {
    return DEFAULT_AI_PLUGIN_SETTINGS;
  }
};

export const saveAIPluginSettings = (settings: AIPluginSettings): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    console.error('Failed to persist AI plugin settings:', e);
  }
};
