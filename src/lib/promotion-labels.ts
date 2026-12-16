/** The wording of promotion figures: used on the server and in the browser. */
export type Outcome = "promote" | "retain" | "graduate" | "hold";
export type Basis = "result" | "no_result" | "manual" | "unmarked";

export const OUTCOME_LABEL: Record<Outcome, string> = {
  promote: "Moving up", retain: "Repeating", graduate: "Graduating", hold: "On hold",
};
export const RECORDED_LABEL: Record<Outcome, string> = {
  promote: "Promoted", retain: "Retained", graduate: "Graduated", hold: "On hold",
};
export const BASIS_LABEL: Record<Basis, string> = {
  result: "Exam result", no_result: "No marks on record", manual: "Set by hand", unmarked: "Not marked by a teacher",
};
export const OUTCOME_TONE: Record<Outcome, string> = {
  promote: "ok", retain: "warn", graduate: "info", hold: "mute",
};
