import { redirect } from 'next/navigation';

export default async function LegacyPartnerRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const nextParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === 'string' && value) {
      nextParams.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (item) nextParams.append(key, item);
      }
    }
  }
  if (!nextParams.has('entry')) {
    nextParams.set('entry', 'seller');
  }
  redirect(`/${locale}/vendor?${nextParams.toString()}`);
}
