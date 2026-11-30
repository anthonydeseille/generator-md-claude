import { styleText } from 'node:util';
import * as p from '@clack/prompts';

// ---------------------------------------------------------------------------
// Back navigation for the questionnaire (Shift+Tab = previous question).
//
// @clack/prompts 1.9 has no "back" action (see bombshell-dev/clack#39 / #617),
// so it is built on its public API:
//   - Shift+Tab is caught on stdin and aborts the current prompt via `signal`;
//   - the questionnaire is then replayed from the start: questions already
//     answered are answered again from the log, silently, and the user lands
//     on the previous question with their answer preselected.
//
// Only displayed questions go through `ask()`, so conditional questions that
// were skipped are never in the log: going back always lands on the previous
// question the user actually saw.
// ---------------------------------------------------------------------------

const SHIFT_TAB = '\x1b[Z';

class GoBack extends Error {}

const session = {
  /** Answers of the displayed questions, in order: { message, value }. */
  log: [],
  /** Answers to replay silently on the current run. */
  replay: [],
  /** Last answer given to each question during this session, by message. */
  latest: new Map(),
};

const isBackKey = (str, key) => key?.sequence === SHIFT_TAB || (key?.name === 'tab' && key?.shift);

/** Preselects the answer given earlier in the session, when it is still valid. */
function withLatestAnswer(fn, opts) {
  if (!session.latest.has(opts.message)) return opts;
  const value = session.latest.get(opts.message);
  if (fn === p.multiselect) {
    const values = opts.options.map((o) => o.value);
    return { ...opts, initialValues: value.filter((v) => values.includes(v)) };
  }
  if (fn === p.select && !opts.options.some((o) => o.value === value)) return opts;
  return { ...opts, initialValue: value };
}

/** Human-readable form of an answer, as clack shows it once submitted. */
function formatAnswer(fn, opts, value) {
  const label = (v) => opts.options?.find((o) => o.value === v)?.label ?? String(v);
  if (fn === p.multiselect) return value.length ? value.map(label).join(', ') : 'none';
  if (fn === p.select) return label(value);
  if (fn === p.confirm) return value ? 'Yes' : 'No';
  return value ? String(value) : '(empty)';
}

/** Redraws a replayed question in its submitted state. */
function echoAnswer(fn, opts, value) {
  p.log.message([opts.message, styleText('dim', formatAnswer(fn, opts, value))], {
    symbol: styleText('green', p.S_STEP_SUBMIT),
  });
}

/** Asks one question: replays a logged answer, or shows the prompt with Shift+Tab support. */
export async function ask(fn, opts) {
  const position = session.log.length;
  if (position < session.replay.length) {
    const entry = session.replay[position];
    if (entry.message === opts.message) {
      session.log.push(entry);
      echoAnswer(fn, opts, entry.value);
      return entry.value;
    }
    // The flow changed (should not happen): stop replaying from here.
    session.replay.length = position;
  }

  const controller = new AbortController();
  let back = false;
  const onKeypress = (str, key) => {
    if (!isBackKey(str, key) || controller.signal.aborted) return;
    back = true;
    controller.abort();
  };
  process.stdin.on('keypress', onKeypress);
  let value;
  try {
    value = await fn({ ...withLatestAnswer(fn, opts), signal: controller.signal });
  } finally {
    process.stdin.off('keypress', onKeypress);
  }

  if (back) throw new GoBack();
  if (p.isCancel(value)) {
    p.cancel('Generation cancelled.');
    process.exit(0);
  }
  session.log.push({ message: opts.message, value });
  session.latest.set(opts.message, value);
  return value;
}

/**
 * Runs the questionnaire, replaying it each time the user goes back.
 * `header` redraws what sits above the questions once the screen is cleared.
 */
export async function withBackNavigation(questionnaire, header) {
  for (;;) {
    try {
      const result = await questionnaire();
      session.log = [];
      session.replay = [];
      return result;
    } catch (err) {
      if (!(err instanceof GoBack)) throw err;
      // Drop the last displayed answer: that question is asked again.
      session.replay = session.log.slice(0, -1);
      session.log = [];
      process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
      header();
    }
  }
}
