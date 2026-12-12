import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("src/styles/app.css", "utf8");

function rule(selector) {
  const at = css.lastIndexOf(selector + " {");
  if (at < 0) return "";
  const end = css.indexOf("}", at);
  return css.slice(at, end);
}

test("the dialog scrolls its body, not its action row", () => {
  const shell = rule(".modal-shell");
  assert.ok(shell.includes("display: flex"), "the shell must be a column");
  assert.ok(shell.includes("flex-direction: column"), "children must stack");
  assert.ok(shell.includes("overflow: hidden"), "the shell itself must not scroll");
  assert.ok(shell.includes("dvh"), "the height must account for a mobile browser toolbar");
});

test("the scrollable region is the body, so a long form never hides the buttons", () => {
  const body = rule(".modal-shell .modal-body");
  assert.ok(body.includes("overflow-y: auto"), "the body must scroll");
  assert.ok(body.includes("min-height: 0"), "a flex child needs min-height 0 to shrink");

  const actions = rule(".modal-shell .modal-actions");
  assert.ok(actions.includes("flex: none"), "the action row must keep its height");
});

test("opening a dialog does not scroll the form past its first field", () => {
  const source = fs.readFileSync("src/ui/components.js", "utf8");
  assert.ok(
    source.includes("focus({ preventScroll: true })"),
    "autofocus must not drag the scroll position"
  );
  assert.ok(
    /bodyEl\.scrollTop\s*=\s*0/.test(source),
    "the dialog body must open at the top"
  );
});
