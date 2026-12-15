import { Pill } from '@/components/ui';
import { useT } from '@/state/prefs';
import type { OrderStatus } from '@/state/types';

const tone = { processing: 'info', shipped: 'warning', delivered: 'success' } as const;

export function OrderStatusPill({ status, testID }: { status: OrderStatus; testID?: string }) {
  const t = useT();
  return <Pill testID={testID} tone={tone[status]} label={t(`orders.status.${status}`)} />;
}
