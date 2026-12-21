/** How subtitles are read aloud by the voice-over (scripts/voice-explainer.ts). */

/** acronyms that are said as a word, not spelled out */
const AS_WORD: Record<string, string> = { REST: 'rest', JSON: 'jason', JAR: 'jar', CRUD: 'crud', OK: 'okay', NULL: 'null', ACID: 'acid', YAML: 'yammel', SLA: 'S L A', GET: 'get', PUT: 'put', POST: 'post', PATCH: 'patch', HEAD: 'head', PKCE: 'pixy', CORS: 'cors', RED: 'red', USE: 'use', SCAN: 'scan', KEYS: 'keys', RAM: 'ram', ARM: 'arm', KEDA: 'keda', FIFO: 'fifo', NAT: 'nat', PECS: 'pecks', STAR: 'star', SOLID: 'solid', LEGO: 'lego' };

/** Subtitles are written for reading; this rewrites code and symbols so they sound right spoken. */
export function toSpeech(text: string): string {
  const rules: [RegExp, string | ((...m: string[]) => string)][] = [
    [/`put\(key, value\)`/g, 'put key, value'],
    [/`get\(key\)`/g, 'get key'],
    [/`get\("(\w+)"\)`/g, 'get $1'],
    [/`Map\.copyOf`/g, 'Map dot copy of'],
    // property placeholders: ${db.url} → dollar db dot url
    [/\$\{([^}]+)\}/g, 'dollar $1'],
    [/Integer::sum/g, 'Integer sum'],
    [/(\w)::(\w)/g, '$1 $2'],
    [/(\w)\(\)/g, '$1'],
    [/\bgRPC\b/g, 'G R P C'],
    [/\bN\+1\b/g, 'N plus one'],
    [/\bk8s\b/gi, 'Kubernetes'],
    [/\bCRaC\b/g, 'crack'],
    [/\bJdbc(?=[A-Z])/g, 'J D B C '],
    [/\b(EC|S)(\d)\b/g, '$1 $2'],
    [/\bp(\d{2,3})\b/g, 'P $1'],
    [/(\d+)\s?ms\b/g, '$1 milliseconds'],
    [/(\d+)\s?µs\b/g, '$1 microseconds'],
    [/(\d+)\s?ns\b/g, '$1 nanoseconds'],
    [/(\d+)\s?GB\b/g, '$1 gigabytes'],
    [/(\d+)\s?MB\b/g, '$1 megabytes'],
    [/(\d+)\s?KB\b/g, '$1 kilobytes'],
    [/\bI\/O\b/g, 'I O'],
    [/(\d)x\b/g, '$1 times'],
    [/\be\.g\./g, 'for example'],
    [/\bi\.e\./g, 'that is'],
    // method calls and hostnames: ExecutorService.submit → ExecutorService dot submit (not decimals or sentence ends)
    [/([A-Za-z])\.([a-z])/g, '$1 dot $2'],
    [/\bvs\.?\s/g, 'versus '],
    [/→/g, ' to '],
    [/←/g, ' from '],
    [/…/g, '...'],
    [/(\d)\s*%/g, '$1 percent'],
    [/&/g, ' and '],
    [/\+\+/g, ' plus plus'],
    [/!=/g, ' not equal to '],
    [/==/g, ' equals '],
    [/\*\*|\*|`/g, ''],
    // camelCase reads as one mumbled word: HashMap → Hash Map, computeIfAbsent → compute If Absent
    [/([a-z])([A-Z])/g, '$1 $2'],
    // constants: REQUIRES_NEW → requires new
    [/\b[A-Z]{3,}(?:_[A-Z]+)+\b/g, (m: string) => m.toLowerCase().replace(/_/g, ' ')],
    // HTTP status codes: 201 → two oh one, 409 → four oh nine (200, 400, 500 stay "hundred")
    [/\b([245])0([1-9])\b/g, '$1 oh $2'],
    // acronyms are spelled out (CAS → C A S) unless they are normally said as a word
    [/\b([A-Z]{2,5})(s?)\b/g, (_m, w: string, s: string) => (AS_WORD[w] ?? w.split('').join(' ')) + (s ? "'s" : '')],
    [/\s+/g, ' '],
  ];
  return rules.reduce((s, [re, to]) => s.replace(re, to as string), text).trim();
}
