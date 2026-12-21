import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createRouteMetadata } from '@/lib/seo/metadata';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; storeId: string }>;
}): Promise<Metadata> {
  const { locale, storeId } = await params;
  const catalog = await getCachedCityCatalog('shiggaon');
  const store = catalog.stores.find((entry) => entry.id === storeId);
  const storeNameEn = sanitizeCustomerDisplayLabel(
    store?.name.en || store?.name.kn,
    'Neighborhood Store'
  );
  const storeNameKn = sanitizeCustomerDisplayLabel(
    store?.name.kn || store?.name.en,
    'ನೆರೆಹೊರೆಯ ಅಂಗಡಿ'
  );
  const storeName = locale === 'kn' ? storeNameKn : storeNameEn;
  return createRouteMetadata({
    locale,
    path: `store/${encodeURIComponent(storeId)}`,
    title: {
      en: storeNameEn,
      kn: storeNameKn,
    },
    description: {
      en: storeName
        ? `Shop ${storeName} in Shiggaon. Browse available products, store prices, and fulfillment options.`
        : 'Browse products and delivery options from this verified Shiggaon store.',
      kn: storeName
        ? `ಶಿಗ್ಗಾಂವ್‌ನ ${storeName} ಅಂಗಡಿಯ ಲಭ್ಯ ಉತ್ಪನ್ನಗಳು, ಬೆಲೆಗಳು ಮತ್ತು ವಿತರಣಾ ಆಯ್ಕೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ.`
        : 'ಈ ಪರಿಶೀಲಿತ ಶಿಗ್ಗಾವಿ ಅಂಗಡಿಯ ಉತ್ಪನ್ನಗಳು ಮತ್ತು ಡೆಲಿವರಿ ಆಯ್ಕೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ.',
    },
  });
}

export default function StoreMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
