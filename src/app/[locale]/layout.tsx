import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { WishlistProvider } from '@/components/customer/WishlistProvider';
import { CartProvider } from '@/components/customer/CartProvider';
import { AuthSessionProvider } from '@/components/auth/AuthSessionProvider';
import { BackNavigationProvider } from '@/components/navigation/BackNavigationProvider';
import { ViewportZoomGuard } from '@/components/navigation/ViewportZoomGuard';
import { PublicConfigProvider } from '@/components/common/PublicConfigProvider';
import { AppLaunchProvider } from '@/components/common/AppLaunchOrchestrator';
import { createLocaleMetadata } from '@/lib/seo/metadata';
import '../globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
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

const THEME_INIT_SCRIPT = `(function(){try{var k='hylodirect_theme';var s=window.localStorage.getItem(k);var d=s==='dark'||(!s&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;if(d){r.classList.add('dark');r.style.colorScheme='dark';}else{r.classList.remove('dark');r.style.colorScheme='light';}}catch(e){}})();`;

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
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-slate-50 text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-50">
        <NextIntlClientProvider messages={messages}>
          <ViewportZoomGuard />
          <BackNavigationProvider>
            <PublicConfigProvider>
              <AppLaunchProvider>
                <AuthSessionProvider>
                  <CartProvider>
                    <WishlistProvider>{children}</WishlistProvider>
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