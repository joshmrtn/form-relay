import type { Sink } from './sinks';
import type { Submission } from './submission';

/** Emails each submission to the site owner. */
export function emailSink(binding: SendEmail, from: string, to: string): Sink {
  return {
    name: 'email',
    async deliver(submission) {
      try {
        await binding.send({
          from,
          to,
          // So that hitting Reply writes to the visitor.
          replyTo: { name: submission.name, email: submission.email },
          subject: `Contact form: ${submission.name}`,
          text: emailText(submission),
        });
      } catch (error) {
        // The original error could include an address, and this gets logged.
        // eslint-disable-next-line preserve-caught-error
        throw new Error(errorCode(error));
      }
    },
  };
}

function emailText(submission: Submission): string {
  const lines = [
    `Name: ${submission.name}`,
    `Email: ${submission.email}`,
    `Site: ${submission.source}`,
    `Received: ${submission.received_at}`,
    `ID: ${submission.id}`,
    '',
    submission.message,
  ];
  if (!submission.turnstile_verified) {
    lines.unshift(
      "Warning: Turnstile couldn't be reached, so this may be spam.",
      ''
    );
  }
  return lines.join('\n');
}

/** Cloudflare's error code, such as `E_SENDER_NOT_VERIFIED`. */
function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' ? code : 'unknown email error';
}
