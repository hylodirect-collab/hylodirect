import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  FileText,
  Info,
  Mail,
  ShieldCheck,
  Store,
  Trash2,
} from 'lucide-react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import {
  COMPANY_CONFIG,
  getLegalDocument,
  type LegalDocSlug,
} from '@/lib/legal/legal-docs';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function renderMarkdownBlocks(markdown: string): React.ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      i += 1;
      continue;
    }

    // Skip top H1 because the page header renders the canonical title card
    if (line.startsWith('# ')) {
      i += 1;
      continue;
    }

    if (line.startsWith('## ')) {
      nodes.push(
        <h2
          key={`b-${blockIdx++}`}
          className="mt-6 border-b border-slate-100 pb-1.5 text-base font-semibold text-[#1E3A8A] first:mt-0 dark:border-slate-800 dark:text-blue-300"
        >
          {renderInline(line.slice(3), `h2-${blockIdx}`)}
        </h2>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      nodes.push(
        <h3
          key={`b-${blockIdx++}`}
          className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          {renderInline(line.slice(4), `h3-${blockIdx}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      const rows = tableLines
        .map((r) =>
          r
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim())
        )
        .filter((cells) => !cells.every((c) => /^:?-+:?$/.test(c)));

      if (rows.length > 0) {
        const [header, ...bodyRows] = rows;
        const key = `t-${blockIdx++}`;
        nodes.push(
          <div key={key} className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/80">
                <tr>
                  {header.map((cell, ci) => (
                    <th
                      key={`${key}-h-${ci}`}
                      className="border-b border-slate-200 px-3 py-2 font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100"
                    >
                      {renderInline(cell, `${key}-h-${ci}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bodyRows.map((row, ri) => (
                  <tr key={`${key}-r-${ri}`}>
                    {row.map((cell, ci) => (
                      <td
                        key={`${key}-c-${ri}-${ci}`}
                        className="px-3 py-2 text-slate-700 dark:text-slate-300"
                      >
                        {renderInline(cell, `${key}-c-${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    if (line.startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('- ')) {
        items.push(lines[i].trim().slice(2));
        i += 1;
      }
      const key = `ul-${blockIdx++}`;
      nodes.push(
        <ul key={key} className="my-2.5 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`}>{renderInline(item, `${key}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      const key = `ol-${blockIdx++}`;
      nodes.push(
        <ol key={key} className="my-2.5 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`}>{renderInline(item, `${key}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Group consecutive non-empty plain lines (e.g. metadata header lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('- ') &&
      !lines[i].trim().startsWith('|') &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    const key = `p-${blockIdx++}`;
    nodes.push(
      <p key={key} className="my-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        {paraLines.map((pl, idx) => (
          <React.Fragment key={`${key}-l-${idx}`}>
            {idx > 0 && <br />}
            {renderInline(pl, `${key}-l-${idx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return nodes;
}

const LEGAL_NAV: Array<{ slug: LegalDocSlug; href: string; en: string; kn: string }> = [
  { slug: 'privacy-policy', href: '/privacy-policy', en: 'Privacy Policy', kn: 'ಗೌಪ್ಯತಾ ನೀತಿ' },
  { slug: 'terms-of-service', href: '/terms-of-service', en: 'Terms of Service', kn: 'ಸೇವಾ ನಿಯಮಗಳು' },
  { slug: 'account-deletion', href: '/delete-account', en: 'Delete Account', kn: 'ಖಾತೆ ಅಳಿಸಿ' },
  { slug: 'merchant-onboarding-terms', href: '/partner-terms', en: 'Partner Terms', kn: 'ಪಾಲುದಾರ ನಿಯಮಗಳು' },
];

export function LegalDocumentBody({
  slug,
  locale,
}: {
  slug: LegalDocSlug;
  locale: 'en' | 'kn';
}) {
  const isKn = locale === 'kn';
  const doc = getLegalDocument(slug);

  const Icon =
    slug === 'privacy-policy'
      ? ShieldCheck
      : slug === 'account-deletion'
        ? Trash2
        : slug === 'merchant-onboarding-terms'
          ? Store
          : FileText;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-[#1E3A8A]/15 bg-white p-5 shadow-2xs dark:border-blue-800/50 dark:bg-slate-900">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800/80">
          <Icon className="h-5 w-5 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isKn ? doc.titleKn : doc.titleEn}
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {COMPANY_CONFIG.companyName} · {isKn ? 'ಜಾರಿ ದಿನಾಂಕ:' : 'Effective:'}{' '}
            {doc.effectiveDate} · {isKn ? 'ನ್ಯಾಯವ್ಯಾಪ್ತಿ:' : 'Jurisdiction:'}{' '}
            {COMPANY_CONFIG.jurisdiction}
          </p>
        </div>
      </div>

      {isKn && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs leading-relaxed text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <p>
            <strong>ಕಾನೂನು ಸೂಚನೆ:</strong> ಈ ಅಧಿಕೃತ ಕಾನೂನು ದಾಖಲೆಯು ಭಾರತೀಯ ಕಾನೂನಿನ ಅಡಿಯಲ್ಲಿ
            ಇಂಗ್ಲಿಷ್ ಭಾಷೆಯಲ್ಲಿ ಮಾನ್ಯವಾಗಿದೆ. ಸಹಾಯಕ್ಕಾಗಿ{' '}
            <a
              href={`mailto:${COMPANY_CONFIG.supportEmail}`}
              className="font-semibold underline underline-offset-2"
            >
              {COMPANY_CONFIG.supportEmail}
            </a>{' '}
            ಗೆ ಸಂಪರ್ಕಿಸಿ.
          </p>
        </div>
      )}

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 sm:p-7">
        {renderMarkdownBlocks(doc.markdown)}
      </article>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href={`mailto:${COMPANY_CONFIG.supportEmail}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300 dark:hover:bg-blue-900/40"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            {COMPANY_CONFIG.supportEmail}
          </a>

          <nav
            aria-label={isKn ? 'ಕಾನೂನು ದಾಖಲೆಗಳು' : 'Legal documents'}
            className="flex flex-wrap gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            {LEGAL_NAV.map((item) => (
              <Link
                key={item.slug}
                href={`/${locale}${item.href}`}
                className={`rounded-lg px-2.5 py-1.5 transition ${
                  item.slug === slug
                    ? 'bg-[#1E3A8A]/10 font-semibold text-[#1E3A8A] dark:bg-blue-500/15 dark:text-blue-300'
                    : 'hover:bg-slate-100 hover:text-[#1E3A8A] dark:hover:bg-slate-800 dark:hover:text-blue-300'
                }`}
              >
                {isKn ? item.kn : item.en}
              </Link>
            ))}
          </nav>
        </div>
      </section>
    </div>
  );
}

export function LegalDocumentPage({
  locale,
  slug,
}: {
  locale: 'en' | 'kn';
  slug: LegalDocSlug;
}) {
  const isKn = locale === 'kn';

  return (
    <div className="min-h-screen min-h-[100svh] bg-slate-50 pb-[env(safe-area-inset-bottom)] dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4">
          <Link
            href={`/${locale}`}
            className="flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
          >
            <HyloDirectLogo className="h-9 w-9 shrink-0" />
            <span className="truncate text-base font-semibold tracking-tight text-[#1E3A8A] dark:text-blue-300">
              Hylo<span className="text-[#F59E0B]">Direct</span>
            </span>
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 pb-10">
        <Link
          href={`/${locale}`}
          className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-[#1E3A8A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] dark:text-blue-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {isKn ? 'ಶಾಪಿಂಗ್‌ಗೆ ಹಿಂತಿರುಗಿ' : 'Back to shopping'}
        </Link>

        <LegalDocumentBody slug={slug} locale={locale} />

        <div className="mt-8">
          <HyloTrustFooter locale={locale} />
        </div>
      </main>
    </div>
  );
}
