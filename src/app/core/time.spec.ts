import { reservation } from '../testing/helpers';
import {
  describeSlot,
  effectiveStatus,
  formatCountdown,
  isIsoDate,
  isoDate,
  remainingSeconds,
  slotLabel,
  timeOfDay,
  tomorrow,
} from './time';

const NOON = Date.parse('2030-06-14T12:00:00Z');

describe('time helpers', () => {
  it('formats the UTC calendar day', () => {
    expect(isoDate(Date.parse('2030-06-14T23:59:59Z'))).toBe('2030-06-14');
  });

  it('returns tomorrow in UTC', () => {
    expect(tomorrow(NOON)).toBe('2030-06-15');
  });

  it('rolls tomorrow over a month end', () => {
    expect(tomorrow(Date.parse('2030-06-30T10:00:00Z'))).toBe('2030-07-01');
  });

  it('accepts a well-formed date', () => {
    expect(isIsoDate('2030-06-15')).toBe(true);
  });

  it('rejects empty and malformed dates', () => {
    expect(isIsoDate('')).toBe(false);
    expect(isIsoDate('15/06/2030')).toBe(false);
    expect(isIsoDate('2030-13-45')).toBe(false);
  });

  it('reads the time of day from a timestamp', () => {
    expect(timeOfDay('2030-06-15T09:00:00Z')).toBe('09:00');
  });

  it('labels a slot in UTC', () => {
    expect(slotLabel({ start: '2030-06-15T09:00:00Z', end: '2030-06-15T10:00:00Z' })).toBe('09:00 to 10:00 UTC');
  });

  it('describes a reservation slot with its date', () => {
    expect(describeSlot(reservation())).toBe('2030-06-15 09:00 to 10:00 UTC');
  });

  it('keeps a hold held before its expiry', () => {
    expect(effectiveStatus(reservation(), NOON)).toBe('held');
  });

  it('treats a hold as expired exactly at held_until', () => {
    const held = reservation({ held_until: '2030-06-14T12:10:00Z' });

    expect(effectiveStatus(held, Date.parse('2030-06-14T12:10:00Z'))).toBe('expired');
    expect(effectiveStatus(held, Date.parse('2030-06-14T12:09:59Z'))).toBe('held');
  });

  it('leaves a confirmed reservation confirmed', () => {
    expect(effectiveStatus(reservation({ status: 'confirmed', held_until: null }), NOON)).toBe('confirmed');
  });

  it('leaves a cancelled reservation cancelled', () => {
    expect(effectiveStatus(reservation({ status: 'cancelled', held_until: null }), NOON)).toBe('cancelled');
  });

  it('counts the seconds left on a hold', () => {
    expect(remainingSeconds(reservation(), NOON)).toBe(600);
  });

  it('rounds a partial second up so the display never shows zero early', () => {
    expect(remainingSeconds(reservation(), Date.parse('2030-06-14T12:09:59.500Z'))).toBe(1);
  });

  it('reports zero seconds for an expired hold', () => {
    expect(remainingSeconds(reservation(), Date.parse('2030-06-14T12:11:00Z'))).toBe(0);
  });

  it('reports zero seconds for a confirmed reservation', () => {
    expect(remainingSeconds(reservation({ status: 'confirmed', held_until: null }), NOON)).toBe(0);
  });

  it('formats a countdown with minutes and padded seconds', () => {
    expect(formatCountdown(600)).toBe('10:00');
    expect(formatCountdown(65)).toBe('1:05');
    expect(formatCountdown(0)).toBe('0:00');
  });
});
