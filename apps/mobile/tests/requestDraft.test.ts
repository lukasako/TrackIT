import test from "node:test";
import assert from "node:assert/strict";
import {
  requestPayload,
  validateRequestDraft,
  type RequestDraft,
} from "../src/api/requestDraft.ts";
const draft = (): RequestDraft => ({
  type: "SUPPORT",
  title: " Mi computadora no enciende ",
  description: " Se apagó y no vuelve a encender. ",
  priority: "HIGH",
  assetIds: ["own-asset"],
  requestedItems: [],
});
test("support sends trimmed personal request with optional equipment", () => {
  const input = draft();
  assert.equal(validateRequestDraft(input), null);
  assert.deepEqual(requestPayload(input), {
    type: "SUPPORT",
    title: "Mi computadora no enciende",
    description: "Se apagó y no vuelve a encender.",
    priority: "HIGH",
    assetIds: ["own-asset"],
    requestedItems: [],
  });
  assert.equal(validateRequestDraft({ ...input, assetIds: [] }), null);
});
test("equipment changes require an assigned asset and reject duplicates", () => {
  assert.ok(
    validateRequestDraft({ ...draft(), type: "ASSET_CHANGE", assetIds: [] }),
  );
  assert.ok(validateRequestDraft({ ...draft(), assetIds: ["a", "a"] }));
  assert.ok(
    validateRequestDraft({
      ...draft(),
      assetIds: Array.from({ length: 51 }, (_, i) => String(i)),
    }),
  );
  assert.equal(
    validateRequestDraft({ ...draft(), type: "ASSET_CHANGE" }),
    null,
  );
});
test("new equipment requires valid item quantities and omits UI labels", () => {
  const input: RequestDraft = {
    ...draft(),
    type: "NEW_ASSET",
    requestedItems: [
      {
        categoryId: "category",
        category: "Notebook",
        description: " Equipo para trabajar ",
        quantity: 2,
      },
    ],
  };
  assert.equal(validateRequestDraft(input), null);
  assert.deepEqual(requestPayload(input).requestedItems, [
    {
      categoryId: "category",
      description: "Equipo para trabajar",
      quantity: 2,
    },
  ]);
  assert.deepEqual(requestPayload(input).assetIds, []);
  assert.ok(validateRequestDraft({ ...input, requestedItems: [] }));
  for (const quantity of [0, 21, 1.5, NaN])
    assert.ok(
      validateRequestDraft({
        ...input,
        requestedItems: [{ ...input.requestedItems[0], quantity }],
      }),
    );
  assert.ok(
    validateRequestDraft({
      ...input,
      requestedItems: [{ ...input.requestedItems[0], categoryId: "" }],
    }),
  );
});
test("text validation and access requests keep the API contract", () => {
  for (const input of [
    { ...draft(), title: " " },
    { ...draft(), title: "x".repeat(161) },
    { ...draft(), description: " " },
    { ...draft(), description: "x".repeat(5001) },
  ])
    assert.ok(validateRequestDraft(input));
  assert.deepEqual(
    requestPayload({ ...draft(), type: "ACCESS_REQUEST" }).assetIds,
    [],
  );
});
