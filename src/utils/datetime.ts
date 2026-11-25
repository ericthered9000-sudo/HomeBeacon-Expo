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

/**
 * vc31: typed input masks for date/time fields (US 12-hour convention).
 * Date: digits only -> MM/DD/YYYY (e.g. 11292026 -> 11/29/2026)
 * Time: digits only -> HH:MM padded (e.g. 645 -> 06:45, 1250 -> 12:50)
 *
 * vc33 (tessa-021 F2): 4-digit entries starting with 10/11/12 mean
 * hour:first-two (1000 -> 10:00, 1045 -> 10:45, 1234 -> 12:34). The 3-digit
 * intermediate then renders '10:0' (4 chars), which also leaves room under
 * the field's maxLength=5 so the 4th digit lands — before, '100' completed
 * to a full '01:00' (5 chars) and the trailing keystroke was dropped.
 */
export function maskUsDateInput(input: string): string {
  const digits = input.replace(/\D/g, '').slice(0, 8);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function maskUsTimeInput(input: string): string {
  const digits = input.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return digits;
  // vc33 (tessa-021 F2): leading 10/11/12 -> the first two digits ARE the
  // hour (1000 -> '10:00', 1045 -> '10:45'). The 2-char-hour mask keeps the
  // 3-digit intermediate under maxLength=5 so the 4th keystroke registers.
  if (digits.startsWith('10') || digits.startsWith('11') || digits.startsWith('12')) {
    return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  }
  // vc34 (tessa-022 D2): a 3-digit entry with a leading 0 (090) means the
  // first two digits ARE the padded hour — render the 4-char intermediate
  // '09:0' so the 4th keystroke lands under maxLength=5 ('0900' -> '09:00').
  // Before, hour='0'/minute='90' composed a complete invalid '00:90' (5 chars)
  // that maxed the field and swallowed subsequent typing.
  if (digits.length === 3 && digits.startsWith('0')) {
    return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  }
  // remaining 3-4 digits: last two are minutes, the rest is the hour (padded)
  const hour = digits.slice(0, digits.length - 2);
  const minute = digits.slice(digits.length - 2);
  return `${hour.padStart(2, '0')}:${minute}`;
}

/**
 * Parse a masked HH:MM entry as 12-hour time (1-12).
 * Returns null when incomplete or out of range.
 */
export function maskedTimeParts(masked: string): { hour12: number; minute: number } | null {
  const match = masked.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour12 = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  if (hour12 < 1 || hour12 > 12 || minute > 59) return null;
  return { hour12, minute };
}

/** Combine 12-hour parts + meridian into 24h HH:MM (AM 12 -> 00, PM 12 -> 12). */
export function hour12To24(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  let hour = hour12 % 12;
  if (period === 'PM') hour += 12;
  return `${pad(hour)}:${pad(minute)}`;
}
