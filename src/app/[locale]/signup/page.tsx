import { redirect } from 'next/navigation';

export default async function SignupAliasPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const role = typeof query.role === 'string' ? query.role : '';
  const portal = typeof query.portal === 'string' ? query.portal : '';
  const next = typeof query.next === 'string' ? query.next : '';
  const ref = typeof query.ref === 'string' ? query.ref : '';

  if (role === 'vendor' || role === 'seller' || portal === 'seller' || portal === 'vendor') {
    const targetParams = new URLSearchParams({ mode: 'signup' });
    if (next) targetParams.set('next', next);
    if (ref) targetParams.set('ref', ref);
    redirect(`/${locale}/vendor?${targetParams.toString()}`);
  }

  const targetParams = new URLSearchParams({ mode: 'signup' });
  if (next) targetParams.set('next', next);
  if (ref) targetParams.set('ref', ref);
  redirect(`/${locale}/login?${targetParams.toString()}`);
}
