'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useTranslations } from 'next-intl';
import {
  Braces,
  Check,
  Download,
  History,
  RotateCcw,
  Save,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { broadcastPublicConfigChange } from '@/components/common/PublicConfigProvider';
import {
  CANONICAL_PLAN_KEYS,
  diffGlobalConfig,
  GLOBAL_CONFIG_DEFAULTS,
  GLOBAL_FEATURE_KEYS,
  globalConfigSchema,
  STAMP_CARD_MODES,
  type CanonicalConfigPlanKey,
  type GlobalConfig,
  type GlobalConfigSnapshot,
  type GlobalFeatureKey,
  type StampCardMode,
} from '@/lib/config/globalConfigSchema';

interface FieldIssue {
  path: string;
  message: string;
}

interface Props {
  onSaved?: () => void;
}

function formatVal(val: unknown): string {
  if (val === null) return 'null';
  if (typeof val === 'string') return val === '' ? '""' : val;
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function formatTs(iso: string): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '—';
  return new Date(parsed).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function GlobalConfigManager({ onSaved }: Props) {
  const t = useTranslations('globalConfig');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<'visual' | 'json'>('visual');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [serverConfig, setServerConfig] = useState<GlobalConfig>(GLOBAL_CONFIG_DEFAULTS);
  const [draftConfig, setDraftConfig] = useState<GlobalConfig>(GLOBAL_CONFIG_DEFAULTS);
  const [jsonText, setJsonText] = useState<string>(() =>
    JSON.stringify(GLOBAL_CONFIG_DEFAULTS, null, 2)
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldIssue[]>([]);

  const [version, setVersion] = useState(1);
  const [updatedAt, setUpdatedAt] = useState('');
  const [updatedBy, setUpdatedBy] = useState('');
  const [snapshots, setSnapshots] = useState<GlobalConfigSnapshot[]>([]);
  const [selectedSnapshot, setSelectedSnapshot] = useState<number>(0);

  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [saveNote, setSaveNote] = useState('');
  const [rollbackOpen, setRollbackOpen] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/global-config', { cache: 'no-store' });
      const data = (await res.json()) as {
        config?: GlobalConfig;
        version?: number;
        updatedAt?: string;
        updatedBy?: string;
        snapshots?: GlobalConfigSnapshot[];
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error || t('loadError'));
      }
      setServerConfig(data.config);
      setDraftConfig(data.config);
      setJsonText(JSON.stringify(data.config, null, 2));
      setJsonError(null);
      setFieldErrors([]);
      setVersion(data.version ?? 1);
      setUpdatedAt(data.updatedAt ?? '');
      setUpdatedBy(data.updatedBy ?? '');
      const snaps = Array.isArray(data.snapshots) ? data.snapshots : [];
      setSnapshots(snaps);
      setSelectedSnapshot(snaps[0]?.version ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      await loadConfig();
    });
    return () => {
      active = false;
    };
  }, [loadConfig]);

  const applyDraft = useCallback((next: GlobalConfig) => {
    setDraftConfig(next);
    setJsonText(JSON.stringify(next, null, 2));
    setJsonError(null);
    const parsed = globalConfigSchema.safeParse(next);
    if (parsed.success) {
      setFieldErrors([]);
    } else {
      setFieldErrors(
        parsed.error.issues.slice(0, 12).map((issue) => ({
          path: issue.path.map((p) => String(p)).join('.') || 'root',
          message: issue.message,
        }))
      );
    }
  }, []);

  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      const raw = JSON.parse(text) as unknown;
      setJsonError(null);
      const parsed = globalConfigSchema.safeParse(raw);
      if (parsed.success) {
        setDraftConfig(parsed.data);
        setFieldErrors([]);
      } else {
        setFieldErrors(
          parsed.error.issues.slice(0, 12).map((issue) => ({
            path: issue.path.map((p) => String(p)).join('.') || 'root',
            message: issue.message,
          }))
        );
      }
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : t('invalidJson'));
      setFieldErrors([]);
    }
  };

  const handleSwitchTab = (nextTab: 'visual' | 'json') => {
    if (nextTab === 'json') {
      setJsonText(JSON.stringify(draftConfig, null, 2));
      setJsonError(null);
    }
    setTab(nextTab);
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(jsonText) as unknown;
      setJsonText(JSON.stringify(parsed, null, 2));
      setJsonError(null);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : t('invalidJson'));
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(draftConfig, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hylodirect-global-config-v${version}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setTab('json');
      handleJsonChange(text);
    } catch {
      setJsonError(t('invalidJson'));
    }
  };

  const diffs = useMemo(
    () => diffGlobalConfig(serverConfig, draftConfig),
    [serverConfig, draftConfig]
  );

  const lineCount = useMemo(() => jsonText.split('\n').length, [jsonText]);
  const hasValidationError = Boolean(jsonError) || fieldErrors.length > 0;

  const syncFromResponse = (data: {
    config: GlobalConfig;
    version: number;
    updatedAt: string;
    updatedBy: string;
    snapshots: GlobalConfigSnapshot[];
  }) => {
    setServerConfig(data.config);
    setDraftConfig(data.config);
    setJsonText(JSON.stringify(data.config, null, 2));
    setJsonError(null);
    setFieldErrors([]);
    setVersion(data.version);
    setUpdatedAt(data.updatedAt);
    setUpdatedBy(data.updatedBy);
    setSnapshots(data.snapshots);
    setSelectedSnapshot(data.snapshots[0]?.version ?? 0);
    broadcastPublicConfigChange('global_config_update');
    onSaved?.();
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/global-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: draftConfig, note: saveNote.trim() }),
      });
      const data = (await res.json()) as {
        config?: GlobalConfig;
        version?: number;
        updatedAt?: string;
        updatedBy?: string;
        snapshots?: GlobalConfigSnapshot[];
        error?: string;
        fieldErrors?: FieldIssue[];
      };
      if (!res.ok || !data.config) {
        if (Array.isArray(data.fieldErrors)) setFieldErrors(data.fieldErrors);
        throw new Error(data.error || t('saveError'));
      }
      syncFromResponse({
        config: data.config,
        version: data.version ?? version + 1,
        updatedAt: data.updatedAt ?? new Date().toISOString(),
        updatedBy: data.updatedBy ?? '',
        snapshots: Array.isArray(data.snapshots) ? data.snapshots : snapshots,
      });
      setDiffModalOpen(false);
      setSaveNote('');
      setBanner(t('saved', { version: data.version ?? version + 1 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleAction = async (action: 'rollback' | 'reset_defaults', targetVersion?: number) => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/global-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          ...(action === 'rollback' ? { targetVersion } : {}),
        }),
      });
      const data = (await res.json()) as {
        config?: GlobalConfig;
        version?: number;
        updatedAt?: string;
        updatedBy?: string;
        snapshots?: GlobalConfigSnapshot[];
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error || t('saveError'));
      }
      syncFromResponse({
        config: data.config,
        version: data.version ?? version + 1,
        updatedAt: data.updatedAt ?? new Date().toISOString(),
        updatedBy: data.updatedBy ?? '',
        snapshots: Array.isArray(data.snapshots) ? data.snapshots : snapshots,
      });
      setRollbackOpen(false);
      setBanner(
        action === 'reset_defaults'
          ? t('resetDone', { version: data.version ?? version + 1 })
          : t('rollbackDone', { target: targetVersion ?? 0, version: data.version ?? version + 1 })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  };

  const updatePlanField = <K extends keyof GlobalConfig['plans'][CanonicalConfigPlanKey]>(
    planKey: CanonicalConfigPlanKey,
    field: K,
    value: GlobalConfig['plans'][CanonicalConfigPlanKey][K]
  ) => {
    applyDraft({
      ...draftConfig,
      plans: {
        ...draftConfig.plans,
        [planKey]: {
          ...draftConfig.plans[planKey],
          [field]: value,
        },
      },
    });
  };

  const togglePilotFeature = (featureKey: GlobalFeatureKey) => {
    const exists = draftConfig.launch.pilotFreeFeatures.includes(featureKey);
    const nextList = exists
      ? draftConfig.launch.pilotFreeFeatures.filter((k) => k !== featureKey)
      : [...draftConfig.launch.pilotFreeFeatures, featureKey];
    applyDraft({
      ...draftConfig,
      launch: { ...draftConfig.launch, pilotFreeFeatures: nextList },
    });
  };

  const planLabel = (key: CanonicalConfigPlanKey): string => {
    if (key === 'starter') return t('planStarter');
    if (key === 'growth') return t('planGrowth');
    return t('planPower');
  };

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-2xl border border-line bg-surface-subtle motion-reduce:animate-none" />
        <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface-subtle motion-reduce:animate-none" />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      {/* Header Card */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-extrabold leading-[1.4] text-brand dark:text-info">
              <Braces className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
              <span>{t('title')}</span>
            </h2>
            <p className="mt-0.5 text-xs font-medium leading-[1.4] text-muted">
              {t('subtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-info-surface px-2.5 py-1 text-xs font-extrabold tabular-nums text-brand dark:text-info">
              v{version}
            </span>
            <span className="rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-xs font-bold tabular-nums text-muted">
              {t('updatedMeta', { time: formatTs(updatedAt) })}
            </span>
          </div>
        </div>

        {updatedBy && (
          <p className="mt-1.5 text-xs font-medium text-muted">
            {t('updatedBy', { author: updatedBy })}
          </p>
        )}

        {banner && (
          <div
            role="status"
            className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-success/25 bg-success-surface px-3 py-2 text-xs font-bold leading-[1.4] text-success"
          >
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label={t('dismiss')}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg hover:bg-surface/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/25 bg-danger-surface px-3 py-2 text-xs font-bold leading-[1.4] text-danger"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadConfig()}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-danger/30 bg-surface px-3 text-xs font-extrabold text-danger"
            >
              {t('retry')}
            </button>
          </div>
        )}

        {/* Two Synchronized Tabs */}
        <div className="mt-3 flex gap-2 rounded-xl border border-line bg-surface-subtle p-1">
          <button
            type="button"
            onClick={() => handleSwitchTab('visual')}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-extrabold leading-[1.4] ${
              tab === 'visual' ? 'bg-brand text-white' : 'text-ink-secondary hover:bg-surface'
            }`}
          >
            <Sliders className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('tabVisual')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchTab('json')}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-extrabold leading-[1.4] ${
              tab === 'json' ? 'bg-brand text-white' : 'text-ink-secondary hover:bg-surface'
            }`}
          >
            <Braces className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('tabJson')}</span>
          </button>
        </div>

        {/* Validation Errors Summary */}
        {(jsonError || fieldErrors.length > 0) && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-danger/25 bg-danger-surface p-3 text-xs leading-[1.4] text-danger"
          >
            <p className="font-extrabold">{t('validationErrorHeading')}</p>
            {jsonError && <p className="mt-1 font-mono">{jsonError}</p>}
            {fieldErrors.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4 font-semibold">
                {fieldErrors.map((issue, idx) => (
                  <li key={`${issue.path}-${idx}`} className="break-words">
                    <span className="font-mono">{issue.path}</span>: {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* VISUAL FORM TAB */}
      {tab === 'visual' && (
        <div className="space-y-4">
          {/* Features Matrix */}
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="text-sm font-extrabold leading-[1.4] text-ink">
              {t('secFeatures')}
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {GLOBAL_FEATURE_KEYS.map((key) => {
                const enabled = draftConfig.features[key];
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle px-3 py-2"
                  >
                    <span className="truncate font-mono text-xs font-bold text-ink">{key}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={key}
                      onClick={() =>
                        applyDraft({
                          ...draftConfig,
                          features: { ...draftConfig.features, [key]: !enabled },
                        })
                      }
                      className={`inline-flex min-h-[44px] min-w-[64px] shrink-0 items-center justify-center rounded-xl border px-3 text-xs font-extrabold ${
                        enabled
                          ? 'border-success bg-success-surface text-success'
                          : 'border-line-strong bg-surface text-muted'
                      }`}
                    >
                      {enabled ? t('stateOn') : t('stateOff')}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Plans Controls (starter / growth / power) */}
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="text-sm font-extrabold leading-[1.4] text-ink">
              {t('secPlans')}
            </h3>
            <div className="mt-3 grid gap-3 lg:grid-cols-3">
              {CANONICAL_PLAN_KEYS.map((planKey) => {
                const p = draftConfig.plans[planKey];
                return (
                  <div
                    key={planKey}
                    className="space-y-2.5 rounded-xl border border-line bg-surface-subtle p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-extrabold leading-[1.4] text-brand dark:text-info">
                        {planLabel(planKey)}
                      </p>
                      <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-xs font-bold text-muted">
                        {planKey}
                      </span>
                    </div>

                    {(['visible', 'purchasable', 'isPopular', 'freeOnLaunch', 'voiceMutationsAllowed'] as const).map(
                      (boolKey) => (
                        <div key={boolKey} className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink-secondary">{boolKey}</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={p[boolKey]}
                            aria-label={`${planKey} ${boolKey}`}
                            onClick={() => updatePlanField(planKey, boolKey, !p[boolKey])}
                            className={`inline-flex min-h-[44px] min-w-[60px] items-center justify-center rounded-lg border px-2.5 text-xs font-extrabold ${
                              p[boolKey]
                                ? 'border-success bg-success-surface text-success'
                                : 'border-line-strong bg-surface text-muted'
                            }`}
                          >
                            {p[boolKey] ? t('stateOn') : t('stateOff')}
                          </button>
                        </div>
                      )
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {(
                        [
                          ['priceInr', 'INR'],
                          ['durationDays', 'Days'],
                          ['launchFreeDays', 'Free d'],
                          ['maxItems', 'SKUs'],
                          ['monthlyAiPhotoPolish', 'AI Pic'],
                          ['monthlyAiTitleCleanup', 'AI Title'],
                          ['monthlyParchiScans', 'Parchi'],
                        ] as const
                      ).map(([field, label]) => (
                        <label key={field} className="block text-xs font-semibold text-ink-secondary">
                          <span>{label}</span>
                          <input
                            type="number"
                            min={0}
                            value={p[field]}
                            onChange={(e) =>
                              updatePlanField(planKey, field, Number(e.target.value))
                            }
                            className="mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-2.5 text-sm font-bold tabular-nums text-ink focus:border-brand focus:outline-none"
                          />
                        </label>
                      ))}
                      <label className="block text-xs font-semibold text-ink-secondary">
                        <span>Stamp</span>
                        <select
                          value={p.stampCardMode}
                          onChange={(e) =>
                            updatePlanField(planKey, 'stampCardMode', e.target.value as StampCardMode)
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-2 text-xs font-bold text-ink focus:border-brand focus:outline-none"
                        >
                          {STAMP_CARD_MODES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Launch & Business Rules */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
              <h3 className="text-sm font-extrabold leading-[1.4] text-ink">
                {t('secLaunch')}
              </h3>
              <label className="block text-xs font-bold text-ink-secondary">
                <span>{t('defaultSignupPlan')}</span>
                <select
                  value={draftConfig.launch.defaultSignupPlan}
                  onChange={(e) =>
                    applyDraft({
                      ...draftConfig,
                      launch: {
                        ...draftConfig.launch,
                        defaultSignupPlan: e.target.value as CanonicalConfigPlanKey,
                      },
                    })
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm font-bold text-ink focus:border-brand focus:outline-none"
                >
                  {CANONICAL_PLAN_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {planLabel(k)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-bold text-ink-secondary">
                <span>{t('promoEndsAt')}</span>
                <input
                  type="text"
                  value={draftConfig.launch.promoEndsAt ?? ''}
                  placeholder="2027-03-31T23:59:59.000Z"
                  onChange={(e) =>
                    applyDraft({
                      ...draftConfig,
                      launch: {
                        ...draftConfig.launch,
                        promoEndsAt: e.target.value.trim() ? e.target.value.trim() : null,
                      },
                    })
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 font-mono text-xs font-semibold text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                />
              </label>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-secondary">{t('showPilotBadge')}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draftConfig.launch.showPilotBadge}
                  onClick={() =>
                    applyDraft({
                      ...draftConfig,
                      launch: {
                        ...draftConfig.launch,
                        showPilotBadge: !draftConfig.launch.showPilotBadge,
                      },
                    })
                  }
                  className={`inline-flex min-h-[44px] min-w-[68px] items-center justify-center rounded-xl border px-3 text-xs font-extrabold ${
                    draftConfig.launch.showPilotBadge
                      ? 'border-success bg-success-surface text-success'
                      : 'border-line-strong bg-surface text-muted'
                  }`}
                >
                  {draftConfig.launch.showPilotBadge ? t('stateOn') : t('stateOff')}
                </button>
              </div>

              <div>
                <p className="text-xs font-bold text-ink-secondary">{t('pilotFreeFeatures')}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {GLOBAL_FEATURE_KEYS.map((key) => {
                    const active = draftConfig.launch.pilotFreeFeatures.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => togglePilotFeature(key)}
                        className={`min-h-[44px] rounded-full border px-3 font-mono text-xs font-bold ${
                          active
                            ? 'border-brand bg-brand text-white'
                            : 'border-line bg-surface-subtle text-ink-secondary'
                        }`}
                      >
                        {key}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
              <h3 className="text-sm font-extrabold leading-[1.4] text-ink">
                {t('secBusinessRules')}
              </h3>
              <label className="block text-xs font-bold text-ink-secondary">
                <span>{t('commissionRateLabel')}</span>
                <input
                  type="number"
                  step="0.005"
                  min={0}
                  max={0.2}
                  value={draftConfig.businessRules.commissionRate}
                  onChange={(e) =>
                    applyDraft({
                      ...draftConfig,
                      businessRules: {
                        ...draftConfig.businessRules,
                        commissionRate: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm font-bold tabular-nums text-ink focus:border-brand focus:outline-none"
                />
              </label>

              <label className="block text-xs font-bold text-ink-secondary">
                <span>{t('gracePeriodDaysLabel')}</span>
                <input
                  type="number"
                  step="1"
                  min={1}
                  max={30}
                  value={draftConfig.businessRules.gracePeriodDays}
                  onChange={(e) =>
                    applyDraft({
                      ...draftConfig,
                      businessRules: {
                        ...draftConfig.businessRules,
                        gracePeriodDays: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm font-bold tabular-nums text-ink focus:border-brand focus:outline-none"
                />
              </label>

              <label className="block text-xs font-bold text-ink-secondary">
                <span>{t('marketplacesLabel')}</span>
                <input
                  type="text"
                  value={draftConfig.businessRules.priceCompareMarketplaces.join(', ')}
                  onChange={(e) =>
                    applyDraft({
                      ...draftConfig,
                      businessRules: {
                        ...draftConfig.businessRules,
                        priceCompareMarketplaces: e.target.value
                          .split(',')
                          .map((s) => s.trim().toLowerCase())
                          .filter(Boolean),
                      },
                    })
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 font-mono text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                />
              </label>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-secondary">
                  {t('paidPlanBoostEnabled')}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draftConfig.businessRules.paidPlanBoostEnabled}
                  onClick={() =>
                    applyDraft({
                      ...draftConfig,
                      businessRules: {
                        ...draftConfig.businessRules,
                        paidPlanBoostEnabled: !draftConfig.businessRules.paidPlanBoostEnabled,
                      },
                    })
                  }
                  className={`inline-flex min-h-[44px] min-w-[68px] items-center justify-center rounded-xl border px-3 text-xs font-extrabold ${
                    draftConfig.businessRules.paidPlanBoostEnabled
                      ? 'border-success bg-success-surface text-success'
                      : 'border-line-strong bg-surface text-muted'
                  }`}
                >
                  {draftConfig.businessRules.paidPlanBoostEnabled ? t('stateOn') : t('stateOff')}
                </button>
              </div>

              <div className="border-t border-line pt-3">
                <h4 className="text-xs font-extrabold text-ink">{t('secPortalUi')}</h4>
                <div className="mt-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink-secondary">
                      {t('maintenanceBannerEnabled')}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftConfig.portalUi.maintenanceBannerEnabled}
                      onClick={() =>
                        applyDraft({
                          ...draftConfig,
                          portalUi: {
                            ...draftConfig.portalUi,
                            maintenanceBannerEnabled: !draftConfig.portalUi.maintenanceBannerEnabled,
                          },
                        })
                      }
                      className={`inline-flex min-h-[44px] min-w-[68px] items-center justify-center rounded-xl border px-3 text-xs font-extrabold ${
                        draftConfig.portalUi.maintenanceBannerEnabled
                          ? 'border-accent bg-accent-surface text-accent-ink'
                          : 'border-line-strong bg-surface text-muted'
                      }`}
                    >
                      {draftConfig.portalUi.maintenanceBannerEnabled ? t('stateOn') : t('stateOff')}
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={240}
                    placeholder={t('maintenanceBannerEn')}
                    value={draftConfig.portalUi.maintenanceBannerEn}
                    onChange={(e) =>
                      applyDraft({
                        ...draftConfig,
                        portalUi: { ...draftConfig.portalUi, maintenanceBannerEn: e.target.value },
                      })
                    }
                    className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-xs font-medium text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={240}
                    placeholder={t('maintenanceBannerKn')}
                    value={draftConfig.portalUi.maintenanceBannerKn}
                    onChange={(e) =>
                      applyDraft({
                        ...draftConfig,
                        portalUi: { ...draftConfig.portalUi, maintenanceBannerKn: e.target.value },
                      })
                    }
                    className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-xs font-medium leading-[1.4] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* JSON EDITOR TAB */}
      {tab === 'json' && (
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold tabular-nums text-muted">
              {t('jsonMeta', { lines: lineCount, version })}
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={handleFormatJson}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-extrabold text-ink hover:bg-line"
              >
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('btnFormat')}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-extrabold text-ink hover:bg-line"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('btnDownload')}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-extrabold text-ink hover:bg-line"
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('btnUpload')}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleUploadFile(e)}
                className="sr-only"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAction('reset_defaults')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-surface px-3 text-xs font-extrabold text-accent-ink disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('btnReset')}</span>
              </button>
              <button
                type="button"
                disabled={snapshots.length === 0}
                onClick={() => setRollbackOpen((v) => !v)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-extrabold text-ink disabled:opacity-50"
              >
                <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('btnRollback')}</span>
              </button>
            </div>
          </div>

          {rollbackOpen && snapshots.length > 0 && (
            <div className="rounded-xl border border-line bg-surface-subtle p-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={t('btnRollback')}
                  value={selectedSnapshot}
                  onChange={(e) => setSelectedSnapshot(Number(e.target.value))}
                  className="min-h-[44px] flex-1 rounded-xl border border-line bg-surface px-3 text-xs font-bold tabular-nums text-ink"
                >
                  {snapshots.map((snap) => (
                    <option key={snap.version} value={snap.version}>
                      v{snap.version} — {formatTs(snap.savedAt)} ({snap.savedByEmail || 'admin'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={saving || !selectedSnapshot}
                  onClick={() => void handleAction('rollback', selectedSnapshot)}
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {t('confirmRollback')}
                </button>
              </div>
            </div>
          )}

          <textarea
            value={jsonText}
            onChange={(e) => handleJsonChange(e.target.value)}
            spellCheck={false}
            rows={22}
            aria-label={t('tabJson')}
            className="w-full rounded-xl border border-line bg-surface-subtle p-3 font-mono text-xs leading-relaxed text-ink focus:border-brand focus:outline-none"
          />
        </section>
      )}

      {/* Save Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3.5">
        <span className="text-xs font-bold tabular-nums text-muted">
          {t('pendingChanges', { count: diffs.length })}
        </span>
        <button
          type="button"
          disabled={saving || hasValidationError || diffs.length === 0}
          onClick={() => setDiffModalOpen(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-extrabold leading-[1.4] text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('saveBtn')}</span>
        </button>
      </div>

      {/* Diff Preview Modal before Save */}
      {diffModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={() => !saving && setDiffModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="global-config-diff-title"
            className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-line bg-surface sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h3 id="global-config-diff-title" className="text-sm font-extrabold text-ink">
                {t('diffModalTitle')}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setDiffModalOpen(false)}
                aria-label={t('close')}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-subtle text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              <ul className="space-y-1.5 text-xs">
                {diffs.slice(0, 40).map((d) => (
                  <li
                    key={d.path}
                    className="rounded-lg border border-line bg-surface-subtle px-3 py-2 font-mono"
                  >
                    <p className="font-bold text-ink">{d.path}</p>
                    <p className="mt-0.5 break-all text-muted">
                      {formatVal(d.before)} → <span className="font-bold text-brand dark:text-info">{formatVal(d.after)}</span>
                    </p>
                  </li>
                ))}
              </ul>
              <input
                type="text"
                maxLength={160}
                value={saveNote}
                onChange={(e) => setSaveNote(e.target.value)}
                placeholder={t('saveNotePlaceholder')}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-xs font-medium text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-subtle px-4 py-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDiffModalOpen(false)}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong bg-surface px-4 text-xs font-extrabold text-ink"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmSave()}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 text-xs font-extrabold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {saving ? t('saving') : t('confirmSave')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
