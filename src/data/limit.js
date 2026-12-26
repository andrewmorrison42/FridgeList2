// A limit on how long to wait for an answer.
//
// With one bar of signal a request can wait for ever: no answer, and no error
// either. Only one sync runs at a time, so a single such wait stopped all
// syncing until the app was reopened. Given up on, it is an ordinary failure —
// reported as one, and tried again.

/**
 * Run `request`, giving up after `ms`. The signal it is passed ends the
 * request itself, including one that stalls part-way through its content.
 */
export async function withLimit(who, ms, request) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    return await request(stop.signal);
  } catch (err) {
    throw stop.signal.aborted ? new Error(`${who} did not answer within ${Math.ceil(ms / 1000)} seconds`) : err;
  } finally {
    clearTimeout(timer);
  }
}
