'use client';

import { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { addDaysLocal, buildReminderIcs, isPastReminderDate } from '@/lib/free-tools/ics-builder';
import { trackFreeToolsEvent } from '@/lib/free-tools/analytics';
import type { ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-003.1 (R12) — Local .ics calendar reminder scheduler (no registration required).
 * - Quick intervals: 7, 14, 30 days + custom date + time + detected timezone.
 * - Never includes scores, answers, diagnoses, or medical details in the calendar event.
 */
export default function CalendarReminderCard({
  toolId,
  instrumentVersion,
  isSynthetic,
  locale,
}: {
  toolId: string;
  instrumentVersion: string;
  isSynthetic: boolean;
  locale: ToolLocale;
}) {
  const ru = locale === 'ru';
  const todayStr = addDaysLocal(new Date(), 0);
  const [preset, setPreset] = useState<'7' | '14' | '30' | 'custom'>('14');
  const [dateStr, setDateStr] = useState(() => addDaysLocal(new Date(), 14));
  const [timeStr, setTimeStr] = useState('10:00');
  const [timeZone, setTimeZone] = useState('UTC');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) setTimeZone(tz);
    } catch {
      setTimeZone('UTC');
    }
  }, []);

  const selectPreset = (days: 7 | 14 | 30) => {
    setPreset(String(days) as '7' | '14' | '30');
    setDateStr(addDaysLocal(new Date(), days));
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const downloadIcs = () => {
    if (isPastReminderDate(dateStr, timeStr)) {
      setStatusMsg(null);
      setErrorMsg(
        ru
          ? 'Выберите дату и время в будущем (прошедшая дата недоступна).'
          : 'Please choose a future date and time (past dates are not allowed).'
      );
      return;
    }

    const toolUrl = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
    const ics = buildReminderIcs({ dateStr, timeStr, timeZone, locale, toolUrl });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vireyou-reminder-${dateStr}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    trackFreeToolsEvent('tool_reminder_set', { toolId, instrumentVersion, isSynthetic, locale });
    setErrorMsg(null);
    setStatusMsg(
      ru
        ? `Файл напоминания для календаря на ${dateStr} ${timeStr} (${timeZone}) скачан. Откройте его, чтобы добавить событие в Apple Calendar, Google Calendar или Outlook.`
        : `Calendar reminder file for ${dateStr} ${timeStr} (${timeZone}) downloaded. Open it to add the event to Apple Calendar, Google Calendar, or Outlook.`
    );
  };

  return (
    <div
      className="rounded-2xl border border-slate-200 bg-brand-bg p-4 space-y-3"
      data-testid="calendar-reminder"
    >
      <div className="flex items-center gap-2">
        <Calendar className="w-4 h-4 text-[#1B3B2B]" />
        <h4 className="text-sm font-bold text-slate-900">
          {ru ? 'Напоминание о повторном измерении' : 'Schedule a repeat check'}
        </h4>
      </div>
      <p className="text-xs text-slate-600">
        {ru
          ? 'Выберите удобную дату (пользовательское планирование, не медицинская рекомендация). В календарь не передаются баллы и ответы.'
          : 'Pick a convenient date (user scheduling only, not a medical recommendation). No scores or answers are added to your calendar.'}
      </p>

      <div className="flex flex-wrap gap-2">
        {([7, 14, 30] as const).map((d) => (
          <button
            key={d}
            type="button"
            data-testid={`reminder-${d}`}
            onClick={() => selectPreset(d)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold ${
              preset === String(d)
                ? 'bg-[#1B3B2B] text-white border-[#1B3B2B]'
                : 'bg-white text-slate-800 border-slate-300'
            }`}
          >
            {ru ? `Через ${d} дней` : `In ${d} days`}
          </button>
        ))}
        <button
          type="button"
          data-testid="reminder-custom"
          onClick={() => setPreset('custom')}
          className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold ${
            preset === 'custom'
              ? 'bg-[#1B3B2B] text-white border-[#1B3B2B]'
              : 'bg-white text-slate-800 border-slate-300'
          }`}
        >
          {ru ? 'Другая дата' : 'Custom date'}
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1" htmlFor="rem-date">
            {ru ? 'Дата' : 'Date'}
          </label>
          <input
            id="rem-date"
            data-testid="reminder-date"
            type="date"
            min={todayStr}
            value={dateStr}
            onChange={(e) => {
              setPreset('custom');
              setDateStr(e.target.value);
              setErrorMsg(null);
            }}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-slate-900"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1" htmlFor="rem-time">
            {ru ? 'Время' : 'Time'}
          </label>
          <input
            id="rem-time"
            data-testid="reminder-time"
            type="time"
            value={timeStr}
            onChange={(e) => setTimeStr(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-slate-900"
          />
        </div>
        <span className="text-[11px] text-slate-500 pb-2">
          {ru ? 'Часовой пояс' : 'Timezone'}: {timeZone}
        </span>
        <button
          type="button"
          data-testid="reminder-download"
          onClick={downloadIcs}
          className="min-h-[40px] px-4 rounded-xl bg-[#1B3B2B] text-white font-semibold ml-auto"
        >
          {ru ? 'Добавить в календарь' : 'Add to calendar'}
        </button>
      </div>
      {errorMsg && (
        <p className="text-xs text-red-700 font-medium" role="alert" data-testid="reminder-error">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p className="text-xs text-emerald-800 font-medium" role="status" data-testid="reminder-status">
          {statusMsg}
        </p>
      )}
    </div>
  );
}

