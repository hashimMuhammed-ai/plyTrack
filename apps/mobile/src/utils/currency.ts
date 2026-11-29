export interface FormatINROptions {
  /** Force showing 2 decimal places (default: auto, shows decimals only when non-integer). */
  showDecimals?: boolean;
  /** Prefix with the ₹ symbol (default: true). */
  showSymbol?: boolean;
}

/**
 * Formats a number or numeric string using Indian digit grouping (e.g. ₹1,00,000).
 */
export function formatINR(
  value: number | string | null | undefined,
  options: FormatINROptions = {}
): string {
  const { showDecimals, showSymbol = true } = options;

  const parsed = typeof value === 'string' ? Number(value.replace(/,/g, '').trim()) : Number(value);
  const amount = Number.isFinite(parsed) ? parsed : 0;

  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);

  const hasFraction = Math.round(absAmount * 100) % 100 !== 0;
  const includeDecimals = showDecimals ?? hasFraction;

  const fixed = includeDecimals ? absAmount.toFixed(2) : Math.round(absAmount).toString();
  const [integerPart, decimalPart] = fixed.split('.');

  const groupedInteger = groupIndianDigits(integerPart);
  const formattedNumber = decimalPart ? `${groupedInteger}.${decimalPart}` : groupedInteger;
  const symbol = showSymbol ? '₹' : '';

  return `${isNegative ? '-' : ''}${symbol}${formattedNumber}`;
}

function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}
