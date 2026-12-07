import assert from "node:assert/strict";
import test from "node:test";
import { decisionLinkEvent, feedbackCounts, isDecisionEvent, searchSignals, summarizeRows } from "../src/lib/analytics/model";

test("search outcome is mutually exclusive, and correction is an independent signal", () => {
  assert.deepEqual(searchSignals(0, 0, false), ["search_no_results"]);
  assert.deepEqual(searchSignals(4, 0, true), ["search_filtered_empty", "search_corrected"]);
  assert.deepEqual(searchSignals(4, 2, true), ["search_results", "search_corrected"]);
});
test("summaries count events, not users, and never interpret absent feedback as a negative answer", () => {
  const { totals, days } = summarizeRows([
    { day: "2026-11-27", event: "search_results", count: 6 },
    { day: "2026-11-28", event: "search_results", count: 2 },
    { day: "2026-11-28", event: "search_feedback_yes", count: 1 },
    { day: "2026-11-28", event: "search_feedback_partly", count: 2 },
    { day: "2026-11-28", event: "private query", count: 999 },
  ]);
  assert.equal(totals.search_results, 8);
  assert.deepEqual(feedbackCounts(totals, "search"), { yes: 1, partly: 2, no: 0, total: 3 });
  assert.deepEqual(feedbackCounts(totals, "compare"), { yes: 0, partly: 0, no: 0, total: 0 });
  assert.equal(days[0].day, "2026-11-28");
  assert.equal(isDecisionEvent("private query"), false);
});

test("storefront links produce fixed action events, not destination payloads", () => {
  const origin = "https://store.example";
  assert.equal(decisionLinkEvent("tel:+995599000000", origin), "phone_click");
  assert.equal(decisionLinkEvent("TEL:+995599000000", origin), "phone_click");
  assert.equal(decisionLinkEvent("tel:", origin), undefined);
  assert.equal(decisionLinkEvent("/request?product=private-fixture", origin), "request_open_click");
  assert.equal(decisionLinkEvent(origin + "/cart/", origin), "cart_open_click");
  assert.equal(decisionLinkEvent("/valiko", origin), "valiko_profile_open");
  assert.ok(isDecisionEvent("valiko_story_open"));
  for (const href of ["/valiko#about", "#about", "https://else.example/valiko", "/request/private", "/cart/other", "/info/contact", "/checkout", "mailto:a@example.com", "https://else.example/cart", "javascript:void(0)", "http://["]) {
    assert.equal(decisionLinkEvent(href, origin), undefined, href);
  }
  for (const event of ["phone_click", "request_open_click", "cart_open_click"]) assert.ok(isDecisionEvent(event));
});
