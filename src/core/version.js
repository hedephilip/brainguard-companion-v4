/* BrainGuard Companion — build identity.
 *
 * A tab that kept old modules in memory while the shell loaded a newer index
 * used to run a mix of versions: an older view calling a function that only
 * exists in a newer module, or an older string table missing a key. The result
 * was a hard render failure ("Cannot read properties of undefined").
 *
 * The shell stamps its own build into <body data-build>. If the running module
 * disagrees, the page reloads once and the service worker serves the matching
 * set. One reload, guarded per session, so a persistent mismatch cannot loop.
 */

export const BUILD = "5.1.0";

export function buildMismatch(domBuild) {
  return Boolean(domBuild) && domBuild !== BUILD;
}
