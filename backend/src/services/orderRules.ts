export type PricedLine = {
  priceMinor: number;
  compareAtMinor?: number | null;
  quantity: number;
  taxRateBps?: number | null;
};

const INT_MAX = 2_147_483_647;

export function calculateTotals<T extends PricedLine>(lines: T[], deliveryFee: number, freeDeliveryThreshold: number, defaultTaxRateBps: number) {
  let subtotalMinor = 0;
  let discountMinor = 0;
  let taxMinor = 0;
  const enrichedLines = lines.map((line) => {
    const unitCompareMinor = Math.max(line.priceMinor, line.compareAtMinor ?? line.priceMinor);
    const lineTotalMinor = line.priceMinor * line.quantity;
    const taxRateBps = line.taxRateBps ?? defaultTaxRateBps;
    const lineTaxMinor = Math.round(lineTotalMinor * taxRateBps / 10_000);
    subtotalMinor += lineTotalMinor;
    discountMinor += (unitCompareMinor - line.priceMinor) * line.quantity;
    taxMinor += lineTaxMinor;
    return { ...line, unitCompareMinor, lineTotalMinor, taxRateBps, taxMinor: lineTaxMinor };
  });
  const deliveryFeeMinor = subtotalMinor >= freeDeliveryThreshold ? 0 : deliveryFee;
  const totalMinor = subtotalMinor + taxMinor + deliveryFeeMinor;
  if ([subtotalMinor, discountMinor, taxMinor, deliveryFeeMinor, totalMinor].some((value) => !Number.isSafeInteger(value) || value < 0 || value > INT_MAX)) {
    throw new RangeError('Order total exceeds supported amount.');
  }
  return { items: enrichedLines, subtotalMinor, discountMinor, taxMinor, deliveryFeeMinor, totalMinor };
}

const statusSequence = ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;
export type TrackedOrderStatus = typeof statusSequence[number] | 'CANCELLED';

export function nextDeliveryStatus(current: TrackedOrderStatus): TrackedOrderStatus | undefined {
  const index = statusSequence.indexOf(current as typeof statusSequence[number]);
  return index >= 0 ? statusSequence[index + 1] : undefined;
}
