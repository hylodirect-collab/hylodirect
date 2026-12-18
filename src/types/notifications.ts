export type NotificationCategoryId =
  | 'orders'
  | 'offers_promotions'
  | 'seller_onboarding'
  | 'product_approvals'
  | 'inventory_alerts'
  | 'account_security'
  | 'delivery_updates'
  | 'support_help'
  | 'community_news'
  | 'recommendations'
  | 'payment_settlement';

export type NotificationChannel = 'push' | 'inApp' | 'email' | 'sms';

export interface NotificationCategoryMeta {
  id: NotificationCategoryId;
  labelEn: string;
  labelKn: string;
  descEn: string;
  descKn: string;
  portals: Array<'customer' | 'store_owner' | 'admin'>;
  critical?: boolean;
  defaultEnabled: boolean;
}

export const NOTIFICATION_CATEGORY_CATALOG: NotificationCategoryMeta[] = [
  {
    id: 'orders',
    labelEn: 'Orders',
    labelKn: 'ಆರ್ಡರ್‌ಗಳು',
    descEn: 'Order confirmations, status updates & cancellations',
    descKn: 'ಆರ್ಡರ್ ದೃಢೀಕರಣಗಳು ಮತ್ತು ಸ್ಥಿತಿ ಅಪ್‌ಡೇಟ್‌ಗಳು',
    portals: ['customer', 'store_owner', 'admin'],
    critical: true,
    defaultEnabled: true,
  },
  {
    id: 'delivery_updates',
    labelEn: 'Delivery Updates',
    labelKn: 'ಡೆಲಿವರಿ ಅಪ್‌ಡೇಟ್‌ಗಳು',
    descEn: 'Out-for-delivery alerts, pickup OTPs & arrival notices',
    descKn: 'ಡೆಲಿವರಿ ಮತ್ತು ಪಿಕಪ್ OTP ಮಾಹಿತಿ',
    portals: ['customer', 'store_owner'],
    critical: true,
    defaultEnabled: true,
  },
  {
    id: 'payment_settlement',
    labelEn: 'Payment & Settlement',
    labelKn: 'ಪಾವತಿ ಮತ್ತು ಸೆಟಲ್‌ಮೆಂಟ್',
    descEn: 'UPI payment requests, refunds & seller payouts',
    descKn: 'UPI ಪಾವತಿ ವಿನಂತಿಗಳು ಮತ್ತು ಮರುಪಾವತಿ ಮಾಹಿತಿ',
    portals: ['customer', 'store_owner', 'admin'],
    critical: true,
    defaultEnabled: true,
  },
  {
    id: 'account_security',
    labelEn: 'Account & Security',
    labelKn: 'ಖಾತೆ ಮತ್ತು ಭದ್ರತೆ',
    descEn: 'Login alerts, role changes & critical system alerts',
    descKn: 'ಲಾಗಿನ್ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಭದ್ರತಾ ಸೂಚನೆಗಳು',
    portals: ['customer', 'store_owner', 'admin'],
    critical: true,
    defaultEnabled: true,
  },
  {
    id: 'offers_promotions',
    labelEn: 'Offers & Promotions',
    labelKn: 'ಆಫರ್‌ಗಳು ಮತ್ತು ರಿಯಾಯಿತಿಗಳು',
    descEn: 'Coupons, local deals, price drops & seasonal offers',
    descKn: 'ಕೂಪನ್‌ಗಳು ಮತ್ತು ಸ್ಥಳೀಯ ವಿಶೇಷ ರಿಯಾಯಿತಿಗಳು',
    portals: ['customer', 'store_owner'],
    defaultEnabled: true,
  },
  {
    id: 'recommendations',
    labelEn: 'Recommendations',
    labelKn: 'ಶಿಫಾರಸುಗಳು',
    descEn: 'Personalized product picks & reorder reminders',
    descKn: 'ನಿಮಗಾಗಿ ಆಯ್ಕೆ ಮಾಡಿದ ಉತ್ಪನ್ನಗಳು',
    portals: ['customer'],
    defaultEnabled: true,
  },
  {
    id: 'seller_onboarding',
    labelEn: 'Seller Onboarding',
    labelKn: 'ಅಂಗಡಿ ನೋಂದಣಿ',
    descEn: 'Store approval status, feedback & onboarding reminders',
    descKn: 'ಅಂಗಡಿ ಅನುಮೋದನೆ ಮತ್ತು ನೋಂದಣಿ ಪ್ರಗತಿ',
    portals: ['store_owner', 'admin'],
    defaultEnabled: true,
  },
  {
    id: 'product_approvals',
    labelEn: 'Product Approvals & SKU Sync',
    labelKn: 'ಉತ್ಪನ್ನ ಅನುಮೋದನೆ',
    descEn: 'Product moderation decisions & master catalog sync updates',
    descKn: 'ಉತ್ಪನ್ನ ಮತ್ತು SKU ಪರಿಶೀಲನೆ ಫಲಿತಾಂಶಗಳು',
    portals: ['store_owner', 'admin'],
    defaultEnabled: true,
  },
  {
    id: 'inventory_alerts',
    labelEn: 'Inventory Alerts',
    labelKn: 'ಸ್ಟಾಕ್ ಎಚ್ಚರಿಕೆಗಳು',
    descEn: 'Low-stock warnings & out-of-stock shelf alerts',
    descKn: 'ಕಡಿಮೆ ಸ್ಟಾಕ್ ಮತ್ತು ಖಾಲಿಯಾದ ಉತ್ಪನ್ನ ಎಚ್ಚರಿಕೆ',
    portals: ['store_owner'],
    defaultEnabled: true,
  },
  {
    id: 'support_help',
    labelEn: 'Support & Help',
    labelKn: 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ',
    descEn: 'Ticket responses, policy updates & assistance',
    descKn: 'ಬೆಂಬಲ ಮತ್ತು ನೀತಿ ಅಪ್‌ಡೇಟ್‌ಗಳು',
    portals: ['customer', 'store_owner', 'admin'],
    defaultEnabled: true,
  },
  {
    id: 'community_news',
    labelEn: 'Community & News',
    labelKn: 'ಸಮುದಾಯ ಮತ್ತು ಸುದ್ದಿ',
    descEn: 'Local Shiggaon market highlights & digests',
    descKn: 'ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ ಸುದ್ದಿಗಳು',
    portals: ['customer', 'store_owner', 'admin'],
    defaultEnabled: false,
  },
];

export interface QuietHoursConfig {
  enabled: boolean;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  timezone: string;  // e.g. 'Asia/Kolkata'
}

export interface NotificationPreferencesRecord {
  uid: string;
  globalOptOut: boolean;
  categories: Record<NotificationCategoryId, boolean>;
  channels: Record<NotificationChannel, boolean>;
  quietHours: QuietHoursConfig;
  consentStatus: 'granted' | 'denied' | 'default';
  consentCapturedAt?: string;
  updatedAt: string;
}

export function buildDefaultNotificationPreferences(uid: string): NotificationPreferencesRecord {
  const categories = {} as Record<NotificationCategoryId, boolean>;
  for (const meta of NOTIFICATION_CATEGORY_CATALOG) {
    categories[meta.id] = meta.defaultEnabled;
  }
  return {
    uid,
    globalOptOut: false,
    categories,
    channels: {
      push: true,
      inApp: true,
      email: true,
      sms: true,
    },
    quietHours: {
      enabled: false,
      startTime: '22:00',
      endTime: '07:00',
      timezone: 'Asia/Kolkata',
    },
    consentStatus: 'default',
    updatedAt: new Date(0).toISOString(),
  };
}
