const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const WEEKDAY_CHIPS: { day: number; short: string; letter: string }[] = [
  { day: 0, short: 'Sun', letter: 'S' },
  { day: 1, short: 'Mon', letter: 'M' },
  { day: 2, short: 'Tue', letter: 'T' },
  { day: 3, short: 'Wed', letter: 'W' },
  { day: 4, short: 'Thu', letter: 'T' },
  { day: 5, short: 'Fri', letter: 'F' },
  { day: 6, short: 'Sat', letter: 'S' },
];

export function normalizeRepeatDays(days: number[]): number[] {
  const unique = new Set<number>();
  for (const d of days) {
    if (Number.isInteger(d) && d >= 0 && d <= 6) {
      unique.add(d);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function computeNextAlarmTimestamp(
  hour: number,
  minute: number,
  repeatDays: number[],
  nowMs = Date.now()
): number {
  const normalized = normalizeRepeatDays(repeatDays);
  const nowDate = new Date(nowMs);

  if (normalized.length === 0) {
    const candidate = new Date(nowDate);
    candidate.setHours(hour, minute, 0, 0);
    if (candidate.getTime() <= nowMs) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.getTime();
  }

  const allowed = new Set(normalized);
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(nowDate);
    candidate.setDate(nowDate.getDate() + offset);
    candidate.setHours(hour, minute, 0, 0);
    if (allowed.has(candidate.getDay()) && candidate.getTime() > nowMs) {
      return candidate.getTime();
    }
  }

  // Fallback (unreachable with valid days 0..6)
  const fallback = new Date(nowDate);
  fallback.setDate(nowDate.getDate() + 1);
  fallback.setHours(hour, minute, 0, 0);
  return fallback.getTime();
}

export function formatAlarmTimeParts(
  hour: number,
  minute: number
): { time: string; period: string; full: string } {
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const mm = String(minute).padStart(2, '0');
  const time = `${h12}:${mm}`;
  return { time, period, full: `${time} ${period}` };
}

export function formatRepeatDaysSummary(repeatDays: number[]): string {
  const days = normalizeRepeatDays(repeatDays);
  if (days.length === 0) return 'Once';
  if (days.length === 7) return 'Every day';
  if (
    days.length === 5 &&
    days[0] === 1 &&
    days[1] === 2 &&
    days[2] === 3 &&
    days[3] === 4 &&
    days[4] === 5
  ) {
    return 'Weekdays';
  }
  if (days.length === 2 && days[0] === 0 && days[1] === 6) {
    return 'Weekends';
  }
  return days.map((d) => SHORT_WEEKDAYS[d]).join(', ');
}

export function formatCountdownToAlarm(
  targetMs: number | null,
  nowMs = Date.now()
): string {
  if (targetMs === null) return '';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'Ringing now';

  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 1) return 'in less than 1m';

  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) {
    return `in ${days}d ${hours}h`;
  }
  if (hours > 0) {
    return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
  }
  return `in ${mins}m`;
}
