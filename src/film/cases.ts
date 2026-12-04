// The three flagship case studies on the belt. Each leads with its verified
// result; the numbers come from the project records, with their caveats.
export interface CaseMeta {
  slug: string;
  result: string;
  resultLine: string;
  caveat: string;
  label: string;
}

export const CASES: CaseMeta[] = [
  {
    slug: "automall-ai-search",
    label: "Concept art drawn from the real routing shares. The query is illustrative.",
    result: "AED 1.99M",
    resultLine: "in attributed invoiced sales from about 322,000 searches, for roughly US$195 of LLM spend.",
    caveat: "Last-touch attribution checked against SAP billing documents, as of 3 Nov 2026. Not proof of causation.",
  },
  {
    slug: "real-time-lead-scoring",
    label: "Each dot is one of the 2,006 pilot leads. Counts are real; positions are illustrative.",
    result: "45%",
    resultLine: "of all sales opportunities came from the 16% of leads the model scored highest, with no qualifying call.",
    caveat: "Lexus pilot, 14 Sep to 21 Oct 2026. First results; too early to see the effect on sales.",
  },
  {
    slug: "automall-conversational-ai",
    label: "Each square is one of the 1,054 leads. Counts are real; the chat is abstract.",
    result: "AED 1.33M",
    resultLine: "in attributed invoiced sales from a WhatsApp assistant whose leads matched real CRM records 92% of the time.",
    caveat: "Attribution by lead match, checked against SAP billing documents, as of 3 Nov 2026. Not proof of causation.",
  },
];

export interface City {
  id: "bengaluru" | "delhi" | "dubai";
  name: string;
  code: string;
  lon: number;
  lat: number;
}
export const CITIES: City[] = [
  { id: "bengaluru", name: "Bengaluru", code: "BLR", lon: 77.59, lat: 12.97 },
  { id: "delhi", name: "Delhi NCR", code: "DEL", lon: 77.03, lat: 28.46 },
  { id: "dubai", name: "Dubai", code: "DXB", lon: 55.27, lat: 25.2 },
];
export const cityOf = (loc: string): City["id"] =>
  /bengaluru|bangalore/i.test(loc) ? "bengaluru" : /gurugram|gurgaon|delhi|noida/i.test(loc) ? "delhi" : "dubai";
