import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createRouteMetadata } from '@/lib/seo/metadata';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; storeId: string; itemId: string }>;
}): Promise<Metadata> {
  const { locale, storeId, itemId } = await params;
  const catalog = await getCachedCityCatalog('shiggaon');
  const item = catalog.items.find((entry) => entry.id === itemId && entry.storeId === storeId);
  const itemNameEn = sanitizeCustomerDisplayLabel(item?.nameEn, 'Product Details');
  const itemNameKn = sanitizeCustomerDisplayLabel(item?.nameKn, itemNameEn);
  const storeNameEn = sanitizeCustomerDisplayLabel(item?.storeNameEn, 'a trusted neighborhood store');
  const storeNameKn = sanitizeCustomerDisplayLabel(item?.storeNameKn, 'ವಿಶ್ವಾಸಾರ್ಹ ನೆರೆಹೊರೆಯ ಅಂಗಡಿ');
  const unit = item?.unit ? ` (${item.unit})` : '';
  const availabilityEn = item?.inStock === false ? 'Out of stock' : 'Available';
  const availabilityKn = item?.inStock === false ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'ಲಭ್ಯವಿದೆ';
  return createRouteMetadata({
    locale,
    path: `store/${encodeURIComponent(storeId)}/product/${encodeURIComponent(itemId)}`,
    title: {
      en: item ? `${itemNameEn}${unit} · ₹${item.sellingPrice}` : 'Product Details',
      kn: item ? `${itemNameKn}${unit} · ₹${item.sellingPrice}` : 'ಉತ್ಪನ್ನದ ವಿವರಗಳು',
    },
    description: {
      en: item
        ? `${itemNameEn}${unit} at ${storeNameEn} in Shiggaon for ₹${item.sellingPrice}. ${availabilityEn}.`
        : 'View product details and availability from a trusted neighborhood store.',
      kn: item
        ? `ಶಿಗ್ಗಾಂವ್‌ನ ${storeNameKn} ಅಂಗಡಿಯಲ್ಲಿ ${itemNameKn}${unit} ₹${item.sellingPrice}. ${availabilityKn}.`
        : 'ವಿಶ್ವಾಸಾರ್ಹ ನೆರೆಹೊರೆಯ ಅಂಗಡಿಯ ಉತ್ಪನ್ನದ ವಿವರಗಳು ಮತ್ತು ಲಭ್ಯತೆಯನ್ನು ನೋಡಿ.',
    },
  });
}

export default function ProductMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
