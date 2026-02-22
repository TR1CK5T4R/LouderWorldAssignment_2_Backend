/**
 * services/telegram/__tests__/botService.test.js
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockSendMessage    = jest.fn().mockResolvedValue({});
const mockSendChatAction = jest.fn().mockResolvedValue({});
const _textHandlers      = [];
const _messageHandlers   = [];

jest.unstable_mockModule('node-telegram-bot-api', () => ({
  default: jest.fn().mockImplementation(() => ({
    sendMessage:    mockSendMessage,
    sendChatAction: mockSendChatAction,
    setWebHook:     jest.fn(),
    onText: (regex, handler) => { _textHandlers.push({ regex, handler }); },
    on:     (event, handler) => { _messageHandlers.push({ event, handler }); },
  })),
}));

const mockGetOrCreateSession = jest.fn();
jest.unstable_mockModule('../sessionManager.js', () => ({
  getOrCreateSession: mockGetOrCreateSession,
  clearSessionCache:  jest.fn(),
}));

const mockHandleChat = jest.fn();
jest.unstable_mockModule('../../../controllers/chatController.js', () => ({
  handleChat: mockHandleChat,
}));

process.env.TELEGRAM_BOT_TOKEN  = 'fake_token_12345';
process.env.TELEGRAM_WEBHOOK_URL = '';

const { startBot } = await import('../botService.js');
startBot();

const CHAT_ID       = 987654321;
const INTERNAL_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function makeMsg(text) {
  return { chat: { id: CHAT_ID }, from: { username: 'tester', first_name: 'Test' }, text };
}

const MOCK_CHAT_RESULT = {
  message: 'Based on your interest in jazz, here are your top events!',
  recommendations: [{
    _id: 'evt_001', title: 'Jazz Night at the Park', category: 'music',
    location: 'Sydney CBD', date: new Date('2025-08-01'), price: 30,
    sourceUrl: 'https://example.com/jazz', similarityScore: 0.92,
  }],
};

async function triggerText(text) {
  const msg = makeMsg(text);
  for (const { regex, handler } of _textHandlers) {
    if (regex.test(text)) await handler(msg, text.match(regex));
  }
}
async function triggerMessage(msg) {
  for (const { event, handler } of _messageHandlers) {
    if (event === 'message') await handler(msg);
  }
}

describe('Telegram bot', () => {
  beforeEach(() => {
    mockSendMessage.mockReset().mockResolvedValue({});
    mockSendChatAction.mockReset().mockResolvedValue({});
    mockGetOrCreateSession.mockReset();
    mockHandleChat.mockReset();
  });

  it('/start sends welcome message', async () => {
    await triggerText('/start');
    expect(mockSendMessage).toHaveBeenCalledWith(CHAT_ID, expect.stringContaining('Welcome'), expect.objectContaining({ parse_mode: 'Markdown' }));
  });

  it('/help sends help message', async () => {
    await triggerText('/help');
    expect(mockSendMessage).toHaveBeenCalledWith(CHAT_ID, expect.stringContaining('How to use'), expect.objectContaining({ parse_mode: 'Markdown' }));
  });

  it('text message calls getOrCreateSession with chat.id and user info', async () => {
    mockGetOrCreateSession.mockResolvedValueOnce(INTERNAL_UUID);
    mockHandleChat.mockImplementationOnce((_req, res) => res.status(200).json(MOCK_CHAT_RESULT));
    await triggerMessage(makeMsg('jazz concerts'));
    expect(mockGetOrCreateSession).toHaveBeenCalledWith(CHAT_ID, { username: 'tester', first_name: 'Test' });
  });

  it('text message calls handleChat with correct userId and message', async () => {
    mockGetOrCreateSession.mockResolvedValueOnce(INTERNAL_UUID);
    mockHandleChat.mockImplementationOnce((req, res) => {
      expect(req.body.userId).toBe(INTERNAL_UUID);
      expect(req.body.message).toBe('jazz concerts');
      res.status(200).json(MOCK_CHAT_RESULT);
    });
    await triggerMessage(makeMsg('jazz concerts'));
  });

  it('sends typing indicator before processing', async () => {
    mockGetOrCreateSession.mockResolvedValueOnce(INTERNAL_UUID);
    mockHandleChat.mockImplementationOnce((_req, res) => res.status(200).json(MOCK_CHAT_RESULT));
    await triggerMessage(makeMsg('EDM festival'));
    expect(mockSendChatAction).toHaveBeenCalledWith(CHAT_ID, 'typing');
  });

  it('formatted reply includes AI message and event title', async () => {
    mockGetOrCreateSession.mockResolvedValueOnce(INTERNAL_UUID);
    mockHandleChat.mockImplementationOnce((_req, res) => res.status(200).json(MOCK_CHAT_RESULT));
    await triggerMessage(makeMsg('jazz'));
    const [, replyText] = mockSendMessage.mock.calls[0];
    expect(replyText).toContain('Based on your interest in jazz');
    expect(replyText).toContain('Jazz Night at the Park');
    expect(replyText).toContain('$30');
  });

  it('skips processing for command messages', async () => {
    await triggerMessage(makeMsg('/unknown'));
    expect(mockGetOrCreateSession).not.toHaveBeenCalled();
    expect(mockHandleChat).not.toHaveBeenCalled();
  });

  it('sends fallback error message when handleChat throws', async () => {
    mockGetOrCreateSession.mockResolvedValueOnce(INTERNAL_UUID);
    mockHandleChat.mockImplementationOnce((_req, _res, next) => next(new Error('LLM unavailable')));
    await triggerMessage(makeMsg('jazz'));
    const [, errorText] = mockSendMessage.mock.calls[0];
    expect(errorText).toMatch(/sorry|wrong/i);
  });

  it('sends fallback error when getOrCreateSession throws', async () => {
    mockGetOrCreateSession.mockRejectedValueOnce(new Error('DB down'));
    await triggerMessage(makeMsg('blues'));
    expect(mockSendMessage).toHaveBeenCalledWith(CHAT_ID, expect.stringMatching(/sorry|wrong/i));
  });
});
