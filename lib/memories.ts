export function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

export function nextMonth(month: string) {
  const [year, number] = month.split('-').map(Number);
  return number === 12 ? `${year + 1}-01-01` : `${year}-${String(number + 1).padStart(2, '0')}-01`;
}

export function monthLabel(month: string) {
  return new Date(`${monthStart(month)}T12:00:00`)
    .toLocaleDateString([], { month: 'long', year: 'numeric' })
    .toLowerCase();
}

export function calendarDays(month: string): (string | null)[] {
  const [year, number] = month.split('-').map(Number);
  const firstWeekday = new Date(year, number - 1, 1, 12).getDay();
  const dayCount = new Date(year, number, 0, 12).getDate();
  const days: (string | null)[] = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= dayCount; day += 1) {
    days.push(`${month.slice(0, 7)}-${String(day).padStart(2, '0')}`);
  }
  while (days.length % 7) days.push(null);
  return days;
}
