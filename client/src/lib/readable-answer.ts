const ACRONYMS = new Set(["vat", "trn", "uae", "aed", "fta", "llc"]);
const QUESTION = /^(what|which|how|when|where|who|why|do|does|are|is)\b/i;

export function readableAnswer(value: string, question = false): string {
  if (!value.includes("_") || !/^[\p{L}\p{N}_]+$/u.test(value)) return value;
  const words = value.toLowerCase().split("_").filter(Boolean);
  if (words.length === 0) return value;
  const text = words
    .map((word, index) => {
      if (ACRONYMS.has(word)) return word.toUpperCase();
      return index === 0 ? word[0].toUpperCase() + word.slice(1) : word;
    })
    .join(" ");
  return question && QUESTION.test(text) ? text + "?" : text;
}
