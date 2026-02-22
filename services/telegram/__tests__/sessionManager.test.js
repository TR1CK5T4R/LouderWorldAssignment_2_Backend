/**
 * services/telegram/__tests__/sessionManager.test.js
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockQuery = jest.fn();
jest.unstable_mockModule('../../../db/client.js', () => ({ query: mockQuery }));

const { getOrCreateSession, getSessionByTelegramId, clearSessionCache } =
  await import('../sessionManager.js');

const TELEGRAM_ID   = 123456789;
const INTERNAL_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const USER_INFO     = { username: 'testuser', first_name: 'Alice' };

describe('getOrCreateSession()', () => {
  beforeEach(() => { mockQuery.mockReset(); clearSessionCache(); });

  it('returns internal UUID from DB on first visit', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ internal_uuid: INTERNAL_UUID }] });
    const uuid = await getOrCreateSession(TELEGRAM_ID, USER_INFO);
    expect(uuid).toBe(INTERNAL_UUID);
    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO telegram_sessions/i);
    expect(sql).toMatch(/ON CONFLICT.*DO UPDATE/is);
    expect(params[0]).toBe(TELEGRAM_ID);
  });

  it('returns same UUID on repeated calls (cache hit)', async () => {
    mockQuery.mockResolvedValue({ rows: [{ internal_uuid: INTERNAL_UUID }] });
    const uuid1 = await getOrCreateSession(TELEGRAM_ID, USER_INFO);
    const uuid2 = await getOrCreateSession(TELEGRAM_ID, USER_INFO);
    expect(uuid1).toBe(uuid2);
    const mainCalls = mockQuery.mock.calls.filter(([sql]) => sql.includes('INSERT INTO telegram_sessions'));
    expect(mainCalls).toHaveLength(1);
  });

  it('stores username and first_name from userInfo', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ internal_uuid: INTERNAL_UUID }] });
    await getOrCreateSession(TELEGRAM_ID, { username: 'johndoe', first_name: 'John' });
    const [, params] = mockQuery.mock.calls[0];
    expect(params).toContain('johndoe');
    expect(params).toContain('John');
  });

  it('handles missing userInfo gracefully (null username/first_name)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ internal_uuid: INTERNAL_UUID }] });
    const uuid = await getOrCreateSession(TELEGRAM_ID);
    expect(uuid).toBe(INTERNAL_UUID);
    const [, params] = mockQuery.mock.calls[0];
    expect(params[1]).toBeNull();
    expect(params[2]).toBeNull();
  });

  it('re-throws database errors', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB connection refused'));
    await expect(getOrCreateSession(TELEGRAM_ID)).rejects.toThrow('DB connection refused');
  });
});

describe('getSessionByTelegramId()', () => {
  beforeEach(() => { mockQuery.mockReset(); clearSessionCache(); });

  it('returns session row when found', async () => {
    const row = { internal_uuid: INTERNAL_UUID, username: 'testuser', created_at: new Date() };
    mockQuery.mockResolvedValueOnce({ rows: [row] });
    const result = await getSessionByTelegramId(TELEGRAM_ID);
    expect(result).toEqual(row);
    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toMatch(/WHERE.*telegram_id = \$1/i);
    expect(params[0]).toBe(TELEGRAM_ID);
  });

  it('returns null when no session exists', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const result = await getSessionByTelegramId(9999999);
    expect(result).toBeNull();
  });
});
