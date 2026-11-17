/**
 * US date / 12-hour time parsing helpers.
 *
 * Accepts:
 *   Dates: M/D/YYYY, MM/DD/YYYY, M/D/YY
 *   Times: h:MM AM/PM, h:MM am/pm, H:MM (24h fallback)
 */

function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`;
}

export function parseUsDate(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // MM/DD/YYYY, M/D/YYYY, M/D/YY
  const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!match) return null;

  let month = parseInt(match[1], 10);
  let day = parseInt(match[2], 10);
  let year = parseInt(match[3], 10);

  if (isNaN(month) || isNaN(day) || isNaN(year)) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;

  const currentCentury = Math.floor(new Date().getFullYear() / 100) * 100;
  if (year < 100) {
    year = currentCentury + year;
    // If the resulting year is more than 50 years in the future, assume previous century
    if (year > new Date().getFullYear() + 50) {
      year -= 100;
    }
  }

  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }

  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseUsTime(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 12-hour with am/pm
  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$/);
  if (match12) {
    let hour = parseInt(match12[1], 10);
    const minute = parseInt(match12[2], 10);
    const meridian = match12[3].toLowerCase();

    if (isNaN(hour) || isNaN(minute)) return null;
    if (hour < 1 || hour > 12) return null;
    if (minute < 0 || minute > 59) return null;

    if (meridian === 'pm' && hour !== 12) hour += 12;
    if (meridian === 'am' && hour === 12) hour = 0;

    return `${pad(hour)}:${pad(minute)}`;
  }

  // 24-hour fallback H:MM or HH:MM
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const hour = parseInt(match24[1], 10);
    const minute = parseInt(match24[2], 10);
    if (isNaN(hour) || isNaN(minute)) return null;
    if (hour < 0 || hour > 23) return null;
    if (minute < 0 || minute > 59) return null;
    return `${pad(hour)}:${pad(minute)}`;
  }

  return null;
}

export function formatDateUs(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

export function formatTime12(isoTime: string): string {
  const [h, m] = isoTime.split(':');
  const hour = parseInt(h || '0', 10);
  const minute = parseInt(m || '0', 10);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${pad(minute)} ${ampm}`;
}
