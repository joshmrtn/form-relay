import { emailSink } from './email';
import type { Submission } from './submission';

/** Somewhere submissions are sent, such as an inbox. */
export interface Sink {
  name: string;
  /**
   * Throws if the submission wasn't delivered. The error is logged, so it must
   * not contain anything the visitor wrote.
   */
  deliver(submission: Submission): Promise<void>;
}

/** For local development only: it prints personal data to the console. */
const logSink: Sink = {
  name: 'log',
  async deliver(submission) {
    console.log('Submission:', JSON.stringify(submission, null, 2));
  },
};

export function configuredSinks(env: Env): Sink[] {
  const sinks: Sink[] = [];
  if (env.EMAIL_TO) {
    sinks.push(emailSink(env.EMAIL, env.EMAIL_FROM, env.EMAIL_TO));
  }
  const logSubmissions: string = env.LOG_SUBMISSIONS;
  if (logSubmissions === 'true') sinks.push(logSink);
  return sinks;
}

/**
 * Hands the submission to every sink at once, so one failing doesn't stop the
 * others. Returns whether at least one of them delivered it.
 */
export async function deliver(
  submission: Submission,
  sinks: readonly Sink[]
): Promise<boolean> {
  if (sinks.length === 0) console.error('No sinks are configured');

  const results = await Promise.all(
    sinks.map(async (sink) => {
      try {
        await sink.deliver(submission);
        return true;
      } catch (error) {
        console.error(
          `Sink "${sink.name}" failed for ${submission.id}:`,
          String(error)
        );
        return false;
      }
    })
  );
  return results.includes(true);
}
