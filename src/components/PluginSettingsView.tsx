import React, { useState } from 'react';
import {
  Sliders,
  Sparkles,
  Brain,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  ShieldCheck,
  BookOpen,
  Stethoscope,
  Play,
  ArrowRightLeft,
} from 'lucide-react';
import {
  AIPluginSettings,
  AIProviderId,
  AITaskCategory,
  PluginTestResult,
} from '../types';
import {
  AI_PROVIDER_CATALOG,
  AI_TASK_LABELS,
  DEFAULT_AI_PLUGIN_SETTINGS,
  SPECIALTY_PERSONAS,
} from '../constants/plugins';
import { testAIPlugin } from '../services/geminiService';

interface PluginSettingsViewProps {
  settings: AIPluginSettings;
  onUpdateSettings: (next: AIPluginSettings) => void;
}

const PROVIDER_ORDER: AIProviderId[] = ['gemini', 'claude', 'chatgpt'];
const TASK_ORDER: AITaskCategory[] = [
  'ambientScribe',
  'clinicalReasoning',
  'medicalImaging',
  'manuscript',
];

const PROVIDER_STYLES: Record<
  AIProviderId,
  {
    accentText: string;
    accentBg: string;
    accentBorder: string;
    ring: string;
    badge: string;
  }
> = {
  gemini: {
    accentText: 'text-cyan-400',
    accentBg: 'bg-cyan-500/10',
    accentBorder: 'border-cyan-500/40',
    ring: 'ring-1 ring-cyan-500/20',
    badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  },
  claude: {
    accentText: 'text-amber-400',
    accentBg: 'bg-amber-500/10',
    accentBorder: 'border-amber-500/40',
    ring: 'ring-1 ring-amber-500/20',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  },
  chatgpt: {
    accentText: 'text-emerald-400',
    accentBg: 'bg-emerald-500/10',
    accentBorder: 'border-emerald-500/40',
    ring: 'ring-1 ring-emerald-500/20',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  },
};

function ProviderIcon({ id, className }: { id: AIProviderId; className?: string }) {
  if (id === 'gemini') return <Sparkles className={className} />;
  if (id === 'claude') return <Brain className={className} />;
  return <MessageSquare className={className} />;
}

export default function PluginSettingsView({
  settings,
  onUpdateSettings,
}: PluginSettingsViewProps) {
  const [testingProvider, setTestingProvider] = useState<AIProviderId | null>(null);
  const [testResults, setTestResults] = useState<Partial<Record<AIProviderId, PluginTestResult>>>({});
  const [savedNotice, setSavedNotice] = useState(false);

  const commit = (next: AIPluginSettings) => {
    onUpdateSettings(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleToggleProvider = (id: AIProviderId) => {
    const currentlyEnabled = settings.providers[id].enabled;
    const enabledOthers = PROVIDER_ORDER.filter(
      (p) => p !== id && settings.providers[p].enabled
    );

    // Ensure at least one plugin stays enabled
    if (currentlyEnabled && enabledOthers.length === 0) {
      return;
    }

    const nextEnabled = !currentlyEnabled;
    let nextDefault = settings.defaultProvider;
    const nextRouting = { ...settings.taskRouting };

    if (!nextEnabled) {
      const fallback = enabledOthers[0];
      if (nextDefault === id) nextDefault = fallback;
      TASK_ORDER.forEach((t) => {
        if (nextRouting[t] === id) {
          nextRouting[t] = fallback;
        }
      });
    }

    commit({
      ...settings,
      defaultProvider: nextDefault,
      taskRouting: nextRouting,
      providers: {
        ...settings.providers,
        [id]: {
          ...settings.providers[id],
          enabled: nextEnabled,
        },
      },
    });
  };

  const handleSetDefault = (id: AIProviderId) => {
    commit({
      ...settings,
      defaultProvider: id,
      providers: {
        ...settings.providers,
        [id]: {
          ...settings.providers[id],
          enabled: true,
        },
      },
    });
  };

  const handleApplyDefaultToAllTasks = (id: AIProviderId = settings.defaultProvider) => {
    commit({
      ...settings,
      defaultProvider: id,
      providers: {
        ...settings.providers,
        [id]: {
          ...settings.providers[id],
          enabled: true,
        },
      },
      taskRouting: {
        ambientScribe: id,
        clinicalReasoning: id,
        medicalImaging: id,
        manuscript: id,
      },
    });
  };

  const handleModelChange = (id: AIProviderId, model: string) => {
    commit({
      ...settings,
      providers: {
        ...settings.providers,
        [id]: {
          ...settings.providers[id],
          model,
        },
      },
    });
  };

  const handleEffortChange = (
    id: AIProviderId,
    reasoningEffort: 'concise' | 'balanced' | 'comprehensive'
  ) => {
    commit({
      ...settings,
      providers: {
        ...settings.providers,
        [id]: {
          ...settings.providers[id],
          reasoningEffort,
        },
      },
    });
  };

  const handleDirectiveChange = (id: AIProviderId, customSystemDirective: string) => {
    commit({
      ...settings,
      providers: {
        ...settings.providers,
        [id]: {
          ...settings.providers[id],
          customSystemDirective,
        },
      },
    });
  };

  const handleTaskRouteChange = (task: AITaskCategory, provider: AIProviderId) => {
    commit({
      ...settings,
      providers: {
        ...settings.providers,
        [provider]: {
          ...settings.providers[provider],
          enabled: true,
        },
      },
      taskRouting: {
        ...settings.taskRouting,
        [task]: provider,
      },
    });
  };

  const handleTestConnection = async (id: AIProviderId) => {
    setTestingProvider(id);
    try {
      const result = await testAIPlugin(id, settings.providers[id].model);
      setTestResults((prev) => ({ ...prev, [id]: result }));
    } finally {
      setTestingProvider(null);
    }
  };

  const handleReset = () => {
    commit(DEFAULT_AI_PLUGIN_SETTINGS);
    setTestResults({});
  };

  return (
    <div className="flex-1 flex flex-col p-6 pt-24 lg:p-12 lg:pt-28 overflow-y-auto w-full max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
            <Sliders className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl lg:text-3xl font-bold text-white">AI Plugin Settings</h2>
              {savedNotice && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-md">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
            </div>
            <p className="text-sm text-[#a1aab5] mt-1">
              Manage Claude, Gemini, and ChatGPT clinical plugins, choose model tiers, and route clinical workflows.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => handleApplyDefaultToAllTasks(settings.defaultProvider)}
            className="flex items-center gap-2 px-4 py-2.5 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-xl text-xs font-bold transition-colors"
          >
            <ArrowRightLeft className="w-4 h-4" />
            Route All Tasks to {AI_PROVIDER_CATALOG[settings.defaultProvider].name}
          </button>
          <button
            onClick={handleReset}
            className="flex items-center gap-2 px-3.5 py-2.5 bg-[#1e2226] hover:bg-[#2c3137] text-[#a1aab5] hover:text-white border border-[#2c3137] rounded-xl text-xs font-bold transition-colors"
            title="Reset plugin settings to defaults"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>
        </div>
      </div>

      {/* Provider Plugin Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {PROVIDER_ORDER.map((id) => {
          const catalog = AI_PROVIDER_CATALOG[id];
          const config = settings.providers[id];
          const style = PROVIDER_STYLES[id];
          const isDefault = settings.defaultProvider === id;
          const selectedModelMeta =
            catalog.models.find((m) => m.id === config.model) || catalog.models[0];
          const testResult = testResults[id];

          return (
            <div
              key={id}
              className={`bg-[#1e2226] rounded-2xl border p-6 flex flex-col justify-between gap-5 transition-all ${
                isDefault
                  ? `${style.accentBorder} ${style.ring} shadow-xl`
                  : config.enabled
                  ? 'border-[#2c3137] hover:border-[#3a4149]'
                  : 'border-[#2c3137] opacity-75'
              }`}
            >
              <div className="space-y-5">
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl ${style.accentBg} border ${style.accentBorder} flex items-center justify-center shrink-0`}
                    >
                      <ProviderIcon id={id} className={`w-5 h-5 ${style.accentText}`} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white">{catalog.name}</h3>
                        {isDefault && (
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${style.badge}`}
                          >
                            Primary
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#a1aab5]">{catalog.vendor}</p>
                    </div>
                  </div>

                  {/* Enable/Disable Switch */}
                  <button
                    type="button"
                    onClick={() => handleToggleProvider(id)}
                    aria-label={`Toggle ${catalog.name} plugin`}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      config.enabled ? 'bg-cyan-500' : 'bg-[#2c3137]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        config.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <p className="text-xs text-[#a1aab5] leading-relaxed">{catalog.tagline}</p>

                {/* Capabilities */}
                <div className="flex flex-wrap gap-1.5">
                  {catalog.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="text-[10px] font-semibold text-[#d1d6dc] bg-[#121417] border border-[#2c3137] px-2 py-1 rounded-md"
                    >
                      {cap}
                    </span>
                  ))}
                </div>

                {/* Model Selector */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-[#a1aab5] uppercase tracking-wider">
                    Active Model
                  </label>
                  <select
                    value={config.model}
                    onChange={(e) => handleModelChange(id, e.target.value)}
                    disabled={!config.enabled}
                    className="w-full bg-[#121417] border border-[#2c3137] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500 disabled:opacity-50"
                  >
                    {catalog.models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.tier})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[#a1aab5] leading-snug">
                    {selectedModelMeta.description}
                  </p>
                </div>

                {/* Reasoning Effort */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-[#a1aab5] uppercase tracking-wider">
                    Reasoning Depth
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 bg-[#121417] p-1 rounded-xl border border-[#2c3137]">
                    {(['concise', 'balanced', 'comprehensive'] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        disabled={!config.enabled}
                        onClick={() => handleEffortChange(id, level)}
                        className={`py-1.5 rounded-lg text-[11px] font-bold capitalize transition-colors ${
                          config.reasoningEffort === level
                            ? 'bg-[#2c3137] text-white'
                            : 'text-[#a1aab5] hover:text-white'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Clinical Directive */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-[#a1aab5] uppercase tracking-wider">
                    Plugin Directive (Optional)
                  </label>
                  <textarea
                    rows={2}
                    disabled={!config.enabled}
                    value={config.customSystemDirective}
                    onChange={(e) => handleDirectiveChange(id, e.target.value)}
                    placeholder={`Custom instructions for ${catalog.name}...`}
                    className="w-full bg-[#121417] border border-[#2c3137] rounded-xl px-3 py-2 text-xs text-white placeholder-[#525b66] focus:outline-none focus:border-cyan-500 resize-none disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="space-y-3 pt-3 border-t border-[#2c3137]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSetDefault(id)}
                    disabled={isDefault}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-colors ${
                      isDefault
                        ? 'bg-[#121417] text-[#a1aab5] border border-[#2c3137] cursor-default'
                        : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30'
                    }`}
                  >
                    {isDefault ? 'Primary Engine' : 'Set as Primary'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTestConnection(id)}
                    disabled={testingProvider === id}
                    className="py-2.5 px-3.5 bg-[#121417] hover:bg-[#2c3137] text-white border border-[#2c3137] rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {testingProvider === id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-cyan-400" />
                    )}
                    Test
                  </button>
                </div>

                {testResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                      testResult.ok
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-red-500/10 border-red-500/30 text-red-300'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {testResult.ok
                          ? `Verified (${testResult.latencyMs}ms)`
                          : 'Verification Notice'}
                      </p>
                      <p className="text-[11px] opacity-90 break-words mt-0.5">
                        {testResult.message}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Clinical Workflow Routing + Guardrails */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-8">
        {/* Per-Task Routing */}
        <section className="bg-[#1e2226] border border-[#2c3137] rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <ArrowRightLeft className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-base font-bold text-white">Clinical Workflow Routing</h3>
              <p className="text-xs text-[#a1aab5]">
                Assign specialized plugins to specific clinical operations.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {TASK_ORDER.map((task) => {
              const meta = AI_TASK_LABELS[task];
              const assigned = settings.taskRouting[task];
              return (
                <div
                  key={task}
                  className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{meta.label}</p>
                    <p className="text-xs text-[#a1aab5] mt-0.5">{meta.description}</p>
                  </div>
                  <select
                    value={assigned}
                    onChange={(e) =>
                      handleTaskRouteChange(task, e.target.value as AIProviderId)
                    }
                    className="bg-[#1e2226] border border-[#2c3137] rounded-lg px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-cyan-500 shrink-0"
                  >
                    {PROVIDER_ORDER.map((pid) => (
                      <option key={pid} value={pid}>
                        {AI_PROVIDER_CATALOG[pid].name}
                        {!settings.providers[pid].enabled ? ' (Enable)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </section>

        {/* Global Clinical Guardrails */}
        <section className="bg-[#1e2226] border border-[#2c3137] rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-white">Clinical Guardrails &amp; Persona</h3>
              <p className="text-xs text-[#a1aab5]">
                Shared safety, privacy, and evidence standards enforced across all active plugins.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-2">
              <label className="flex items-center gap-2 text-xs font-bold text-[#a1aab5] uppercase tracking-wider">
                <Stethoscope className="w-4 h-4 text-cyan-400" />
                Attending Specialty Persona
              </label>
              <select
                value={settings.clinicalGuardrails.specialtyPersona}
                onChange={(e) =>
                  commit({
                    ...settings,
                    clinicalGuardrails: {
                      ...settings.clinicalGuardrails,
                      specialtyPersona: e.target.value,
                    },
                  })
                }
                className="w-full bg-[#1e2226] border border-[#2c3137] rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
              >
                {SPECIALTY_PERSONAS.map((persona) => (
                  <option key={persona} value={persona}>
                    {persona}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <BookOpen className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">Strict Evidence Citations</p>
                  <p className="text-xs text-[#a1aab5]">
                    Require guideline and clinical trial citations in assessments and reasoning.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  commit({
                    ...settings,
                    clinicalGuardrails: {
                      ...settings.clinicalGuardrails,
                      strictEvidenceCitations:
                        !settings.clinicalGuardrails.strictEvidenceCitations,
                    },
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  settings.clinicalGuardrails.strictEvidenceCitations
                    ? 'bg-cyan-500'
                    : 'bg-[#2c3137]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    settings.clinicalGuardrails.strictEvidenceCitations
                      ? 'translate-x-6'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">Zero-PII Output Mandate</p>
                  <p className="text-xs text-[#a1aab5]">
                    Instruct all plugins to mask CNIC, SSN, NTN, phone numbers, and addresses.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  commit({
                    ...settings,
                    clinicalGuardrails: {
                      ...settings.clinicalGuardrails,
                      zeroPiiMode: !settings.clinicalGuardrails.zeroPiiMode,
                    },
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  settings.clinicalGuardrails.zeroPiiMode ? 'bg-emerald-500' : 'bg-[#2c3137]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    settings.clinicalGuardrails.zeroPiiMode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
