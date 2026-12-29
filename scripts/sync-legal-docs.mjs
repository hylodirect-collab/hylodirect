#!/usr/bin/env node
/**
 * HyloDirect Legal Docs Sync & Production Readiness Validator
 *
 * Reads:
 *   - config/company.config.json
 *   - docs/legal/*.md
 *
 * Writes:
 *   - src/lib/legal/generated-legal.json   (TRACKED build-time bundle for Next.js 16 / Turbopack / Vercel)
 *   - docs/launch-plan/generated/*.html    (GITIGNORED print-ready HTML previews)
 *   - docs/launch-plan/generated/*.pdf     (ONLY if a local CLI PDF renderer is installed or --pdf is passed with Chromium)
 *
 * Validation:
 *   - If config.isProductionReady === true, exits non-zero whenever ANY unresolved
 *     placeholder matches /(\{\{|\}\}|TODO|TBD|XXXXX|\[INSERT|\[DOOR|PLACEHOLDER)/i.
 *
 * Usage:
 *   npm run docs:sync
 *   node scripts/sync-legal-docs.mjs --pdf
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const CONFIG_PATH = path.join(ROOT, 'config', 'company.config.json');
const LEGAL_DIR = path.join(ROOT, 'docs', 'legal');
const TRACKED_BUNDLE_PATH = path.join(ROOT, 'src', 'lib', 'legal', 'generated-legal.json');
const GENERATED_HTML_DIR = path.join(ROOT, 'docs', 'launch-plan', 'generated');

const PLACEHOLDER_REGEX = /(\{\{|\}\}|TODO|TBD|XXXXX|\[INSERT|\[DOOR|PLACEHOLDER)/i;

const DOC_META = [
  {
    slug: 'privacy-policy',
    filename: 'privacy-policy.md',
    route: '/privacy-policy',
    titleEn: 'Privacy Policy',
    titleKn: 'ಗೌಪ್ಯತಾ ನೀತಿ',
  },
  {
    slug: 'terms-of-service',
    filename: 'terms-of-service.md',
    route: '/terms-of-service',
    titleEn: 'Terms of Service',
    titleKn: 'ಸೇವಾ ನಿಯಮಗಳು',
  },
  {
    slug: 'account-deletion',
    filename: 'account-deletion.md',
    route: '/delete-account',
    titleEn: 'Account Deletion & Data Erasure',
    titleKn: 'ಖಾತೆ ಅಳಿಸುವಿಕೆ ಮತ್ತು ಡೇಟಾ ತೆಗೆದುಹಾಕುವಿಕೆ',
  },
  {
    slug: 'merchant-onboarding-terms',
    filename: 'merchant-onboarding-terms.md',
    route: '/partner-terms',
    titleEn: 'Partner Store Program & Merchant Terms',
    titleKn: 'ಪಾಲುದಾರ ಅಂಗಡಿ ಕಾರ್ಯಕ್ರಮ ಮತ್ತು ವ್ಯಾಪಾರಿ ನಿಯಮಗಳು',
  },
];

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineMarkdown(text) {
  let out = escapeHtml(text);
  // Bold + italic
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Inline code
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  return out;
}

function markdownToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let inUl = false;
  let inOl = false;
  let inTable = false;
  let tableHeaderDone = false;

  const closeLists = () => {
    if (inUl) {
      html.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      html.push('</ol>');
      inOl = false;
    }
  };
  const closeTable = () => {
    if (inTable) {
      html.push('</tbody></table>');
      inTable = false;
      tableHeaderDone = false;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      closeLists();
      closeTable();
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      closeLists();
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) {
        continue;
      }
      if (!inTable) {
        html.push('<table><thead><tr>');
        for (const c of cells) html.push(`<th>${renderInlineMarkdown(c)}</th>`);
        html.push('</tr></thead><tbody>');
        inTable = true;
        tableHeaderDone = true;
      } else if (tableHeaderDone) {
        html.push('<tr>');
        for (const c of cells) html.push(`<td>${renderInlineMarkdown(c)}</td>`);
        html.push('</tr>');
      }
      continue;
    }

    closeTable();

    if (line.startsWith('### ')) {
      closeLists();
      html.push(`<h3>${renderInlineMarkdown(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      closeLists();
      html.push(`<h2>${renderInlineMarkdown(line.slice(3))}</h2>`);
    } else if (line.startsWith('# ')) {
      closeLists();
      html.push(`<h1>${renderInlineMarkdown(line.slice(2))}</h1>`);
    } else if (line.startsWith('- ')) {
      if (inOl) {
        html.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        html.push('<ul>');
        inUl = true;
      }
      html.push(`<li>${renderInlineMarkdown(line.slice(2))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        html.push('<ol>');
        inOl = true;
      }
      html.push(`<li>${renderInlineMarkdown(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      closeLists();
      html.push(`<p>${renderInlineMarkdown(line)}</p>`);
    }
  }

  closeLists();
  closeTable();
  return html.join('\n');
}

function buildPrintHtml(title, bodyHtml, company) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — ${escapeHtml(company.productName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; line-height: 1.6; max-width: 820px; margin: 0 auto; padding: 36px 28px; }
    h1 { color: #1e3a8a; border-bottom: 3px solid #f59e0b; padding-bottom: 10px; font-size: 26px; }
    h2 { color: #1e3a8a; margin-top: 26px; font-size: 17px; }
    h3 { color: #0f172a; margin-top: 18px; font-size: 15px; }
    p, li { font-size: 14px; color: #334155; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; color: #0f172a; }
    code { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-size: 12.5px; }
    footer { margin-top: 40px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; }
    @media print { body { padding: 12mm; } }
  </style>
</head>
<body>
${bodyHtml}
<footer>${escapeHtml(company.companyName)} · ${escapeHtml(company.productName)} · Effective ${escapeHtml(company.policyEffectiveDate)} · Jurisdiction: ${escapeHtml(company.jurisdiction)}</footer>
</body>
</html>
`;
}

function findPlaceholderMatches(text, sourceLabel) {
  const findings = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  lines.forEach((line, idx) => {
    const match = line.match(PLACEHOLDER_REGEX);
    if (match) {
      findings.push(`${sourceLabel}:${idx + 1} -> matched "${match[0]}"`);
    }
  });
  return findings;
}

function detectPdfCli() {
  const candidates = ['wkhtmltopdf', 'weasyprint', 'prince'];
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['--version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // not installed
    }
  }
  return null;
}

function main() {
  const generatePdfFlag = process.argv.includes('--pdf');

  if (!fs.existsSync(CONFIG_PATH)) {
    console.error(`[docs:sync] Missing config file: ${CONFIG_PATH}`);
    process.exit(1);
  }

  const company = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const websiteHost = String(company.websiteUrl || 'https://hylodirect.in').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const plans = Array.isArray(company.pricing?.plans) ? company.pricing.plans : [];
  const plansSummary = plans.map((p) => `${p.name} ${p.price}`).join(' / ');

  const tokens = {
    companyName: String(company.companyName || ''),
    productName: String(company.productName || ''),
    websiteUrl: String(company.websiteUrl || ''),
    websiteHost,
    directorAndGrievanceOfficer: String(company.directorAndGrievanceOfficer || ''),
    grievanceDesignation: String(company.grievanceDesignation || 'Director & Grievance Officer'),
    registeredAddress: String(company.registeredAddress || ''),
    supportEmail: String(company.supportEmail || ''),
    grievancePhone: String(company.grievancePhone || ''),
    grievanceResponseTime: String(company.grievanceResponseTime || 'Within 48 hours'),
    accountDeletionSla: String(company.accountDeletionSla || '15 working days'),
    jurisdiction: String(company.jurisdiction || ''),
    governingLaw: String(company.governingLaw || 'Laws of India'),
    policyEffectiveDate: String(company.policyEffectiveDate || ''),
    commissionLabel: String(company.pricing?.commissionLabel || '0% Commission'),
    launchOffer: String(company.pricing?.launchOffer || '3 Months Growth FREE (open to all sellers)'),
    plansSummary,
  };

  fs.mkdirSync(path.dirname(TRACKED_BUNDLE_PATH), { recursive: true });
  fs.mkdirSync(GENERATED_HTML_DIR, { recursive: true });

  const unresolvedPlaceholders = [];
  unresolvedPlaceholders.push(...findPlaceholderMatches(JSON.stringify(company, null, 2), 'config/company.config.json'));

  const documents = {};
  const generatedHtmlFiles = [];

  for (const meta of DOC_META) {
    const srcPath = path.join(LEGAL_DIR, meta.filename);
    if (!fs.existsSync(srcPath)) {
      console.error(`[docs:sync] Missing legal Markdown file: ${srcPath}`);
      process.exit(1);
    }

    const rawMd = fs.readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n');
    const interpolatedMd = rawMd.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (full, key) => {
      if (Object.prototype.hasOwnProperty.call(tokens, key)) {
        return tokens[key];
      }
      return full;
    });

    unresolvedPlaceholders.push(...findPlaceholderMatches(interpolatedMd, `docs/legal/${meta.filename}`));

    const htmlBody = markdownToHtml(interpolatedMd);
    const fullHtml = buildPrintHtml(meta.titleEn, htmlBody, company);
    const htmlOutPath = path.join(GENERATED_HTML_DIR, `${meta.slug}.html`);
    fs.writeFileSync(htmlOutPath, fullHtml, 'utf8');
    generatedHtmlFiles.push(htmlOutPath);

    documents[meta.slug] = {
      slug: meta.slug,
      route: meta.route,
      titleEn: meta.titleEn,
      titleKn: meta.titleKn,
      effectiveDate: tokens.policyEffectiveDate,
      markdown: interpolatedMd,
    };
  }

  const bundle = {
    isProductionReady: Boolean(company.isProductionReady),
    unresolvedPlaceholders: Array.from(new Set(unresolvedPlaceholders)),
    company: {
      companyName: tokens.companyName,
      productName: tokens.productName,
      websiteUrl: tokens.websiteUrl,
      websiteHost: tokens.websiteHost,
      directorAndGrievanceOfficer: tokens.directorAndGrievanceOfficer,
      grievanceDesignation: tokens.grievanceDesignation,
      registeredAddress: tokens.registeredAddress,
      supportEmail: tokens.supportEmail,
      grievancePhone: tokens.grievancePhone,
      grievanceResponseTime: tokens.grievanceResponseTime,
      accountDeletionSla: tokens.accountDeletionSla,
      jurisdiction: tokens.jurisdiction,
      governingLaw: tokens.governingLaw,
      policyEffectiveDate: tokens.policyEffectiveDate,
      commissionLabel: tokens.commissionLabel,
      launchOffer: tokens.launchOffer,
      plansSummary: tokens.plansSummary,
      plans,
    },
    documents,
  };

  fs.writeFileSync(TRACKED_BUNDLE_PATH, `${JSON.stringify(bundle, null, 2)}\n`, 'utf8');

  // Optional PDF export if a local CLI renderer is installed
  const pdfCli = detectPdfCli();
  if (pdfCli) {
    for (const htmlFile of generatedHtmlFiles) {
      const pdfFile = htmlFile.replace(/\.html$/i, '.pdf');
      try {
        if (pdfCli === 'wkhtmltopdf') {
          execFileSync('wkhtmltopdf', ['--quiet', htmlFile, pdfFile], { stdio: 'inherit' });
        } else if (pdfCli === 'weasyprint') {
          execFileSync('weasyprint', [htmlFile, pdfFile], { stdio: 'inherit' });
        } else if (pdfCli === 'prince') {
          execFileSync('prince', [htmlFile, '-o', pdfFile], { stdio: 'inherit' });
        }
      } catch (err) {
        console.warn(`[docs:sync] PDF generation failed via ${pdfCli} for ${path.basename(htmlFile)}: ${err.message}`);
      }
    }
    console.log(`[docs:sync] Generated PDFs via ${pdfCli} in docs/launch-plan/generated/`);
  } else {
    console.log(
      `[docs:sync] Skipping PDF export (no wkhtmltopdf/weasyprint/prince CLI installed${generatePdfFlag ? '; --pdf requested' : ''}). Print-ready HTML written to docs/launch-plan/generated/.`
    );
  }

  console.log(`[docs:sync] Wrote tracked bundle: src/lib/legal/generated-legal.json (${DOC_META.length} documents)`);
  console.log(`[docs:sync] Wrote ${generatedHtmlFiles.length} HTML preview(s) to docs/launch-plan/generated/ (gitignored)`);

  if (bundle.unresolvedPlaceholders.length > 0) {
    if (bundle.isProductionReady) {
      console.error('[docs:sync] FAIL — isProductionReady is true but unresolved placeholders remain:');
      for (const hit of bundle.unresolvedPlaceholders) {
        console.error(`  - ${hit}`);
      }
      process.exit(1);
    } else {
      console.warn(
        `[docs:sync] DRAFT MODE (isProductionReady=false): ${bundle.unresolvedPlaceholders.length} placeholder notice(s) found. Replace before setting isProductionReady: true:`
      );
      for (const hit of bundle.unresolvedPlaceholders.slice(0, 12)) {
        console.warn(`  - ${hit}`);
      }
      if (bundle.unresolvedPlaceholders.length > 12) {
        console.warn(`  ... and ${bundle.unresolvedPlaceholders.length - 12} more.`);
      }
    }
  } else {
    console.log('[docs:sync] OK — Zero unresolved placeholders detected.');
  }
}

main();
