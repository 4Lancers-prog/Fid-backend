import { env } from '../config/env';
import { logger } from '../utils/logger';

/** Whether a bot token and at least one chat ID are configured. */
export function telegramConfigured(): boolean {
  return Boolean(env.telegram.botToken && env.telegram.chatIds.length > 0);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Sends a message to every configured admin Telegram chat. No-op when Telegram isn't set up,
 * and never throws into the caller — a notification must not break the request that triggered it.
 */
export async function sendTelegramToAdmins(title: string, message: string): Promise<void> {
  if (!telegramConfigured()) return;

  const text = `<b>${escapeHtml(title)}</b>\n${escapeHtml(message)}`;
  const url = `https://api.telegram.org/bot${env.telegram.botToken}/sendMessage`;

  await Promise.all(
    env.telegram.chatIds.map(async (chatId) => {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          logger.error('Telegram sendMessage failed', { chatId, status: res.status, body });
        }
      } catch (err) {
        logger.error('Telegram sendMessage error', err);
      }
    }),
  );
}
