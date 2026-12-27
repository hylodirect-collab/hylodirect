'use client';

import Link from 'next/link';
import {
  FileText,
  HelpCircle,
  Mail,
  MessageSquare,
  Phone,
  RefreshCcw,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { HyloSkeleton } from '@/components/common/HyloSkeletons';

export type PolicySectionSlug =
  | 'about'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'help'
  | 'contact'
  | 'faq';

interface PolicyBlock {
  headingEn: string;
  headingKn: string;
  bodyEn: string;
  bodyKn: string;
}

const POLICY_SECTIONS: Record<
  PolicySectionSlug,
  {
    subtitleEn: string;
    subtitleKn: string;
    blocks: PolicyBlock[];
    overrideKey?: 'aboutEn' | 'termsEn' | 'privacyEn' | 'refundEn' | 'helpEn';
  }
> = {
  about: {
    subtitleEn: 'Connecting Shiggaon residents directly with verified neighbourhood stores.',
    subtitleKn: 'ಶಿಗ್ಗಾಂವ್ ನಿವಾಸಿಗಳನ್ನು ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳೊಂದಿಗೆ ನೇರವಾಗಿ ಸಂಪರ್ಕಿಸುತ್ತಿದೆ.',
    overrideKey: 'aboutEn',
    blocks: [
      {
        headingEn: 'Built for Shiggaon Local Commerce',
        headingKn: 'ಶಿಗ್ಗಾಂವ್ ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆಗಾಗಿ ನಿರ್ಮಿಸಲಾಗಿದೆ',
        bodyEn:
          'HyloDirect helps shoppers discover local kirana stores, hotels, bakeries, pharmacies, and household shops in Shiggaon with transparent store prices and direct store fulfillment.',
        bodyKn:
          'HyloDirect ಶಿಗ್ಗಾಂವ್‌ನ ಸ್ಥಳೀಯ ಕಿರಾಣಿ ಅಂಗಡಿಗಳು, ಹೋಟೆಲ್‌ಗಳು, ಬೇಕರಿಗಳು ಮತ್ತು ಔಷಧಾಲಯಗಳನ್ನು ಪಾರದರ್ಶಕ ಬೆಲೆಯೊಂದಿಗೆ ನೇರವಾಗಿ ಗ್ರಾಹಕರಿಗೆ ತಲುಪಿಸುತ್ತದೆ.',
      },
      {
        headingEn: 'Pay Only After Store Acceptance',
        headingKn: 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ ಪಾವತಿ',
        bodyEn:
          'When you place an order, the store confirms availability first. You only complete UPI payment or cash/pickup confirmation once the shop accepts your order.',
        bodyKn:
          'ನೀವು ಆರ್ಡರ್ ಮಾಡಿದಾಗ ಅಂಗಡಿ ಮೊದಲು ಸ್ಟಾಕ್ ಖಚಿತಪಡಿಸುತ್ತದೆ. ಅಂಗಡಿ ಒಪ್ಪಿಕೊಂಡ ನಂತರವೇ UPI ಪಾವತಿ ಅಥವಾ ಪಿಕಪ್ ದೃಢೀಕರಣ ನಡೆಯುತ್ತದೆ.',
      },
    ],
  },
  terms: {
    subtitleEn: 'Platform usage, ordering, store pricing, and fair marketplace rules.',
    subtitleKn: 'ವೇದಿಕೆ ಬಳಕೆ, ಆರ್ಡರ್, ಅಂಗಡಿ ಬೆಲೆ ಮತ್ತು ನ್ಯಾಯಸಮ್ಮತ ಮಾರುಕಟ್ಟೆ ನಿಯಮಗಳು.',
    overrideKey: 'termsEn',
    blocks: [
      {
        headingEn: '1. Marketplace Role & Store Pricing',
        headingKn: '1. ಮಾರುಕಟ್ಟೆ ಪಾತ್ರ ಮತ್ತು ಅಂಗಡಿ ಬೆಲೆ',
        bodyEn:
          'HyloDirect is a local discovery and order coordination platform. Product pricing, stock availability, GST applicability, and fulfillment timelines are set directly by each verified store.',
        bodyKn:
          'HyloDirect ಸ್ಥಳೀಯ ಅಂಗಡಿ ಅನ್ವೇಷಣೆ ಮತ್ತು ಆರ್ಡರ್ ವೇದಿಕೆಯಾಗಿದೆ. ಉತ್ಪನ್ನ ಬೆಲೆ, ಸ್ಟಾಕ್ ಮತ್ತು ವಿತರಣೆ ಸಮಯವನ್ನು ಆಯಾ ಪರಿಶೀಲಿತ ಅಂಗಡಿಗಳು ನಿರ್ಧರಿಸುತ್ತವೆ.',
      },
      {
        headingEn: '2. Order Acceptance & Fulfillment',
        headingKn: '2. ಆರ್ಡರ್ ಸ್ವೀಕಾರ ಮತ್ತು ವಿತರಣೆ',
        bodyEn:
          'Orders are subject to store open hours and real-time stock confirmation. If a store closes or an item is unavailable, your order auto-expires without charging you.',
        bodyKn:
          'ಆರ್ಡರ್‌ಗಳು ಅಂಗಡಿಯ ತೆರೆದ ಸಮಯ ಮತ್ತು ಸ್ಟಾಕ್ ಲಭ್ಯತೆಗೆ ಒಳಪಟ್ಟಿರುತ್ತವೆ. ಅಂಗಡಿ ಮುಚ್ಚಿದ್ದರೆ ಅಥವಾ ಸ್ಟಾಕ್ ಇಲ್ಲದಿದ್ದರೆ ನಿಮಗೆ ಶುಲ್ಕ ವಿಧಿಸಲಾಗುವುದಿಲ್ಲ.',
      },
      {
        headingEn: '3. Acceptable Conduct',
        headingKn: '3. ಸುರಕ್ಷಿತ ಬಳಕೆ',
        bodyEn:
          'Please maintain accurate delivery contact details and refrain from placing repeated unverified or abusive orders. Accounts violating fair-use terms may be suspended.',
        bodyKn:
          'ದಯವಿಟ್ಟು ನಿಖರವಾದ ವಿತರಣಾ ಸಂಪರ್ಕ ವಿವರಗಳನ್ನು ನೀಡಿ ಮತ್ತು ನಕಲಿ ಆರ್ಡರ್‌ಗಳನ್ನು ತಪ್ಪಿಸಿ.',
      },
    ],
  },
  privacy: {
    subtitleEn: 'How we protect your phone number, order history, and account details.',
    subtitleKn: 'ನಿಮ್ಮ ಫೋನ್ ಸಂಖ್ಯೆ, ಆರ್ಡರ್ ಇತಿಹಾಸ ಮತ್ತು ಖಾತೆ ವಿವರಗಳನ್ನು ನಾವು ಹೇಗೆ ರಕ್ಷಿಸುತ್ತೇವೆ.',
    overrideKey: 'privacyEn',
    blocks: [
      {
        headingEn: '1. Data We Collect',
        headingKn: '1. ನಾವು ಸಂಗ್ರಹಿಸುವ ಮಾಹಿತಿ',
        bodyEn:
          'We store only essential details needed for authentication and delivery: your name, mobile number, email (if provided), saved Shiggaon addresses, and order records.',
        bodyKn:
          'ಲಾಗಿನ್ ಮತ್ತು ವಿತರಣೆಗೆ ಅಗತ್ಯವಿರುವ ಹೆಸರು, ಮೊಬೈಲ್ ಸಂಖ್ಯೆ, ಇಮೇಲ್, ವಿಳಾಸ ಮತ್ತು ಆರ್ಡರ್ ವಿವರಗಳನ್ನು ಮಾತ್ರ ಸಂಗ್ರಹಿಸಲಾಗುತ್ತದೆ.',
      },
      {
        headingEn: '2. How Your Details Are Shared',
        headingKn: '2. ಮಾಹಿತಿ ಹಂಚಿಕೆ',
        bodyEn:
          'Your contact number and delivery address are shared strictly with the specific store fulfilling your order. HyloDirect never sells your personal data to third-party advertisers.',
        bodyKn:
          'ನಿಮ್ಮ ಫೋನ್ ಸಂಖ್ಯೆ ಮತ್ತು ವಿಳಾಸವನ್ನು ನಿಮ್ಮ ಆರ್ಡರ್ ಪೂರೈಸುವ ಅಂಗಡಿಗೆ ಮಾತ್ರ ಹಂಚಿಕೊಳ್ಳಲಾಗುತ್ತದೆ. ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಡೇಟಾವನ್ನು ಎಂದಿಗೂ ಮಾರಾಟ ಮಾಡಲಾಗುವುದಿಲ್ಲ.',
      },
      {
        headingEn: '3. Security & Account Control',
        headingKn: '3. ಭದ್ರತೆ ಮತ್ತು ನಿಯಂತ್ರಣ',
        bodyEn:
          'All authentication tokens, OTP checks, and session cookies are encrypted over HTTPS. You can update notification preferences or request account deletion anytime via Support.',
        bodyKn:
          'ಎಲ್ಲಾ ಲಾಗಿನ್ ಮತ್ತು OTP ಪ್ರಕ್ರಿಯೆಗಳು HTTPS ಮೂಲಕ ಸುರಕ್ಷಿತವಾಗಿವೆ. ನೀವು ಯಾವುದೇ ಸಮಯದಲ್ಲಿ ಬೆಂಬಲ ತಂಡದ ಮೂಲಕ ಖಾತೆ ಮಾಹಿತಿಯನ್ನು ನವೀಕರಿಸಬಹುದು.',
      },
    ],
  },
  refund: {
    subtitleEn: 'Clear guidelines for order cancellations, failed UPI attempts, and item issues.',
    subtitleKn: 'ಆರ್ಡರ್ ರದ್ದತಿ, UPI ಸಮಸ್ಯೆಗಳು ಮತ್ತು ಉತ್ಪನ್ನ ಬದಲಾವಣೆಗಳ ಸ್ಪಷ್ಟ ನಿಯಮಗಳು.',
    overrideKey: 'refundEn',
    blocks: [
      {
        headingEn: '1. Before Store Acceptance',
        headingKn: '1. ಅಂಗಡಿ ಒಪ್ಪುವ ಮೊದಲು',
        bodyEn:
          'Because payment happens only after store acceptance, cancelling or auto-expiring an unaccepted order incurs zero payment deduction.',
        bodyKn:
          'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ ಪಾವತಿ ನಡೆಯುವುದರಿಂದ, ಅದಕ್ಕೆ ಮುಂಚೆ ರದ್ದಾದ ಆರ್ಡರ್‌ಗಳಿಗೆ ಯಾವುದೇ ಹಣ ಕಡಿತವಾಗುವುದಿಲ್ಲ.',
      },
      {
        headingEn: '2. After Payment or Delivery',
        headingKn: '2. ಪಾವತಿ ಅಥವಾ ವಿತರಣೆಯ ನಂತರ',
        bodyEn:
          'For missing, damaged, or expired items, raise a support note from your Order Details page within 24 hours. Verified issues are settled directly via store replacement or UPI refund within 2–5 business days.',
        bodyKn:
          'ಹಾನಿಗೊಳಗಾದ ಅಥವಾ ಕಾಣೆಯಾದ ಉತ್ಪನ್ನಗಳಿಗೆ 24 ಗಂಟೆಗಳ ಒಳಗೆ ಆರ್ಡರ್ ವಿವರ ಪುಟದಿಂದ ದೂರು ಸಲ್ಲಿಸಿ. ಪರಿಶೀಲಿಸಿದ ನಂತರ 2–5 ದಿನಗಳಲ್ಲಿ ಬದಲಾವಣೆ ಅಥವಾ UPI ಮರುಪಾವತಿ ನೀಡಲಾಗುತ್ತದೆ.',
      },
    ],
  },
  help: {
    subtitleEn: 'Quick answers for orders, UPI payment verification, and local delivery.',
    subtitleKn: 'ಆರ್ಡರ್‌ಗಳು, UPI ಪಾವತಿ ಮತ್ತು ಸ್ಥಳೀಯ ವಿತರಣೆಗೆ ತ್ವರಿತ ಸಹಾಯ.',
    overrideKey: 'helpEn',
    blocks: [
      {
        headingEn: 'How Pay-After-Acceptance Works',
        headingKn: 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ ಪಾವತಿ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ',
        bodyEn:
          '1. Add items from a single store → 2. Place request → 3. Store checks stock and accepts → 4. Pay via UPI app or choose Store Pickup.',
        bodyKn:
          '1. ಒಂದು ಅಂಗಡಿಯಿಂದ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ → 2. ಆರ್ಡರ್ ಕಳುಹಿಸಿ → 3. ಅಂಗಡಿ ಸ್ಟಾಕ್ ಒಪ್ಪುತ್ತದೆ → 4. UPI ಮೂಲಕ ಪಾವತಿಸಿ ಅಥವಾ ಅಂಗಡಿಯಿಂದ ಪಡೆಯಿರಿ.',
      },
      {
        headingEn: 'Need Store or Seller Assistance?',
        headingKn: 'ಅಂಗಡಿ ಅಥವಾ ಮಾರಾಟಗಾರರ ಸಹಾಯ ಬೇಕೇ?',
        bodyEn:
          'Visit your Orders tab to check live order status, or contact HyloDirect Shiggaon support using the channels below.',
        bodyKn:
          'ಲೈವ್ ಆರ್ಡರ್ ಸ್ಥಿತಿಯನ್ನು ನೋಡಲು Orders ಟ್ಯಾಬ್ ತೆರೆಯಿರಿ, ಅಥವಾ ಕೆಳಗಿನ ಸಂಪರ್ಕ ವಿವರಗಳ ಮೂಲಕ ಸಹಾಯ ಪಡೆಯಿರಿ.',
      },
    ],
  },
  contact: {
    subtitleEn: 'Reach our Shiggaon operations & customer care team.',
    subtitleKn: 'ಶಿಗ್ಗಾಂವ್ ಕಾರ್ಯಾಚರಣೆ ಮತ್ತು ಗ್ರಾಹಕ ಸೇವಾ ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    overrideKey: 'helpEn',
    blocks: [
      {
        headingEn: 'Shiggaon Local Support Desk',
        headingKn: 'ಶಿಗ್ಗಾಂವ್ ಸ್ಥಳೀಯ ಸಹಾಯ ಕೇಂದ್ರ',
        bodyEn:
          'Available daily from 8:00 AM to 9:00 PM IST for order escalations, store onboarding help, and payment inquiries.',
        bodyKn:
          'ಆರ್ಡರ್ ಸಹಾಯ, ಅಂಗಡಿ ನೋಂದಣಿ ಮತ್ತು ಪಾವತಿ ವಿಚಾರಣೆಗಳಿಗಾಗಿ ಪ್ರತಿದಿನ ಬೆಳಿಗ್ಗೆ 8:00 ರಿಂದ ರಾತ್ರಿ 9:00 ರವರೆಗೆ ಲಭ್ಯವಿದೆ.',
      },
    ],
  },
  faq: {
    subtitleEn: 'Common questions from Shiggaon shoppers and store partners.',
    subtitleKn: 'ಶಿಗ್ಗಾಂವ್ ಗ್ರಾಹಕರು ಮತ್ತು ಅಂಗಡಿ ಪಾಲುದಾರರ ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳು.',
    blocks: [
      {
        headingEn: 'Why can I add items from only one store per cart?',
        headingKn: 'ಒಂದು ಬುಟ್ಟಿಯಲ್ಲಿ ಒಂದು ಅಂಗಡಿಯ ಉತ್ಪನ್ನಗಳನ್ನು ಮಾತ್ರ ಏಕೆ ಸೇರಿಸಬಹುದು?',
        bodyEn:
          'Each store manages its own stock, pickup timing, and direct UPI settlement. Completing one store cart ensures fast confirmation without split delivery fees.',
        bodyKn:
          'ಪ್ರತಿ ಅಂಗಡಿಯು ತನ್ನದೇ ಸ್ಟಾಕ್, ಪಿಕಪ್ ಸಮಯ ಮತ್ತು ನೇರ UPI ಪಾವತಿಯನ್ನು ನಿರ್ವಹಿಸುತ್ತದೆ.',
      },
      {
        headingEn: 'Can I browse without signing in?',
        headingKn: 'ಲಾಗಿನ್ ಇಲ್ಲದೆ ಅಂಗಡಿಗಳನ್ನು ನೋಡಬಹುದೇ?',
        bodyEn:
          'Yes! Use "Continue without login" to browse stores, compare variants, and build your cart. Sign in is only required when placing an order.',
        bodyKn:
          'ಹೌದು! "ಲಾಗಿನ್ ಇಲ್ಲದೆ ಮುಂದುವರಿಯಿರಿ" ಆಯ್ಕೆಯ ಮೂಲಕ ನೀವು ಎಲ್ಲಾ ಅಂಗಡಿಗಳನ್ನು ನೋಡಬಹುದು ಮತ್ತು ಬುಟ್ಟಿಗೆ ಸೇರಿಸಬಹುದು.',
      },
    ],
  },
};

export function isPolicySectionSlug(value: string): value is PolicySectionSlug {
  return value in POLICY_SECTIONS;
}

export function PolicySupportView({
  section,
  locale,
}: {
  section: PolicySectionSlug;
  locale: 'en' | 'kn';
}) {
  const isKn = locale === 'kn';
  const { config, ready } = usePublicConfig();
  const entry = POLICY_SECTIONS[section];
  const overrides = config.policyOverrides;
  const adminNote = entry.overrideKey ? overrides?.[entry.overrideKey]?.trim() : '';

  if (!ready) {
    return (
      <div className="mt-6 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
          <HyloSkeleton className="h-4 w-56 rounded-md" />
          <HyloSkeleton className="h-3 w-full rounded-md" />
          <HyloSkeleton className="h-3 w-4/5 rounded-md" />
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
          <HyloSkeleton className="h-4 w-44 rounded-md" />
          <HyloSkeleton className="h-3 w-full rounded-md" />
          <HyloSkeleton className="h-3 w-5/6 rounded-md" />
        </div>
      </div>
    );
  }

  const icon =
    section === 'privacy' ? (
      <ShieldCheck className="h-5 w-5 text-[#10B981]" />
    ) : section === 'refund' ? (
      <RefreshCcw className="h-5 w-5 text-[#F59E0B]" />
    ) : section === 'about' ? (
      <Store className="h-5 w-5 text-[#1E3A8A] dark:text-blue-300" />
    ) : section === 'help' || section === 'contact' || section === 'faq' ? (
      <HelpCircle className="h-5 w-5 text-[#1E3A8A] dark:text-blue-300" />
    ) : (
      <FileText className="h-5 w-5 text-[#1E3A8A] dark:text-blue-300" />
    );

  const supportEmail = overrides?.supportEmail?.trim() || 'support@hylodirect.in';
  const supportPhone = overrides?.supportPhone?.trim();

  return (
    <div className="mt-6 space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-[#1E3A8A]/15 dark:border-blue-800/50 bg-white dark:bg-slate-900 p-5 shadow-2xs">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800/80">
          {icon}
        </div>
        <p className="text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-300">
          {isKn ? entry.subtitleKn : entry.subtitleEn}
        </p>
      </div>

      {adminNote && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/50 p-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
            {isKn ? 'ಸ್ಥಳೀಯ ಪ್ರಕಟಣೆ / ನವೀಕರಣ' : 'Official Platform Notice'}
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-900 dark:text-slate-100">
            {adminNote}
          </p>
        </div>
      )}

      <div className="space-y-3">
        {entry.blocks.map((block) => (
          <section
            key={block.headingEn}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs"
          >
            <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
              {isKn ? block.headingKn : block.headingEn}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {isKn ? block.bodyKn : block.bodyEn}
            </p>
          </section>
        ))}
      </div>

      {/* Direct Support Contact Channels */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-300">
          {isKn ? 'ಸಹಾಯ ಮತ್ತು ಸಂಪರ್ಕ' : 'Need More Help?'}
        </h2>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <a
            href={`mailto:${supportEmail}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
          >
            <Mail className="h-4 w-4" />
            {supportEmail}
          </a>
          {supportPhone && (
            <a
              href={`tel:${supportPhone.replace(/\s+/g, '')}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
            >
              <Phone className="h-4 w-4" />
              {supportPhone}
            </a>
          )}
          <Link
            href={`/${locale}/orders`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
          >
            <MessageSquare className="h-4 w-4" />
            {isKn ? 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' : 'Go to My Orders'}
          </Link>
        </div>

        {/* Cross-navigation between policy & support pages */}
        <nav
          aria-label={isKn ? 'ನೀತಿ ಪುಟಗಳು' : 'Policy & support pages'}
          className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 dark:border-slate-800 pt-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
        >
          {(
            [
              ['about', isKn ? 'ನಮ್ಮ ಬಗ್ಗೆ' : 'About Us'],
              ['terms', isKn ? 'ನಿಯಮಗಳು' : 'Terms & Conditions'],
              ['privacy', isKn ? 'ಗೌಪ್ಯತಾ ನೀತಿ' : 'Privacy Policy'],
              ['refund', isKn ? 'ಮರುಪಾವತಿ ನೀತಿ' : 'Refund & Cancellation'],
              ['help', isKn ? 'ಸಹಾಯ' : 'Help & Support'],
              ['faq', isKn ? 'ಪ್ರಶ್ನೋತ್ತರ' : 'FAQ'],
            ] as const
          ).map(([slug, label]) => (
            <Link
              key={slug}
              href={`/${locale}/${slug === 'refund' ? 'refunds' : slug === 'faq' ? 'help' : slug}`}
              className={`rounded-lg px-2.5 py-1.5 transition ${
                section === slug
                  ? 'bg-[#1E3A8A]/10 dark:bg-blue-500/15 font-bold text-[#1E3A8A] dark:text-blue-300'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-[#1E3A8A] dark:hover:text-blue-300'
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </section>
    </div>
  );
}
