import { createRouteMetadata } from '@/lib/seo/metadata';

export type PublicPolicyRoute =
  | 'about'
  | 'privacy'
  | 'privacy-policy'
  | 'terms'
  | 'terms-of-service'
  | 'delete-account'
  | 'partner-terms'
  | 'refunds'
  | 'help';

const POLICY_METADATA: Record<
  PublicPolicyRoute,
  {
    section: 'about' | 'privacy' | 'terms' | 'refund' | 'help';
    title: { en: string; kn: string };
    description: { en: string; kn: string };
  }
> = {
  about: {
    section: 'about',
    title: { en: 'About HyloDirect', kn: 'HyloDirect ಬಗ್ಗೆ' },
    description: {
      en: 'Learn how HyloDirect connects local shoppers across India with verified neighborhood stores.',
      kn: 'HyloDirect ನಿಮ್ಮ ಪಟ್ಟಣದ ಗ್ರಾಹಕರನ್ನು ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳೊಂದಿಗೆ ಹೇಗೆ ಸಂಪರ್ಕಿಸುತ್ತದೆ ತಿಳಿಯಿರಿ.',
    },
  },
  privacy: {
    section: 'privacy',
    title: { en: 'Privacy Policy', kn: 'ಗೌಪ್ಯತಾ ನೀತಿ' },
    description: {
      en: 'Read how Bloomlite Technologies (OPC) Private Limited protects your data on HyloDirect under the DPDP Act, 2023.',
      kn: 'DPDP Act, 2023 ಅಡಿಯಲ್ಲಿ HyloDirect ನಿಮ್ಮ ಖಾತೆ ಮತ್ತು ಆರ್ಡರ್ ಮಾಹಿತಿಯನ್ನು ಹೇಗೆ ರಕ್ಷಿಸುತ್ತದೆ ಓದಿ.',
    },
  },
  'privacy-policy': {
    section: 'privacy',
    title: { en: 'Privacy Policy', kn: 'ಗೌಪ್ಯತಾ ನೀತಿ' },
    description: {
      en: 'Read how Bloomlite Technologies (OPC) Private Limited protects your data on HyloDirect under the DPDP Act, 2023.',
      kn: 'DPDP Act, 2023 ಅಡಿಯಲ್ಲಿ HyloDirect ನಿಮ್ಮ ಖಾತೆ ಮತ್ತು ಆರ್ಡರ್ ಮಾಹಿತಿಯನ್ನು ಹೇಗೆ ರಕ್ಷಿಸುತ್ತದೆ ಓದಿ.',
    },
  },
  terms: {
    section: 'terms',
    title: { en: 'Terms of Service', kn: 'ಸೇವಾ ನಿಯಮಗಳು' },
    description: {
      en: 'Review the Terms of Service for using HyloDirect, direct-to-store payments, and local store fulfillment.',
      kn: 'HyloDirect ಬಳಸುವ ಮತ್ತು ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ಆರ್ಡರ್ ಮಾಡುವ ನಿಯಮಗಳನ್ನು ಓದಿ.',
    },
  },
  'terms-of-service': {
    section: 'terms',
    title: { en: 'Terms of Service', kn: 'ಸೇವಾ ನಿಯಮಗಳು' },
    description: {
      en: 'Review the Terms of Service for using HyloDirect, direct-to-store payments, and local store fulfillment.',
      kn: 'HyloDirect ಬಳಸುವ ಮತ್ತು ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ಆರ್ಡರ್ ಮಾಡುವ ನಿಯಮಗಳನ್ನು ಓದಿ.',
    },
  },
  'delete-account': {
    section: 'privacy',
    title: { en: 'Account Deletion & Data Erasure', kn: 'ಖಾತೆ ಅಳಿಸುವಿಕೆ' },
    description: {
      en: 'Request permanent deletion of your HyloDirect account and personal data under the DPDP Act, 2023.',
      kn: 'ನಿಮ್ಮ HyloDirect ಖಾತೆ ಮತ್ತು ವೈಯಕ್ತಿಕ ಡೇಟಾವನ್ನು ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಲು ವಿನಂತಿಸಿ.',
    },
  },
  'partner-terms': {
    section: 'terms',
    title: { en: 'Partner Store Program & Merchant Terms', kn: 'ಪಾಲುದಾರ ಅಂಗಡಿ ನಿಯಮಗಳು' },
    description: {
      en: 'Merchant onboarding terms, 0% commission model, SaaS plans, and direct UPI payout policy for HyloDirect stores.',
      kn: 'HyloDirect ಪಾಲುದಾರ ಅಂಗಡಿಗಳಿಗಾಗಿ ನೋಂದಣಿ ನಿಯಮಗಳು, 0% ಕಮಿಷನ್ ಮತ್ತು ನೇರ UPI ಪಾವತಿ ವಿವರಗಳು.',
    },
  },
  refunds: {
    section: 'refund',
    title: { en: 'Refund & Cancellation Policy', kn: 'ಮರುಪಾವತಿ ಮತ್ತು ರದ್ದತಿ ನೀತಿ' },
    description: {
      en: 'Understand HyloDirect order cancellation, direct store payment, and refund guidance.',
      kn: 'HyloDirect ಆರ್ಡರ್ ರದ್ದತಿ, ಪಾವತಿ ಮತ್ತು ಮರುಪಾವತಿ ಮಾರ್ಗಸೂಚಿಗಳನ್ನು ತಿಳಿಯಿರಿ.',
    },
  },
  help: {
    section: 'help',
    title: { en: 'Help & Support', kn: 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ' },
    description: {
      en: 'Get help with HyloDirect orders, local stores, and account questions.',
      kn: 'HyloDirect ಆರ್ಡರ್‌ಗಳು, ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು ಮತ್ತು ಖಾತೆ ಪ್ರಶ್ನೆಗಳಿಗೆ ಸಹಾಯ ಪಡೆಯಿರಿ.',
    },
  },
};

export function getPublicPolicyMetadata(locale: string, route: PublicPolicyRoute) {
  const content = POLICY_METADATA[route];
  return createRouteMetadata({
    locale,
    path: route,
    title: content.title,
    description: content.description,
  });
}

export function getPublicPolicySection(route: PublicPolicyRoute) {
  return POLICY_METADATA[route].section;
}
