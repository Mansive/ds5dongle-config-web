import { expect, test } from "bun:test";
import { resources } from "../src/i18n/locales";

// The locales are plain objects that are not type-checked against English, so
// a missing key would show its raw name to users.
type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ""): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "string") {
      entries.set(prefix + key, value);
    } else {
      for (const [nested, text] of flatten(value, `${prefix}${key}.`)) entries.set(nested, text);
    }
  }
  return entries;
}

const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();

const english = flatten(resources.en.translation as Messages);

for (const language of ["fr", "ru", "zh"] as const) {
  test(`${language} has exactly the English keys and placeholders`, () => {
    const messages = flatten(resources[language].translation as Messages);
    expect([...messages.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, text] of english) {
      expect({ key, placeholders: placeholders(messages.get(key) ?? "") }).toEqual({ key, placeholders: placeholders(text) });
    }
  });
}
