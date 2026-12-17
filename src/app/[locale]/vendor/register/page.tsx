import { redirect } from 'next/navigation';

export default async function VendorRegisterAliasPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const nextParams = new URLSearchParams({ mode: 'signup' });
  if (typeof query.next === 'string' && query.next) nextParams.set('next', query.next);
  if (typeof query.entry === 'string' && query.entry) nextParams.set('entry', query.entry);
  if (typeof query.ref === 'string' && query.ref) nextParams.set('ref', query.ref);
  redirect(`/${locale}/vendor?${nextParams.toString()}`);
}
