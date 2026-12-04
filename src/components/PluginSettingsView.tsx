import React, { useState, useEffect } from 'react';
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
  Copy,
  Check,
  Terminal,
  Key,
  Pill,
  RefreshCw,
  Radio,
  ExternalLink,
  Code,
  Globe,
  Lock,
} from 'lucide-react';
import { getAuthHeaders } from '../services/authService';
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

  // MCP & External Connectors State
  const [activeMcpTab, setActiveMcpTab] = useState<'claude' | 'chatgpt' | 'tester' | 'tokens'>('claude');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [quotaInfo, setQuotaInfo] = useState<{ tier: string; count: number; limit: number; nextReset: string } | null>(null);
  const [testDrugInput, setTestDrugInput] = useState('Empagliflozin 10mg');
  const [testDrugResult, setTestDrugResult] = useState<any>(null);
  const [isTestingDrug, setIsTestingDrug] = useState(false);
  const [tokenList, setTokenList] = useState<Array<{ id: string; label: string; tokenPreview: string; createdAt: string }>>([]);
  const [defaultClinicToken, setDefaultClinicToken] = useState('auramd_sk_live_clinic_nexus');
  const [newTokenLabel, setNewTokenLabel] = useState('');
  const [createdRawToken, setCreatedRawToken] = useState<string | null>(null);
  const [isCreatingToken, setIsCreatingToken] = useState(false);
  const [isTestingMcp, setIsTestingMcp] = useState(false);
  const [mcpTestResult, setMcpTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const isPrivateAiStudioDev =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  useEffect(() => {
    fetch('/api/v1/usage')
      .then((r) => r.json())
      .then((d) => setQuotaInfo(d))
      .catch(() => {});

    fetch('/api/tokens', { headers: getAuthHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.tokens) setTokenList(d.tokens);
        if (d.defaultClinicToken) setDefaultClinicToken(d.defaultClinicToken);
      })
      .catch(() => {});
  }, []);

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleTestMcpEndpoint = async () => {
    setIsTestingMcp(true);
    setMcpTestResult(null);
    try {
      const initRes = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${defaultClinicToken}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'auramd-ui-probe', version: '1.0.0' },
          },
        }),
      });
      const initData = await initRes.json();
      if (!initRes.ok || initData?.error) {
        throw new Error(initData?.error?.message || `HTTP ${initRes.status}`);
      }

      const toolsRes = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${defaultClinicToken}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        }),
      });
      const toolsData = await toolsRes.json();
      const toolNames = (toolsData?.result?.tools || []).map((t: any) => t.name);
      setMcpTestResult({
        ok: true,
        message: `MCP Ready (${toolNames.length} tools: ${toolNames.join(', ')})`,
      });
    } catch (err: any) {
      setMcpTestResult({
        ok: false,
        message: err?.message || 'Failed to verify /mcp endpoint',
      });
    } finally {
      setIsTestingMcp(false);
    }
  };

  const handleTestPharmaMatch = async () => {
    if (!testDrugInput.trim()) return;
    setIsTestingDrug(true);
    try {
      const res = await fetch('/api/v1/pharma/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ genericName: testDrugInput.trim() }),
      });
      const data = await res.json();
      setTestDrugResult(data);
    } catch (err: any) {
      setTestDrugResult({ error: err?.message || 'Pharma test failed' });
    } finally {
      setIsTestingDrug(false);
    }
  };

  const handleCreateToken = async () => {
    if (!newTokenLabel.trim()) return;
    setIsCreatingToken(true);
    try {
      const res = await fetch('/api/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ label: newTokenLabel.trim() }),
      });
      const data = await res.json();
      if (data.token) {
        setCreatedRawToken(data.token);
        setNewTokenLabel('');
        // Refresh token list
        const refreshed = await fetch('/api/tokens', { headers: getAuthHeaders() }).then((r) => r.json());
        if (refreshed.tokens) setTokenList(refreshed.tokens);
      }
    } finally {
      setIsCreatingToken(false);
    }
  };

  const handleRevokeToken = async (id: string) => {
    await fetch(`/api/tokens/${id}`, { method: 'DELETE', headers: getAuthHeaders() });
    const refreshed = await fetch('/api/tokens', { headers: getAuthHeaders() }).then((r) => r.json());
    if (refreshed.tokens) setTokenList(refreshed.tokens);
  };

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
                        : testResult.message.includes('not configured') || testResult.message.includes('missing in server')
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                    ) : testResult.message.includes('not configured') || testResult.message.includes('missing in server') ? (
                      <Key className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {testResult.ok
                          ? `Verified (${testResult.latencyMs}ms)`
                          : testResult.message.includes('not configured') || testResult.message.includes('missing in server')
                          ? 'Key Required'
                          : 'Configuration Notice'}
                      </p>
                      <p className="text-[11px] opacity-90 break-words mt-0.5 leading-relaxed">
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

        {/* SECTION 3: Remote MCP Server & External AI Connectors */}
        <section className="bg-[#1e2226] rounded-2xl border border-[#2c3137] p-6 lg:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#2c3137] pb-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                <Radio className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="text-xl font-bold text-white">Remote MCP Server & External AI Connectors</h3>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-md">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    MCP Active (/mcp &amp; /mcp/sse)
                  </span>
                </div>
                <p className="text-sm text-[#a1aab5] mt-1">
                  Connect Anthropic Claude (Custom Connectors &amp; Desktop) and OpenAI ChatGPT Custom GPTs directly to AuraMD's clinical reasoning engine and Pakistan DRAP drug formulary.
                </p>
              </div>
            </div>

            {quotaInfo && (
              <div className="bg-[#121417] border border-[#2c3137] rounded-xl px-4 py-2.5 shrink-0 flex items-center gap-3">
                <Key className="w-4 h-4 text-cyan-400" />
                <div className="text-xs">
                  <span className="text-[#a1aab5]">Freemium Ledger: </span>
                  <span className="text-white font-bold">{quotaInfo.count}/{quotaInfo.limit} used</span>
                  <span className="text-cyan-400 ml-1.5 font-medium uppercase">({quotaInfo.tier})</span>
                </div>
              </div>
            )}
          </div>

          {/* Sub-Tabs */}
          <div className="flex items-center gap-2 border-b border-[#2c3137] pb-3 overflow-x-auto">
            <button
              onClick={() => setActiveMcpTab('claude')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                activeMcpTab === 'claude'
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  : 'text-[#a1aab5] hover:text-white hover:bg-[#2c3137]/40'
              }`}
            >
              <Brain className="w-4 h-4" />
              Claude MCP Setup
            </button>
            <button
              onClick={() => setActiveMcpTab('chatgpt')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                activeMcpTab === 'chatgpt'
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'text-[#a1aab5] hover:text-white hover:bg-[#2c3137]/40'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              ChatGPT Custom GPT Actions
            </button>
            <button
              onClick={() => setActiveMcpTab('tester')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                activeMcpTab === 'tester'
                  ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30'
                  : 'text-[#a1aab5] hover:text-white hover:bg-[#2c3137]/40'
              }`}
            >
              <Pill className="w-4 h-4" />
              Live DRAP Pharma Tester
            </button>
            <button
              onClick={() => setActiveMcpTab('tokens')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                activeMcpTab === 'tokens'
                  ? 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
                  : 'text-[#a1aab5] hover:text-white hover:bg-[#2c3137]/40'
              }`}
            >
              <Lock className="w-4 h-4" />
              API Tokens & Access
            </button>
          </div>

          {/* TAB 1: CLAUDE MCP SETUP */}
          {activeMcpTab === 'claude' && (
            <div className="space-y-6">
              {isPrivateAiStudioDev && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-xs text-amber-200 space-y-1.5">
                  <p className="font-bold text-amber-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    Preview URL Notice (Why Claude may say &ldquo;Couldn&apos;t sign in&rdquo;)
                  </p>
                  <p className="leading-relaxed">
                    You are currently viewing the private AI Studio dev preview (<code className="text-white">{window.location.hostname}</code>), which sits behind Google developer login. Claude&apos;s cloud servers cannot pass that preview cookie check. Use your <strong>publicly deployed URL</strong> (for example your <strong>Vercel</strong> deployment URL + <code className="text-white">/mcp</code>, or a deployed Cloud Run / Shared URL) when adding the connector in Claude.ai.
                  </p>
                </div>
              )}

              <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 text-xs text-[#a1aab5] space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-white font-semibold">How Claude connects to AuraMD:</p>
                    <p>
                      AuraMD supports both modern <strong>Streamable HTTP (<code className="text-white">/mcp</code>)</strong> with OAuth 2.1 discovery and legacy <strong>SSE (<code className="text-white">/mcp/sse</code>)</strong>, exposing 4 clinical tools:
                    </p>
                  </div>
                  <button
                    onClick={handleTestMcpEndpoint}
                    disabled={isTestingMcp}
                    className="px-3.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    {isTestingMcp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    Verify /mcp Endpoint
                  </button>
                </div>
                {mcpTestResult && (
                  <div
                    className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                      mcpTestResult.ok
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    {mcpTestResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                    <span>{mcpTestResult.message}</span>
                  </div>
                )}
                <ul className="list-disc list-inside space-y-1 pt-1 text-cyan-300">
                  <li><code className="text-white">assess_clinical_case</code>: Full differential diagnosis, critical triggers, and guideline management protocols.</li>
                  <li><code className="text-white">match_generic_to_brands</code>: Instant Pakistan DRAP & international brand equivalent resolution.</li>
                  <li><code className="text-white">analyze_ambient_encounter</code>: Ambient dictation and conversation parsing into structured SOAP.</li>
                  <li><code className="text-white">get_auramd_quota</code>: Real-time freemium analysis ledger verification.</li>
                </ul>
              </div>

              {/* Endpoints & Headers Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#121417] border border-amber-500/30 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-amber-300">Claude Custom Connector URL (Recommended)</span>
                    <button
                      onClick={() => handleCopy(`${window.location.origin}/mcp`, 'mcp_http')}
                      className="flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 transition-colors"
                    >
                      {copiedKey === 'mcp_http' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'mcp_http' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block bg-[#1e2226] text-amber-300 font-mono text-xs p-2.5 rounded-lg border border-[#2c3137] break-all">
                    {window.location.origin}/mcp
                  </code>
                </div>

                <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#a1aab5]">Legacy SSE Transport URL</span>
                    <button
                      onClick={() => handleCopy(`${window.location.origin}/mcp/sse`, 'sse')}
                      className="flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 transition-colors"
                    >
                      {copiedKey === 'sse' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'sse' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block bg-[#1e2226] text-amber-200/80 font-mono text-xs p-2.5 rounded-lg border border-[#2c3137] break-all">
                    {window.location.origin}/mcp/sse
                  </code>
                </div>

                <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#a1aab5]">Authorization Header</span>
                    <button
                      onClick={() => handleCopy(`Bearer ${defaultClinicToken}`, 'token')}
                      className="flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                    >
                      {copiedKey === 'token' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'token' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block bg-[#1e2226] text-cyan-300 font-mono text-xs p-2.5 rounded-lg border border-[#2c3137] break-all">
                    Bearer {defaultClinicToken}
                  </code>
                </div>
              </div>

              {/* Claude Desktop Config Snippet */}
              <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      Claude Desktop Config (claude_desktop_config.json)
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      const cfg = JSON.stringify(
                        {
                          mcpServers: {
                            auramd: {
                              url: `${window.location.origin}/mcp`,
                              headers: {
                                Authorization: `Bearer ${defaultClinicToken}`,
                              },
                            },
                          },
                        },
                        null,
                        2
                      );
                      handleCopy(cfg, 'claude_config');
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-semibold transition-colors"
                  >
                    {copiedKey === 'claude_config' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'claude_config' ? 'Copied Configuration!' : 'Copy 1-Click JSON Config'}
                  </button>
                </div>
                <pre className="bg-[#1e2226] border border-[#2c3137] text-amber-200/90 text-xs font-mono p-4 rounded-xl overflow-x-auto leading-relaxed">
{JSON.stringify(
  {
    mcpServers: {
      auramd: {
        url: `${window.location.origin}/mcp`,
        headers: {
          Authorization: `Bearer ${defaultClinicToken}`,
        },
      },
    },
  },
  null,
  2
)}
                </pre>
                <div className="text-xs text-[#a1aab5] leading-relaxed space-y-1">
                  <p>
                    <span className="text-white font-medium">Claude.ai Web / Desktop Custom Connector: </span>
                    Open <strong>Settings &gt; Connectors &gt; Add custom connector</strong> and paste your public deployment URL ending in <code className="text-white">/mcp</code>. If Claude prompts to authorize, click <strong>Authorize &amp; Connect to AuraMD</strong>.
                  </p>
                  <p>
                    <span className="text-white font-medium">Claude Desktop JSON Config: </span>
                    Open <strong>Settings &gt; Developer &gt; Edit Config</strong>, paste the snippet into <code className="text-white">claude_desktop_config.json</code>, and restart Claude.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CHATGPT CUSTOM GPT ACTIONS */}
          {activeMcpTab === 'chatgpt' && (
            <div className="space-y-6">
              <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 text-xs text-[#a1aab5] space-y-1.5">
                <p className="text-white font-semibold">Connect OpenAI ChatGPT to AuraMD:</p>
                <p>
                  AuraMD provides a complete OpenAPI 3.1 REST bridge at <code className="text-white">/api/v1/openapi.json</code>. You can paste this schema into any Custom GPT to give ChatGPT direct access to AuraMD's clinical assessment and Pakistan DRAP drug matching APIs.
                </p>
              </div>

              <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#a1aab5]">ChatGPT Custom GPT Action Schema URL</span>
                  <button
                    onClick={() => handleCopy(`${window.location.origin}/api/v1/openapi.json`, 'openapi')}
                    className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    {copiedKey === 'openapi' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'openapi' ? 'Copied' : 'Copy Schema URL'}
                  </button>
                </div>
                <code className="block bg-[#1e2226] text-emerald-300 font-mono text-xs p-2.5 rounded-lg border border-[#2c3137] break-all">
                  {window.location.origin}/api/v1/openapi.json
                </code>
              </div>

              <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-3 text-xs text-[#a1aab5]">
                <p className="text-white font-bold uppercase tracking-wider text-[11px]">3-Step Integration in OpenAI:</p>
                <ol className="list-decimal list-inside space-y-2">
                  <li>In ChatGPT, open <strong>Explore GPTs &gt; Create a GPT &gt; Configure</strong>.</li>
                  <li>Scroll to <strong>Actions</strong> and click <strong>Create new action</strong>.</li>
                  <li>Click <strong>Import from URL</strong>, paste <code className="text-emerald-300">{window.location.origin}/api/v1/openapi.json</code>, and select <strong>API Key (Bearer)</strong> with your clinic token.</li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB 3: LIVE DRAP PHARMA TESTER */}
          {activeMcpTab === 'tester' && (
            <div className="space-y-6">
              <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 text-xs text-[#a1aab5]">
                <p className="text-white font-semibold mb-1">Deterministic DRAP Pharmaceutical Matcher:</p>
                <p>
                  To eliminate LLM hallucination in emergency drug ordering, AuraMD deterministically resolves generics to registered Pakistan DRAP brands (e.g. Jardiance/Empa, Humulin R/Actrapid/Insuget, Rocephin, Tazocin, Meronem, Panadol) with salt stripping and safety flags.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <input
                  type="text"
                  value={testDrugInput}
                  onChange={(e) => setTestDrugInput(e.target.value)}
                  placeholder="e.g. Empagliflozin 10mg, Metformin 500mg, Regular Insulin"
                  className="flex-1 w-full bg-[#121417] border border-[#2c3137] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500 font-mono"
                />
                <button
                  onClick={handleTestPharmaMatch}
                  disabled={isTestingDrug || !testDrugInput.trim()}
                  className="w-full sm:w-auto px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-black font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors shrink-0"
                >
                  {isTestingDrug ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-black" />}
                  Test Matcher
                </button>
              </div>

              {testDrugResult && (
                <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#a1aab5]">
                    <span>Matcher Result (JSON Response)</span>
                    <span className="text-emerald-400 font-mono">200 OK</span>
                  </div>
                  <pre className="bg-[#1e2226] border border-[#2c3137] text-cyan-200 text-xs font-mono p-4 rounded-xl overflow-x-auto">
                    {JSON.stringify(testDrugResult, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: API TOKENS & QUOTA */}
          {activeMcpTab === 'tokens' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-2">
                  <span className="text-xs font-semibold text-[#a1aab5]">Default Provisioned Clinic Token</span>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-cyan-300 font-mono text-xs bg-[#1e2226] p-2 rounded-lg border border-[#2c3137] flex-1 break-all">
                      {defaultClinicToken}
                    </code>
                    <button
                      onClick={() => handleCopy(defaultClinicToken, 'def_tok')}
                      className="p-2 bg-[#2c3137] hover:bg-[#3a4149] text-white rounded-lg text-xs"
                      title="Copy Token"
                    >
                      {copiedKey === 'def_tok' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="bg-[#121417] border border-[#2c3137] rounded-xl p-4 space-y-2">
                  <span className="text-xs font-semibold text-[#a1aab5]">Generate New Named Token</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newTokenLabel}
                      onChange={(e) => setNewTokenLabel(e.target.value)}
                      placeholder="e.g. Claude Desktop (Home Laptop)"
                      className="flex-1 bg-[#1e2226] border border-[#2c3137] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                    />
                    <button
                      onClick={handleCreateToken}
                      disabled={isCreatingToken || !newTokenLabel.trim()}
                      className="px-3.5 py-1.5 bg-purple-500 hover:bg-purple-400 disabled:opacity-50 text-white font-bold text-xs rounded-lg transition-colors shrink-0"
                    >
                      {isCreatingToken ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Create'}
                    </button>
                  </div>
                </div>
              </div>

              {createdRawToken && (
                <div className="bg-purple-950/40 border border-purple-500/50 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-300">Newly Generated Token (Copy now - shown once):</span>
                    <button
                      onClick={() => handleCopy(createdRawToken, 'new_tok')}
                      className="text-xs text-purple-300 hover:text-white flex items-center gap-1 font-semibold"
                    >
                      {copiedKey === 'new_tok' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Token
                    </button>
                  </div>
                  <code className="block bg-[#121417] text-white font-mono text-xs p-3 rounded-lg border border-purple-500/30 break-all select-all">
                    {createdRawToken}
                  </code>
                </div>
              )}

              {/* Active Tokens Table */}
              <div className="bg-[#121417] border border-[#2c3137] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#2c3137] text-xs font-bold text-white uppercase tracking-wider">
                  Active External Connectors ({tokenList.length})
                </div>
                {tokenList.length === 0 ? (
                  <div className="p-4 text-xs text-[#a1aab5]">No custom tokens generated yet. Default clinic token is active.</div>
                ) : (
                  <div className="divide-y divide-[#2c3137]">
                    {tokenList.map((tok) => (
                      <div key={tok.id} className="p-4 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-white">{tok.label}</p>
                          <p className="text-xs text-[#a1aab5] font-mono mt-0.5">
                            {tok.tokenPreview} • Created: {new Date(tok.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <button
                          onClick={() => handleRevokeToken(tok.id)}
                          className="text-xs text-rose-400 hover:text-rose-300 px-3 py-1 bg-rose-500/10 border border-rose-500/20 rounded-lg font-medium transition-colors"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
