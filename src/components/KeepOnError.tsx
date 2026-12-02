"use client";
import { useEffect } from "react";

type Saved = { el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement; value: string; checked: boolean };

/**
 * A save that is refused must not empty the form.
 *
 * A form handed to a server action is cleared once the action finishes, whether
 * it saved or only came back with "please fill this in". Mounted once, this
 * notes what was on a form as it was sent and, if the form is cleared and shows
 * an error, puts it all back. A successful save is left alone.
 */
export default function KeepOnError() {
  useEffect(() => {
    const sent = new WeakMap<HTMLFormElement, Saved[]>();
    const fields = (form: HTMLFormElement): Saved[] =>
      [...form.elements]
        .filter((el): el is Saved["el"] =>
          (el instanceof HTMLInputElement && !["file", "hidden", "submit", "button"].includes(el.type))
          || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)
        .map((el) => ({ el, value: el.value, checked: el instanceof HTMLInputElement && el.checked }));

    const remember = (e: Event) => {
      if (e.target instanceof HTMLFormElement) sent.set(e.target, fields(e.target));
    };
    const restore = (e: Event) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      const was = sent.get(form);
      if (!was) return;
      // once the clearing, and the message that came with it, are on screen
      setTimeout(() => {
        if (!form.querySelector("[data-form-error]")) return;
        for (const { el, value, checked } of was) {
          if (!el.isConnected) continue;
          if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) el.checked = checked;
          else el.value = value;
        }
      }, 0);
    };
    // capture, so it is noted before the form is handed to the action
    document.addEventListener("submit", remember, true);
    document.addEventListener("reset", restore, true);
    return () => {
      document.removeEventListener("submit", remember, true);
      document.removeEventListener("reset", restore, true);
    };
  }, []);
  return null;
}
