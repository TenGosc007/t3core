/**
 * Reports an exception from application or provider code without interrupting
 * the session. The error is rethrown in a microtask, so the host treats it as
 * uncaught: browsers log it and dispatch a window "error" event, and Node emits
 * "uncaughtException", which ends the process unless a handler is installed.
 */
export function reportUncaught(error: unknown): void {
  queueMicrotask(() => {
    throw error;
  });
}
