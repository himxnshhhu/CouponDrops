/**
 * Development mailer.
 *
 * No email provider is configured in this project, so "sent" emails are
 * stored in the `outbox` table (visible to admins in the Admin Console →
 * Emails tab) and printed to the server terminal. Swapping this for a real
 * provider (e.g. SMTP via nodemailer, Resend, SendGrid) only means replacing
 * sendMail().
 */
import { all, run } from '../db/database.js';

export function sendMail({ to, subject, body }) {
  run('INSERT INTO outbox (to_email, subject, body) VALUES (?, ?, ?)', to, subject, body);
  if (process.env.NODE_ENV !== 'test') {
    console.log(`\n[mail] To: ${to}\n[mail] Subject: ${subject}\n${body.split('\n').map(l => `[mail] ${l}`).join('\n')}\n`);
  }
}

export const recentMail = (limit = 50) => all('SELECT * FROM outbox ORDER BY id DESC LIMIT ?', limit);
