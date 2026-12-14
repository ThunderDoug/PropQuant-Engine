/**
 * Calendário de sessões de daily loss ancorado no relógio do firmante.
 *
 * Os motores de simulação trabalham com dias de mesa (buckets diários de P&L);
 * o resetTime/timezone do contrato define em qual relógio local esse dia
 * comercial termina (ex.: FTMO 00:00 Europe/Prague, goat/blue-guardian
 * 17:00 America/New_York). Este helper gera identificadores de sessão coerentes
 * com esse relógio para qualquer instante instantâneo.
 *
 * A sessão de um instante é a fronteira de reset mais recente **≤** instante:
 * - local >= resetTime → sessão começa no reset do dia civil local;
 * - local <  resetTime → o dia civil local ainda pertence ao reset anterior.
 *
 * Nota: re-bucketar séries temporais brutas para o relógio do firmante continua
 * sendo responsabilidade de quem fornece os dados diários (fora do escopo deste
 * módulo); os motores recebem buckets já diários.
 */

export interface SessionClock {
  resetTime: string;
  timezone: string;
}

function parseResetTime(resetTime: string): { hours: number; minutes: number } {
  const [hoursStr, minutesStr] = resetTime.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr ?? 0);
  if (
    !Number.isFinite(hours) ||
    hours < 0 ||
    hours > 23 ||
    !Number.isFinite(minutes) ||
    minutes < 0 ||
    minutes > 59
  ) {
    throw new Error(`Invalid daily-loss reset time "${resetTime}".`);
  }
  return { hours, minutes };
}

/**
 * Retorna o id de sessão (fronteira de reset) que contém o instante `instant`
 * segundo o relógio `resetTime`/`timezone` do contrato.
 *
 * Ex.: buildSessionId('2026-06-15T21:01Z', '17:00', 'America/New_York')
 *      → '2026-06-15T17:00@America/New_York' (17:01 local, pós-reset).
 */
export function buildSessionId(
  instant: Date | number,
  resetTime: string,
  timezone: string
): string {
  const date = typeof instant === 'number' ? new Date(instant) : instant;
  const { hours, minutes } = parseResetTime(resetTime);

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
  } catch {
    throw new Error(`Invalid timezone "${timezone}" for daily-loss session calendar.`);
  }

  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? NaN);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour');
  const minute = get('minute');
  if ([year, month, day, hour, minute].some((value) => !Number.isFinite(value))) {
    throw new Error(`Cannot resolve calendar instant for timezone "${timezone}".`);
  }

  let sessionYear = year;
  let sessionMonth = month;
  let sessionDay = day;
  if (hour * 60 + minute < hours * 60 + minutes) {
    // Ainda antes do reset do dia civil local → a sessão vigente começou
    // no reset do dia civil anterior.
    const previous = new Date(Date.UTC(year, month - 1, day));
    previous.setUTCDate(previous.getUTCDate() - 1);
    sessionYear = previous.getUTCFullYear();
    sessionMonth = previous.getUTCMonth() + 1;
    sessionDay = previous.getUTCDate();
  }

  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${sessionYear}-${pad(sessionMonth)}-${pad(sessionDay)}T${pad(hours)}:${pad(minutes)}@${timezone}`;
}
