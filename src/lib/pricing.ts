export type DiscountType = 'none' | 'percentage' | 'fixed';

export interface PricingInput {
  basePrice: number;
  discountType?: DiscountType;
  discountValue?: number;
  gstEnabled?: boolean;
  gstRate?: number;
  gstInclusive?: boolean;
}

export interface PricingBreakdown {
  basePrice: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  taxableAmount: number;
  gstEnabled: boolean;
  gstRate: number;
  gstInclusive: boolean;
  gstAmount: number;
  finalAmount: number;
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculatePricingBreakdown(input: PricingInput): PricingBreakdown {
  const basePrice = roundCurrency(Math.max(0, Number(input.basePrice) || 0));
  const discountType: DiscountType = input.discountType || 'none';
  const rawDiscountValue = Math.max(0, Number(input.discountValue) || 0);

  let discountAmount = 0;
  let normalizedDiscountValue = 0;
  if (discountType === 'percentage' && rawDiscountValue > 0) {
    normalizedDiscountValue = Math.min(100, rawDiscountValue);
    discountAmount = roundCurrency(Math.min(basePrice, (basePrice * normalizedDiscountValue) / 100));
  } else if (discountType === 'fixed' && rawDiscountValue > 0) {
    normalizedDiscountValue = rawDiscountValue;
    discountAmount = roundCurrency(Math.min(basePrice, rawDiscountValue));
  }

  const afterDiscount = roundCurrency(Math.max(0, basePrice - discountAmount));
  const gstEnabled = Boolean(input.gstEnabled);
  const gstRate = gstEnabled ? Math.max(0, Math.min(100, Number(input.gstRate) || 0)) : 0;
  const gstInclusive = Boolean(input.gstInclusive);

  let taxableAmount = afterDiscount;
  let gstAmount = 0;
  let finalAmount = afterDiscount;

  if (gstEnabled && gstRate > 0) {
    if (gstInclusive) {
      taxableAmount = roundCurrency(afterDiscount / (1 + gstRate / 100));
      gstAmount = roundCurrency(afterDiscount - taxableAmount);
      finalAmount = afterDiscount;
    } else {
      taxableAmount = afterDiscount;
      gstAmount = roundCurrency((taxableAmount * gstRate) / 100);
      finalAmount = roundCurrency(taxableAmount + gstAmount);
    }
  }

  return {
    basePrice,
    discountType,
    discountValue: normalizedDiscountValue,
    discountAmount,
    taxableAmount,
    gstEnabled,
    gstRate,
    gstInclusive,
    gstAmount,
    finalAmount,
  };
}

export function getPlanDisplayPrice(
  basePrice: number,
  gstConfig: {
    gstEnabled?: boolean;
    gstRate?: number;
    gstInclusive?: boolean;
    showPriceWithGst?: boolean;
  }
): { amount: number; subtitle: string; taxNote: string } {
  const price = roundCurrency(Math.max(0, Number(basePrice) || 0));
  const gstEnabled = Boolean(gstConfig.gstEnabled);
  const gstRate = Number(gstConfig.gstRate) || 0;
  const gstInclusive = Boolean(gstConfig.gstInclusive);
  const showWithGst = gstConfig.showPriceWithGst !== false;

  if (!gstEnabled || gstRate <= 0) {
    return {
      amount: price,
      subtitle: 'No GST applicable',
      taxNote: '',
    };
  }

  const breakdown = calculatePricingBreakdown({
    basePrice: price,
    gstEnabled,
    gstRate,
    gstInclusive,
  });

  if (showWithGst) {
    return {
      amount: breakdown.finalAmount,
      subtitle: `Incl. ${gstRate}% GST (₹${breakdown.gstAmount.toFixed(2)})`,
      taxNote: gstInclusive
        ? `Base ₹${breakdown.taxableAmount.toFixed(2)} + ${gstRate}% GST`
        : `₹${price.toFixed(2)} + ${gstRate}% GST`,
    };
  }

  return {
    amount: breakdown.taxableAmount,
    subtitle: `+ ${gstRate}% GST extra`,
    taxNote: `Final ₹${breakdown.finalAmount.toFixed(2)} incl. GST`,
  };
}

export function isOfferActiveForPlan(
  offer: {
    status: 'active' | 'inactive';
    startDate: string;
    endDate: string;
    applicablePlanIds?: string[];
  },
  planId?: string,
  todayYmd: string = new Date().toISOString().split('T')[0]
): boolean {
  if (offer.status !== 'active') return false;
  if (offer.startDate && todayYmd < offer.startDate) return false;
  if (offer.endDate && todayYmd > offer.endDate) return false;
  const targets = offer.applicablePlanIds || [];
  if (targets.length === 0 || targets.includes('all')) return true;
  if (!planId) return false;
  return targets.includes(planId);
}

export function formatInr(amount: number, showDecimals: boolean = false): string {
  const num = Number(amount) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 2,
  })}`;
}
