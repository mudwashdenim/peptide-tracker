import { planFromJson, type NewProgram } from "./program";
// A program built without an account, held in this browser tab only, until it is saved to one.
const KEY = "program-draft";
export const readDraft = (): NewProgram | null => planFromJson(sessionStorage.getItem(KEY) ?? "");
export const writeDraft = (p: NewProgram) => sessionStorage.setItem(KEY, JSON.stringify(p));
export const clearDraft = () => sessionStorage.removeItem(KEY);
