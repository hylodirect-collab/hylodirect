import type { Metadata, Viewport } from 'next';
import { Inter, Noto_Sans_Kannada, Plus_Jakarta_Sans } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { WishlistProvider } from '@/components/customer/WishlistProvider';
import { CartProvider } from '@/components/customer/CartProvider';
import { AuthSessionProvider } from '@/components/auth/AuthSessionProvider';
import { BackNavigationProvider } from '@/components/navigation/BackNavigationProvider';
import { ViewportZoomGuard } from '@/components/navigation/ViewportZoomGuard';
import { PublicConfigProvider } from '@/components/common/PublicConfigProvider';
import { AppLaunchProvider } from '@/components/common/AppLaunchOrchestrator';
import { SmartLanguagePrompt } from '@/components/common/SmartLanguagePrompt';
import { OfflineNoticeBanner } from '@/components/common/OfflineNoticeBanner';
import { createLocaleMetadata } from '@/lib/seo/metadata';
import '../globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const notoSansKannada = Noto_Sans_Kannada({
  subsets: ['kannada'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-kannada',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1E3A8A',
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const baseMetadata = createLocaleMetadata(locale);

  return {
    ...baseMetadata,
    manifest: '/manifest.webmanifest',
    icons: {
      icon: [
        { url: '/assets/branding/favicon/favicon.svg', type: 'image/svg+xml' },
        { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      ],
      apple: '/apple-touch-icon.png',
    },
  };
}

const THEME_INIT_SCRIPT = `(function(){try{var s=window.localStorage.getItem('theme');var d=s==='dark';var r=document.documentElement;if(d){r.classList.add('dark');r.style.colorScheme='dark';}else{r.classList.remove('dark');r.style.colorScheme='light';}}catch(e){}})();`;

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const messages = await getMessages();

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${plusJakartaSans.variable} ${notoSansKannada.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-canvas font-sans text-ink antialiased">
        <NextIntlClientProvider messages={messages}>
          <ViewportZoomGuard />
          <BackNavigationProvider>
            <PublicConfigProvider>
              <AppLaunchProvider>
                <AuthSessionProvider>
                  <CartProvider>
                    <WishlistProvider>
                      <OfflineNoticeBanner />
                      {children}
                      <SmartLanguagePrompt />
                    </WishlistProvider>
                  </CartProvider>
                </AuthSessionProvider>
              </AppLaunchProvider>
            </PublicConfigProvider>
          </BackNavigationProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
