import { OrderConfirmClient } from '@/components/orders/OrderConfirmClient';

export default async function OrderConfirmPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <OrderConfirmClient token={token} />;
}
