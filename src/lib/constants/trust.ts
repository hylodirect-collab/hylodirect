export type TrustVariant = 'customer' | 'vendor' | 'admin';

export interface TrustCopyEntry {
  tagline: string;
  badges: string[];
  links: {
    about: string;
    help: string;
    privacy: string;
    terms: string;
    refund: string;
    contact: string;
  };
  rights: string;
}

export const HYLO_TRUST_COPY: Record<TrustVariant, Record<'en' | 'kn', TrustCopyEntry>> = {
  customer: {
    en: {
      tagline:
        'Trusted local commerce in your town — verified neighbourhood stores, transparent pricing, and direct payment only after store acceptance.',
      badges: ['Verified Local Stores', 'Pay After Store Accepts', 'Zero Hidden Markups'],
      links: {
        about: 'About Us',
        help: 'Help',
        privacy: 'Privacy',
        terms: 'Terms',
        refund: 'Refunds',
        contact: 'Contact',
      },
      rights: 'HyloDirect · Built for Local Towns & Verified Neighbourhood Stores',
    },
    kn: {
      tagline:
        'ನಿಮ್ಮ ನಗರದ ವಿಶ್ವಾಸಾರ್ಹ ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ — ಪರಿಶೀಲಿತ ಅಂಗಡಿಗಳು, ಪಾರದರ್ಶಕ ಬೆಲೆ ಮತ್ತು ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ ನೇರ ಪಾವತಿ.',
      badges: ['ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು', 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ ಪಾವತಿ', 'ಯಾವುದೇ ಗುಪ್ತ ಶುಲ್ಕವಿಲ್ಲ'],
      links: {
        about: 'ನಮ್ಮ ಬಗ್ಗೆ',
        help: 'ಸಹಾಯ',
        privacy: 'ಗೌಪ್ಯತೆ',
        terms: 'ನಿಯಮಗಳು',
        refund: 'ಮರುಪಾವತಿ',
        contact: 'ಸಂಪರ್ಕಿಸಿ',
      },
      rights: 'HyloDirect · ಸ್ಥಳೀಯ ಪಟ್ಟಣಗಳು ಮತ್ತು ವಿಶ್ವಾಸಾರ್ಹ ಅಂಗಡಿಗಳಿಗಾಗಿ',
    },
  },
  vendor: {
    en: {
      tagline:
        'Built to grow local merchants — verified onboarding, full price & inventory control, and direct UPI settlements from neighbourhood buyers.',
      badges: ['Verified Seller Platform', 'Direct UPI Settlements', 'Full Price & Stock Control'],
      links: {
        about: 'About Us',
        help: 'Seller Help',
        privacy: 'Privacy',
        terms: 'Terms',
        refund: 'Refunds',
        contact: 'Support',
      },
      rights: 'HyloDirect Partner Portal · Empowering Local Store Owners',
    },
    kn: {
      tagline:
        'ಸ್ಥಳೀಯ ವ್ಯಾಪಾರಿಗಳ ಬೆಳವಣಿಗೆಗಾಗಿ — ಪರಿಶೀಲಿತ ನೋಂದಣಿ, ಬೆಲೆ ಮತ್ತು ಸ್ಟಾಕ್‌ನ ಸಂಪೂರ್ಣ ನಿಯಂತ್ರಣ ಮತ್ತು ನೇರ UPI ಪಾವತಿಗಳು.',
      badges: ['ಪರಿಶೀಲಿತ ಮಾರಾಟಗಾರ ವೇದಿಕೆ', 'ನೇರ UPI ಪಾವತಿ', 'ಬೆಲೆ & ಸ್ಟಾಕ್ ನಿಯಂತ್ರಣ'],
      links: {
        about: 'ನಮ್ಮ ಬಗ್ಗೆ',
        help: 'ಮಾರಾಟಗಾರರ ಸಹಾಯ',
        privacy: 'ಗೌಪ್ಯತೆ',
        terms: 'ನಿಯಮಗಳು',
        refund: 'ಮರುಪಾವತಿ',
        contact: 'ಬೆಂಬಲ',
      },
      rights: 'HyloDirect ಪಾಲುದಾರ ಪೋರ್ಟಲ್ · ಸ್ಥಳೀಯ ಅಂಗಡಿ ಮಾಲೀಕರಿಗಾಗಿ',
    },
  },
  admin: {
    en: {
      tagline: 'HyloDirect Admin Console · Super Admin',
      badges: ['Role-Protected Access', 'Audit-Logged Actions', 'Multi-Town Operations'],
      links: {
        about: 'About Us',
        help: 'Help',
        privacy: 'Privacy',
        terms: 'Terms',
        refund: 'Refunds',
        contact: 'Support',
      },
      rights: 'HyloDirect Admin Console · Super Admin',
    },
    kn: {
      tagline: 'HyloDirect ನಿರ್ವಾಹಕ ಕನ್ಸೋಲ್ · ಸೂಪರ್ ಅಡ್ಮಿನ್',
      badges: ['ಪಾತ್ರ-ರಕ್ಷಿತ ಪ್ರವೇಶ', 'ಆಡಿಟ್-ಲಾಗ್ ಕ್ರಮಗಳು', 'ಬಹು-ಪಟ್ಟಣ ಕಾರ್ಯಾಚರಣೆ'],
      links: {
        about: 'ನಮ್ಮ ಬಗ್ಗೆ',
        help: 'ಸಹಾಯ',
        privacy: 'ಗೌಪ್ಯತೆ',
        terms: 'ನಿಯಮಗಳು',
        refund: 'ಮರುಪಾವತಿ',
        contact: 'ಬೆಂಬಲ',
      },
      rights: 'HyloDirect ನಿರ್ವಾಹಕ ಕನ್ಸೋಲ್ · ಸೂಪರ್ ಅಡ್ಮಿನ್',
    },
  },
};
