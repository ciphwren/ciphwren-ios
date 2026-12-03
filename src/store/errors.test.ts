// SPDX-FileCopyrightText: © 2026 Ciphwren Authors
// SPDX-License-Identifier: GPL-3.0-only

// A read-only account (e.g. its subscription ended): every sync fails the same way, so the same error
// must not pile up, and a refused upload must not be written into the cache.

import { addError, itemBatch, performSync } from "./actions";
import { errorsReducer, items, CacheItemsData } from "./reducers";

import { List, Map } from "immutable";

it("Errors reducer keeps one of the same error", () => {
  let state = List<Error>([]);
  for (let i = 0; i < 3000; i++) {
    state = errorsReducer(state, { type: addError.toString(), payload: new Error("This account can't be changed at the moment.") } as any);
    state = errorsReducer(state, { type: performSync.toString(), error: true, payload: new Error("Sync failed") } as any);
  }
  expect(state.map((x) => x.message).toArray()).toEqual(["This account can't be changed at the moment.", "Sync failed"]);
});

it("Items reducer leaves the cache alone when an upload fails", () => {
  const before = Map({ col: Map({ item: "cached" }) }) as unknown as CacheItemsData;
  const failed = {
    type: itemBatch.toString(),
    error: true,
    payload: new Error("This account can't be changed at the moment."),
    meta: { colUid: "col", items: [{ uid: "item" }] },
  };
  const after = items(before, failed as any);
  expect(after).toBe(before);
});
