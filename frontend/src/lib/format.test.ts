import { describe, it, expect } from 'vitest';
import { timeAgo, clockTime, statusLabel, headerDate } from './format';

describe('format helpers', () => {
  const now = Date.parse('2026-12-01T10:24:00Z');

  it('formats relative alert times', () => {
    expect(timeAgo('2026-12-01T10:14:00Z', now)).toBe('10 min ago');
    expect(timeAgo('2026-12-01T08:24:00Z', now)).toBe('2 h ago');
    expect(timeAgo('2026-11-30T22:00:00Z', now)).toBe('12 h ago');
    expect(timeAgo('2026-11-30T08:00:00Z', now)).toBe('Yesterday');
    expect(timeAgo('2026-11-20T10:00:00Z', now)).toBe('11 d ago');
    expect(timeAgo('2026-12-01T10:23:50Z', now)).toBe('just now');
  });

  it('handles empty input', () => {
    expect(timeAgo(null)).toBe('');
    expect(clockTime(undefined)).toBe('—');
  });

  it('maps status codes to readable labels', () => {
    expect(statusLabel('IN_FLIGHT')).toBe('In Flight');
    expect(statusLabel('REQUESTED')).toBe('Requested');
    expect(statusLabel('SOMETHING_NEW')).toBe('Something new');
  });

  it('formats the header date', () => {
    expect(headerDate(new Date('2026-12-01T10:24:00Z'))).toMatch(/2026/);
  });
});
