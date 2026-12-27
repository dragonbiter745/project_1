/** The few words these shared parts say themselves. The customer app sets its translator; staff apps stay in English. */
type Say = (text: string, vars?: Record<string, string | number>) => string;
const plain: Say = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (all, k: string) => String(vars[k] ?? all)) : text);
let translate: Say = plain;
export const setUiWords = (say: Say): void => {
  translate = say;
};
export const word: Say = (text, vars) => translate(text, vars);
