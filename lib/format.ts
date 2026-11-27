export const money = (
    value: number, 
    currency = 'INR') => new Intl.NumberFormat(
        'en-IN',{
            style:'currency',currency,maximumFractionDigits:0
        }).
        format(value || 0);
export const shortDate = (
    value: string) => new Date(
        value+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});

// Returns the current date in the user's local timezone.
export function getLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

