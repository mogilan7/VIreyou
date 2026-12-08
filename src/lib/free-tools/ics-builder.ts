import type { ToolLocale } from './types';

/**
 * DEV-TOOLS-003.1 (R12 + Final Consolidation) — Local RFC 5545 .ics generator.
 * - Works 100% locally without registration.
 * - Prevents past dates/times.
 * - Uses UTC instants (YYYYMMDDTHHMMSSZ) computed from the chosen local date/time so DST
 *   transitions work consistently in Apple Calendar, Google Calendar, and Outlook without VTIMEZONE.
 * - NEVER includes scores, answers, diagnoses, or sensitive medical details.
 */

export interface CalendarReminderInput {
  dateStr: string;   // YYYY-MM-DD in user's local timezone
  timeStr: string;   // HH:mm in user's local timezone
  timeZone: string;  // IANA timezone e.g. 'Europe/Berlin'
  locale: ToolLocale;
  toolUrl?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatUtcStamp(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

export function addDaysLocal(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function isPastReminderDate(dateStr: string, timeStr: string, now: Date = new Date()): boolean {
  const [y, m, day] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(day)) return true;
  const target = new Date(y, m - 1, day, Number.isFinite(hh) ? hh : 0, Number.isFinite(mm) ? mm : 0, 0, 0);
  // Compare at minute granularity so "today" with a future time is valid, while past dates are rejected.
  return target.getTime() < now.getTime() - 60_000;
}

/** Converts a wall-clock YYYY-MM-DD + HH:mm in the given IANA timezone to a UTC Date (DST-safe). */
export function zonedWallClockToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
  const [y, m, day] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const utcGuess = new Date(Date.UTC(y, m - 1, day, hh || 0, mm || 0, 0));

  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = Object.fromEntries(dtf.formatToParts(utcGuess).map((p) => [p.type, p.value]));
    const asTzUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour === '24' ? '0' : parts.hour),
      Number(parts.minute),
      Number(parts.second)
    );
    const offsetMs = asTzUtc - utcGuess.getTime();
    return new Date(utcGuess.getTime() - offsetMs);
  } catch {
    // Fallback to browser local timezone if IANA zone is unavailable
    return new Date(y, m - 1, day, hh || 0, mm || 0, 0);
  }
}

export function buildReminderIcs(input: CalendarReminderInput, now: Date = new Date()): string {
  if (isPastReminderDate(input.dateStr, input.timeStr, now)) {
    throw new Error('PAST_REMINDER_DATE');
  }

  const tz = (input.timeZone || 'UTC').replace(/[\r\n;]/g, '');
  const startUtc = zonedWallClockToUtc(input.dateStr, input.timeStr, tz);
  const endUtc = new Date(startUtc.getTime() + 15 * 60_000);

  const ru = input.locale === 'ru';
  const summary = ru ? 'VIReYou — повторное измерение' : 'VIReYou — repeat self-check';
  const cleanUrl = input.toolUrl ? input.toolUrl.split('?')[0].split('#')[0] : '';
  const description = ru
    ? 'Запланированное вами повторное самонаблюдение на портале VIReYou. Персональные баллы и ответы не сохраняются в календаре.'
    : 'Your scheduled repeat self-observation on VIReYou. No personal scores or answers are stored in the calendar.';
  const uid = `vireyou-reminder-${input.dateStr.replace(/-/g, '')}-${input.timeStr.replace(/:/g, '')}@vireyou.com`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VIReYou//Free Scientific Tools//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-TIMEZONE:${tz}`,
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatUtcStamp(now)}`,
    `DTSTART:${formatUtcStamp(startUtc)}`,
    `DTEND:${formatUtcStamp(endUtc)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}${cleanUrl ? `\\n${cleanUrl}` : ''}`,
    ...(cleanUrl ? [`URL:${cleanUrl}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'TRIGGER:-PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.join('\r\n')}\r\n`;
}
