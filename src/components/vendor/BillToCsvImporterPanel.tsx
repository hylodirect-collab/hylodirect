'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  buildBillChatGptUrl,
  buildBillToCsvPrompt,
  parseBillCsvText,
  revalidateBillRows,
  type BillRowIssueCode,
  type CanonicalCategoryOption,
  type ExistingShelfRef,
  type MasterReconcileCandidate,
  type ParsedBillCsvRow,
} from '@/lib/inventory/billToCsvPrompt';
import type { CategoryConfig } from '@/types/admin';
import type { MasterItem } from '@/types/catalog';
import type { StoreItem } from '@/types/inventory';

interface BillToCsvImporterPanelProps {
  categories: CategoryConfig[];
  storeItems: StoreItem[];
  masterItems: MasterItem[];
  onImported: (importedCount: number, summaryErrors: string[]) => Promise<void>;
}

export function BillToCsvImporterPanel({
  categories,
  storeItems,
  masterItems,
  onImported,
}: BillToCsvImporterPanelProps) {
  const t = useTranslations('billCsvImport');

  const [rawCsv, setRawCsv] = useState('');
  const [rows, setRows] = useState<ParsedBillCsvRow[]>([]);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const categoryOptions = useMemo<CanonicalCategoryOption[]>(
    () =>
      categories.map((c) => ({
        id: c.id,
        nameEn: c.name?.en || c.id,
      })),
    [categories]
  );

  const existingShelf = useMemo<ExistingShelfRef[]>(
    () =>
      storeItems.map((s) => ({
        id: s.id,
        masterItemId: s.masterItemId,
        barcode: s.barcode,
        nameEn: s.name?.en || '',
      })),
    [storeItems]
  );

  const loadedMasters = useMemo<MasterReconcileCandidate[]>(
    () =>
      masterItems.map((m) => ({
        id: m.id,
        barcode: m.barcode,
        nameEn: m.name?.en || '',
        categoryId: m.categoryId,
        brand: m.brand,
        unit: m.unit || m.packSize,
        imageUrl: m.imageUrl,
        hasVerifiedImage: Boolean(m.imageUrl && !m.imageUrl.includes('default-product')),
      })),
    [masterItems]
  );

  const promptText = useMemo(
    () => buildBillToCsvPrompt(categoryOptions),
    [categoryOptions]
  );
  const chatGptUrl = useMemo(() => buildBillChatGptUrl(promptText), [promptText]);

  const counts = useMemo(() => {
    let ready = 0;
    let warnings = 0;
    let errors = 0;
    let duplicates = 0;
    for (const r of rows) {
      if (r.status === 'ready') ready++;
      else if (r.status === 'warning') warnings++;
      else errors++;
      if (r.isDuplicate) duplicates++;
    }
    const importable = ready + warnings;
    return { ready, warnings, errors, duplicates, importable };
  }, [rows]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2200);
    } catch {
      setStatusError(t('clipboardError'));
    }
  };

  const handleParse = () => {
    setStatusError(null);
    const parsed = parseBillCsvText(rawCsv, categoryOptions, existingShelf, loadedMasters);
    if (parsed.length === 0) {
      setRows([]);
      setStatusError(t('emptyParseError'));
      return;
    }
    setRows(parsed);
  };

  const updateRowField = (
    rowId: string,
    field: 'nameEn' | 'categoryId' | 'unit' | 'barcode' | 'mrp' | 'sellingPrice' | 'stockQty',
    value: string
  ) => {
    setRows((prev) =>
      revalidateBillRows(
        prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r)),
        categoryOptions,
        existingShelf,
        loadedMasters
      )
    );
  };

  const removeRow = (rowId: string) => {
    setRows((prev) =>
      revalidateBillRows(
        prev.filter((r) => r.rowId !== rowId),
        categoryOptions,
        existingShelf,
        loadedMasters
      )
    );
  };

  const issueLabel = (code: BillRowIssueCode) => {
    switch (code) {
      case 'missing_name':
        return t('issueMissingName');
      case 'invalid_selling_price':
        return t('issueInvalidPrice');
      case 'selling_above_mrp':
        return t('issueAboveMrp');
      case 'missing_mrp':
        return t('issueMissingMrp');
      case 'unknown_category':
        return t('issueUnknownCategory');
      case 'duplicate_in_paste':
        return t('issueDuplicatePaste');
      case 'already_on_shelf':
        return t('issueDuplicateShelf');
    }
  };

  const handleImportReady = async () => {
    const validRows = rows.filter((r) => r.status !== 'error');
    if (validRows.length === 0) return;

    setImporting(true);
    setStatusError(null);
    let totalImported = 0;
    const summaryErrors: string[] = [];

    try {
      const masterRows = validRows.filter((r) => r.masterItemId.trim().length > 0);
      const customRows = validRows.filter((r) => r.masterItemId.trim().length === 0);

      // 1. Existing bulk_import route for master-reconciled rows
      if (masterRows.length > 0) {
        const res = await apiFetch('/api/v1/vendor/inventory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'bulk_import',
            rows: masterRows.map((r) => ({
              masterItemId: r.masterItemId,
              mrp: Number(r.mrp || r.sellingPrice),
              sellingPrice: Number(r.sellingPrice),
              stockQty: Math.max(0, Math.floor(Number(r.stockQty) || 10)),
            })),
          }),
        });
        const json = (await res.json()) as {
          importedCount?: number;
          errors?: Array<{ row: number; message: string }>;
          error?: string;
        };
        if (!res.ok) {
          summaryErrors.push(json.error || t('importFailedError'));
        } else {
          totalImported += Number(json.importedCount || 0);
          for (const err of json.errors || []) {
            summaryErrors.push(`Row ${err.row}: ${err.message}`);
          }
        }
      }

      // 2. Existing custom_sku route for brand-new wholesale bill items
      for (const r of customRows) {
        const fallbackCat = r.categoryId || categoryOptions[0]?.id || 'groceries';
        const res = await apiFetch('/api/v1/vendor/inventory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'custom_sku',
            nameEn: r.nameEn.trim(),
            nameKn: r.nameEn.trim(),
            categoryId: fallbackCat,
            brand: r.brand.trim(),
            unit: r.unit.trim() || '1 pc',
            barcode: r.barcode.trim(),
            mrp: Number(r.mrp || r.sellingPrice),
            sellingPrice: Number(r.sellingPrice),
            stockQty: Math.max(0, Math.floor(Number(r.stockQty) || 10)),
            asDraft: true,
          }),
        });
        if (res.ok) {
          totalImported += 1;
        } else {
          const json = (await res.json()) as { error?: string };
          summaryErrors.push(`${r.nameEn}: ${json.error || t('importFailedError')}`);
        }
      }

      if (totalImported > 0) {
        await onImported(totalImported, summaryErrors);
        if (summaryErrors.length === 0) {
          setRows([]);
          setRawCsv('');
        }
      } else if (summaryErrors.length > 0) {
        setStatusError(summaryErrors[0]);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : t('importFailedError'));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Step 1: Prepare with Your AI App (Rs.0) */}
      <div className="space-y-2 rounded-2xl border border-accent/45 bg-accent-soft p-3">
        <p className="text-xs font-bold text-ink [&:lang(kn)]:leading-[1.4]">
          {t('step1Heading')}
        </p>
        <p className="text-[11px] text-muted [&:lang(kn)]:leading-[1.4]">
          {t('step1Hint')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface-subtle"
          >
            {copiedPrompt ? (
              <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedPrompt ? t('promptCopiedBtn') : t('copyPromptBtn')}</span>
          </button>
          <a
            href={chatGptUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover"
          >
            <ExternalLink className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>{t('openChatGptBtn')}</span>
          </a>
        </div>
      </div>

      {/* Step 2: Paste CSV Text */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-ink [&:lang(kn)]:leading-[1.4]">
          {t('step2Label')}
        </label>
        <textarea
          rows={5}
          value={rawCsv}
          onChange={(e) => setRawCsv(e.target.value)}
          placeholder={t('step2Placeholder')}
          className="w-full rounded-xl border border-line bg-surface-subtle p-3 font-mono text-xs text-ink"
        />
        <button
          type="button"
          disabled={!rawCsv.trim()}
          onClick={handleParse}
          className="min-h-[44px] w-full rounded-xl bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-hover disabled:opacity-45"
        >
          {t('parsePreviewBtn')}
        </button>
      </div>

      {statusError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {statusError}
        </div>
      )}

      {/* Step 3: Editable Preview */}
      {rows.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface-subtle p-2 text-[11px] font-semibold tabular-nums">
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              {t('summaryReady', { count: counts.ready })}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              {t('summaryWarnings', { count: counts.warnings })}
            </span>
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {t('summaryErrors', { count: counts.errors })}
            </span>
            {counts.duplicates > 0 && (
              <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-ink">
                {t('summaryDuplicates', { count: counts.duplicates })}
              </span>
            )}
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {rows.map((row) => {
              const allIssues = [...row.errors, ...row.warnings];
              return (
                <div
                  key={row.rowId}
                  className={`space-y-2 rounded-xl border p-2.5 ${
                    row.status === 'error'
                      ? 'border-rose-300 bg-rose-50/60 dark:border-rose-800/60 dark:bg-rose-950/25'
                      : row.status === 'warning'
                        ? 'border-amber-300 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/25'
                        : 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {row.status === 'error' ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-700 dark:text-rose-300" aria-hidden="true" />
                      ) : (
                        <CheckCircle2
                          className={`h-3.5 w-3.5 shrink-0 ${
                            row.status === 'warning'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate text-[11px] font-bold text-ink">
                        {row.masterItemId ? t('matchedMasterBadge') : t('newSkuBadge')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRow(row.rowId)}
                      aria-label={t('removeRowBtn')}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={row.nameEn}
                      onChange={(e) => updateRowField(row.rowId, 'nameEn', e.target.value)}
                      placeholder={t('colName')}
                      className="hd-field min-h-[44px] px-2.5 text-xs"
                    />
                    <select
                      value={row.categoryId}
                      onChange={(e) => updateRowField(row.rowId, 'categoryId', e.target.value)}
                      className="hd-field min-h-[44px] px-2 text-xs"
                    >
                      <option value="">{t('selectCategoryPlaceholder')}</option>
                      {categoryOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="number"
                      value={row.mrp}
                      onChange={(e) => updateRowField(row.rowId, 'mrp', e.target.value)}
                      placeholder={t('colMrp')}
                      className="hd-field min-h-[44px] px-2 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      value={row.sellingPrice}
                      onChange={(e) => updateRowField(row.rowId, 'sellingPrice', e.target.value)}
                      placeholder={t('colPrice')}
                      className="hd-field min-h-[44px] px-2 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      value={row.stockQty}
                      onChange={(e) => updateRowField(row.rowId, 'stockQty', e.target.value)}
                      placeholder={t('colStock')}
                      className="hd-field min-h-[44px] px-2 text-xs tabular-nums"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={row.unit}
                      onChange={(e) => updateRowField(row.rowId, 'unit', e.target.value)}
                      placeholder={t('colUnit')}
                      className="hd-field min-h-[44px] px-2.5 text-xs"
                    />
                    <input
                      type="text"
                      value={row.barcode}
                      onChange={(e) => updateRowField(row.rowId, 'barcode', e.target.value)}
                      placeholder={t('colBarcode')}
                      className="hd-field min-h-[44px] px-2.5 font-mono text-xs"
                    />
                  </div>

                  {allIssues.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {allIssues.map((code) => (
                        <span
                          key={code}
                          className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink [&:lang(kn)]:leading-[1.4]"
                        >
                          {issueLabel(code)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={importing || counts.importable === 0}
            onClick={() => void handleImportReady()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white tabular-nums transition hover:bg-brand-hover disabled:opacity-45"
          >
            {importing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>
              {importing
                ? t('importingBtn')
                : t('importReadyBtn', { count: counts.importable })}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
