import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStrictJson } from "./strict-json.mjs";

test("valid JSON of every type parses identically to JSON.parse", () => {
  const text = '{"a":[1,-0.5e+10,true,false,null,"x\\u00e9"],"b":{"c":{}}}';
  assert.deepEqual(parseStrictJson(text), { value: JSON.parse(text), errors: [] });
});
test("duplicate keys, trailing data, bad escapes and control chars are rejected", () => {
  assert.ok(parseStrictJson('{"a":1,"a":2}').errors[0].includes("duplicate key"));
  assert.ok(parseStrictJson("[1] [2]").errors[0].includes("trailing data"));
  assert.ok(parseStrictJson('"\\x"').errors[0].includes("invalid JSON"));
  assert.ok(parseStrictJson('"a\tb"').errors[0].includes("invalid JSON"));
  assert.ok(parseStrictJson("01").errors[0].includes("trailing data"));
  assert.ok(parseStrictJson("").errors[0].includes("invalid JSON"));
});
