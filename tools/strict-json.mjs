// Strict JSON parser shared by the 33ID checkers: JSON.parse grammar, but
// duplicate keys in any object are an error instead of silently keeping the
// last value (a way to smuggle a second unchecked block past a checker).
// Returns { value, errors }; never throws. No dependencies (Node >= 20).
// Strict JSON parser: JSON.parse grammar, but duplicate keys in any object
// are an error. Returns { value, errors }; never throws.
export function parseStrictJson(text) {
  if (typeof text !== "string") return { value: null, errors: ["input must be a string"] };
  let i = 0;
  const errors = [];
  const fail = (msg) => { throw new SyntaxError(`${msg} at offset ${i}`); };
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  function parseString() {
    let out = "";
    i++; // opening quote
    while (i < text.length) {
      const ch = text[i++];
      if (ch === '"') return out;
      if (ch < " ") fail("control character in string");
      if (ch !== "\\") { out += ch; continue; }
      const esc = text[i++];
      const simple = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
      if (esc === "u") {
        const hex = text.slice(i, i + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("invalid \\u escape");
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else if (esc in simple) out += simple[esc];
      else fail(`invalid escape \\${esc}`);
    }
    fail("unterminated string");
  }
  function parseValue(path) {
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++;
      const obj = {};
      const seen = new Set();
      ws();
      if (text[i] === "}") { i++; return obj; }
      for (;;) {
        ws();
        if (text[i] !== '"') fail("object key must be a string");
        const key = parseString();
        if (seen.has(key)) errors.push(`duplicate key "${key}" at ${path}`);
        seen.add(key);
        ws();
        if (text[i++] !== ":") fail("expected ':' after object key");
        // defineProperty so "__proto__" is an ordinary own key, not a setter.
        Object.defineProperty(obj, key, {
          value: parseValue(`${path}.${key}`), enumerable: true, writable: true, configurable: true,
        });
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return obj; }
        fail("expected ',' or '}' in object");
      }
    }
    if (ch === "[") {
      i++;
      const arr = [];
      ws();
      if (text[i] === "]") { i++; return arr; }
      for (;;) {
        arr.push(parseValue(`${path}[${arr.length}]`));
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return arr; }
        fail("expected ',' or ']' in array");
      }
    }
    if (ch === '"') return parseString();
    for (const [lit, val] of [["true", true], ["false", false], ["null", null]])
      if (text.startsWith(lit, i)) { i += lit.length; return val; }
    const num = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (num) { i += num[0].length; return Number(num[0]); }
    fail(`unexpected character ${JSON.stringify(ch ?? "<eof>")}`);
  }
  try {
    const value = parseValue("$");
    ws();
    if (i !== text.length) fail("trailing data after JSON value");
    return { value, errors };
  } catch (e) {
    return { value: null, errors: [...errors, `invalid JSON: ${e.message}`] };
  }
}
