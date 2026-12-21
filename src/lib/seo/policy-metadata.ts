import { createRouteMetadata } from '@/lib/seo/metadata';

export type PublicPolicyRoute = 'about' | 'privacy' | 'terms' | 'refunds' | 'help';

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
      en: 'Learn how HyloDirect connects Shiggaon shoppers with verified neighborhood stores.',
      kn: 'HyloDirect ಶಿಗ್ಗಾಂವ್ ಗ್ರಾಹಕರನ್ನು ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳೊಂದಿಗೆ ಹೇಗೆ ಸಂಪರ್ಕಿಸುತ್ತದೆ ತಿಳಿಯಿರಿ.',
    },
  },
  privacy: {
    section: 'privacy',
    title: { en: 'Privacy Policy', kn: 'ಗೌಪ್ಯತಾ ನೀತಿ' },
    description: {
      en: 'Read how HyloDirect handles account, contact, and order information.',
      kn: 'ಖಾತೆ, ಸಂಪರ್ಕ ಮತ್ತು ಆರ್ಡರ್ ಮಾಹಿತಿಯನ್ನು HyloDirect ಹೇಗೆ ನಿರ್ವಹಿಸುತ್ತದೆ ಓದಿ.',
    },
  },
  terms: {
    section: 'terms',
    title: { en: 'Terms & Conditions', kn: 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು' },
    description: {
      en: 'Review the terms for using HyloDirect and ordering from local stores.',
      kn: 'HyloDirect ಬಳಸುವ ಮತ್ತು ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ಆರ್ಡರ್ ಮಾಡುವ ನಿಯಮಗಳನ್ನು ಓದಿ.',
    },
  },
  refunds: {
    section: 'refund',
    title: { en: 'Refund & Cancellation Policy', kn: 'ಮರುಪಾವತಿ ಮತ್ತು ರದ್ದತಿ ನೀತಿ' },
    description: {
      en: 'Understand HyloDirect order cancellation, payment, and refund guidance.',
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
