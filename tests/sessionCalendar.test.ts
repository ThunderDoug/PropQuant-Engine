import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSessionId } from '../src/utils/sessionCalendar.ts';

test('reset 00:00 Europe/Prague: instantes antes da meia-noite local pertencem ao reset anterior', () => {
  // 2026-12-31T22:30Z = 23:30 local (CET, UTC+1) → pós-reset 00:00 do próprio dia → sessão 2026-12-31.
  // (Com reset às 00:00 a sessão equivale ao dia civil — o ramo 'antes do reset'
  // só se aplica a resets diurnos, coberto pelo teste de 17:00 abaixo.)
  assert.equal(
    buildSessionId(Date.UTC(2026, 11, 31, 22, 30), '00:00', 'Europe/Prague'),
    '2026-12-31T00:00@Europe/Prague'
  );
  // 2026-12-31T23:30Z = 00:30 local (2027-01-01) → pós-reset → sessão 2027-01-01.
  assert.equal(
    buildSessionId(Date.UTC(2026, 11, 31, 23, 30), '00:00', 'Europe/Prague'),
    '2027-01-01T00:00@Europe/Prague'
  );
});

test('reset 17:00 America/New_York (goat/blue-guardian): fronteira exata no relógio ET', () => {
  // 2026-06-15T20:59Z = 16:59 EDT → antes do reset → sessão iniciada em 2026-06-14T17:00.
  assert.equal(
    buildSessionId(Date.UTC(2026, 5, 15, 20, 59), '17:00', 'America/New_York'),
    '2026-06-14T17:00@America/New_York'
  );
  // 2026-06-15T21:01Z = 17:01 EDT → pós-reset → sessão 2026-06-15T17:00.
  assert.equal(
    buildSessionId(Date.UTC(2026, 5, 15, 21, 1), '17:00', 'America/New_York'),
    '2026-06-15T17:00@America/New_York'
  );
});

test('instantes dentro da mesma janela compartilham a sessão; o reset a divide', () => {
  const beforeReset = buildSessionId(Date.UTC(2026, 5, 15, 18, 0), '17:00', 'America/New_York'); // 14:00 ET
  const alsoBeforeReset = buildSessionId(Date.UTC(2026, 5, 15, 20, 0), '17:00', 'America/New_York'); // 16:00 ET
  const afterReset = buildSessionId(Date.UTC(2026, 5, 15, 21, 30), '17:00', 'America/New_York'); // 17:30 ET
  assert.equal(beforeReset, alsoBeforeReset);
  assert.notEqual(beforeReset, afterReset);
});

test('reset exato pertence à nova sessão', () => {
  // 17:00 ET exato = início da nova sessão.
  assert.equal(
    buildSessionId(Date.UTC(2026, 5, 15, 21, 0), '17:00', 'America/New_York'),
    '2026-06-15T17:00@America/New_York'
  );
});

test('invalid reset time and timezone are rejected', () => {
  assert.throws(() => buildSessionId(Date.UTC(2026, 5, 15), '25:00', 'America/New_York'), /Invalid daily-loss reset time/);
  assert.throws(() => buildSessionId(Date.UTC(2026, 5, 15), '17:00', 'Not/AZone'), /Invalid timezone/);
});
