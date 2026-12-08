import type { ToolLocale } from './types';

/**
 * DEV-TOOLS-003.1 (R12) — Local RFC 5545 .ics calendar file generator.
 * - Works 100% locally in the browser without registration.
 * - NEVER includes scores, answers, diagnoses, or sensitive medical details.
 * - Compatible with Apple Calendar (iOS/iPadOS/macOS), Google Calendar, and Outlook.
 */

export interface CalendarReminderInput {
  dateStr: string;   // YYYY-MM-DD in user's local timezone
  timeStr: string;   // HH:mm in user's local timezone
  timeZone: string;  // IANA timezone e.g. 'Asia/Almaty' or 'Europe/Moscow'
  locale: ToolLocale;
  toolUrl?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUtcStamp(d: Date): string {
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

export function buildReminderIcs(input: CalendarReminderInput, now: Date = new Date()): string {
  const [y, m, day] = input.dateStr.split('-').map(Number);
  const [hh, mm] = input.timeStr.split(':').map(Number);
  const safeY = Number.isFinite(y) ? y : now.getFullYear();
  const safeM = Number.isFinite(m) ? m : now.getMonth() + 1;
  const safeD = Number.isFinite(day) ? day : now.getDate();
  const safeH = Number.isFinite(hh) ? hh : 10;
  const safeMin = Number.isFinite(mm) ? mm : 0;

  // Floating local time + TZID comment/property so iOS, macOS & Google Calendar place it at the exact chosen wall-clock time.
  const dtStart = `${safeY}${pad2(safeM)}${pad2(safeD)}T${pad2(safeH)}${pad2(safeMin)}00`;
  const endDate = new Date(safeY, safeM - 1, safeD, safeH, safeMin + 15);
  const dtEnd = `${endDate.getFullYear()}${pad2(endDate.getMonth() + 1)}${pad2(endDate.getDate())}T${pad2(endDate.getHours())}${pad2(endDate.getMinutes())}00`;

  const ru = input.locale === 'ru';
  const summary = ru ? 'VIReYou — повторное измерение' : 'VIReYou — repeat self-check';
  const description = ru
    ? 'Запланированное вами повторное самонаблюдение на портале VIReYou. Персональные баллы и ответы не сохраняются в календаре.'
    : 'Your scheduled repeat self-observation on VIReYou. No personal scores or answers are stored in the calendar.';
  const tz = (input.timeZone || 'UTC').replace(/[\r\n;]/g, '');
  const uid = `vireyou-reminder-${safeY}${pad2(safeM)}${pad2(safeD)}-${safeH}${safeMin}@vireyou.com`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VIReYou//Free Scientific Tools//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatUtcStamp(now)}`,
    `DTSTART;TZID=${tz}:${dtStart}`,
    `DTEND;TZID=${tz}:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}${input.toolUrl ? `\\n${input.toolUrl.split('?')[0]}` : ''}`,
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

