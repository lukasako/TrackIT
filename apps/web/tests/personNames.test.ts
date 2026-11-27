import test from "node:test";
import assert from "node:assert/strict";
import { personNameValid, normalizePersonName } from "../src/features/users/api.ts";

test("personal names allow accented international and compound names", () => {
  for (const value of ["María José", "Muñoz", "李 明", "अनिता", "Jose\u0301", "  Ana  María  "]) assert.equal(personNameValid(value), true, value);
  assert.equal(normalizePersonName(" Jose\u0301 "), "José");
});

test("personal names reject numbers symbols invisible characters and invalid lengths", () => {
  for (const value of ["Lucas2", "Ana-María", "O’Connor", "José!", "Juan\nPérez", "Ana\n", "Ana\r", "Ana\u2028", "\u0301Ana", "🙂", "\u200BJuan", "\tAna", "", "   ", "A".repeat(101)]) assert.equal(personNameValid(value), false, value);
  assert.equal(personNameValid("A".repeat(100)), true);
});
