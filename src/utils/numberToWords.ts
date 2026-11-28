/**
 * Converts a numerical amount into Indian currency words representation.
 * Follows the Indian numbering system: Crores, Lakhs, Thousands, Hundreds.
 * Example: 241664 -> "Rupees Two Lakh Forty One Thousand Six Hundred and Sixty Four Only"
 */

const UNITS = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen'
];

const TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
];

function convertBelowThousand(n: number): string {
  let str = '';
  if (n >= 100) {
    str += UNITS[Math.floor(n / 100)] + ' Hundred ';
    n %= 100;
  }
  if (n > 0) {
    if (n < 20) {
      str += UNITS[n] + ' ';
    } else {
      str += TENS[Math.floor(n / 10)] + ' ';
      if (n % 10 > 0) {
        str += UNITS[n % 10] + ' ';
      }
    }
  }
  return str.trim();
}

function convertIntegerIndian(rupees: number): string {
  if (rupees === 0) return '';
  let remaining = rupees;
  let words = '';

  const crore = Math.floor(remaining / 10000000);
  remaining %= 10000000;

  const lakh = Math.floor(remaining / 100000);
  remaining %= 100000;

  const thousand = Math.floor(remaining / 1000);
  remaining %= 1000;

  const hundred = remaining;

  if (crore > 0) {
    words += (crore >= 1000 ? convertIntegerIndian(crore) : convertBelowThousand(crore)) + ' Crore ';
  }
  if (lakh > 0) {
    words += convertBelowThousand(lakh) + ' Lakh ';
  }
  if (thousand > 0) {
    words += convertBelowThousand(thousand) + ' Thousand ';
  }
  if (hundred > 0) {
    words += convertBelowThousand(hundred) + ' ';
  }

  return words.trim();
}

export function numberToIndianWords(amount: number): string {
  if (isNaN(amount) || !isFinite(amount)) return '';
  const signPrefix = amount < 0 ? 'Minus ' : '';
  const totalPaise = Math.round((Math.abs(amount) + Number.EPSILON) * 100);
  if (totalPaise === 0) return 'Rupees Zero Only';

  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  const rupeeWords = rupees > 0 ? convertIntegerIndian(rupees) : 'Zero';
  let result = `${signPrefix}Rupees ${rupeeWords}`;

  if (paise > 0) {
    result += ' and ' + convertBelowThousand(paise) + ' Paise';
  }

  result += ' Only';
  return result;
}
