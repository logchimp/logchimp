import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { useAlertStore } from "./alert";

describe("alert store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("starts with no alerts", () => {
    const store = useAlertStore();

    expect(store.alert).toEqual([]);
    expect(store.getAlerts).toEqual([]);
  });

  it("shares state between useAlertStore() calls for the same Pinia instance", () => {
    const first = useAlertStore();
    first.add({ title: "Shared", type: "success" });

    const second = useAlertStore();

    expect(second.getAlerts.map((alert) => alert.title)).toEqual(["Shared"]);
  });

  it("adds an alert with time set and timeout defaulting to 5000", () => {
    const store = useAlertStore();

    const before = Date.now();
    store.add({ title: "Saved", type: "success" });
    const after = Date.now();

    expect(store.alert).toHaveLength(1);
    expect(store.alert[0]).toMatchObject({
      title: "Saved",
      type: "success",
      timeout: 5000,
    });
    expect(typeof store.alert[0].time).toBe("number");
    expect(store.alert[0].time).toBeGreaterThanOrEqual(before);
    expect(store.alert[0].time).toBeLessThanOrEqual(after);
  });

  it("preserves an explicit timeout", () => {
    const store = useAlertStore();

    store.add({ title: "Failed", type: "error", timeout: 1234 });

    expect(store.alert).toHaveLength(1);
    expect(store.alert[0]).toMatchObject({
      title: "Failed",
      type: "error",
      timeout: 1234,
    });
    expect(typeof store.alert[0].time).toBe("number");
  });

  it("reflects added alerts through getAlerts", () => {
    const store = useAlertStore();

    expect(store.getAlerts).toEqual([]);

    store.add({ title: "First", type: "success" });
    store.add({ title: "Second", type: "warning" });

    expect(store.getAlerts).toHaveLength(2);
    expect(store.getAlerts.map((alert) => alert.title)).toEqual([
      "First",
      "Second",
    ]);
    expect(store.getAlerts).toBe(store.alert);
  });

  it("preserves an explicit timeout of 0 instead of defaulting", () => {
    const store = useAlertStore();

    store.add({ title: "Instant", type: "warning", timeout: 0 });

    expect(store.alert[0]?.timeout).toBe(0);
  });

  it("ignores a caller-supplied time and stamps Date.now() instead", () => {
    const store = useAlertStore();
    const before = Date.now();

    store.add({ title: "Stamped", type: "success", time: 1 });
    const after = Date.now();

    expect(store.alert[0]?.time).not.toBe(1);
    expect(store.alert[0]?.time).toBeGreaterThanOrEqual(before);
    expect(store.alert[0]?.time).toBeLessThanOrEqual(after);
  });

  it("removes the first alert by index 0", () => {
    const store = useAlertStore();

    store.add({ title: "First", type: "success" });
    store.add({ title: "Second", type: "warning" });

    store.remove(0);

    expect(store.getAlerts.map((alert) => alert.title)).toEqual(["Second"]);
  });

  it("removes the last alert by its index", () => {
    const store = useAlertStore();

    store.add({ title: "First", type: "success" });
    store.add({ title: "Second", type: "warning" });

    store.remove(1);

    expect(store.getAlerts.map((alert) => alert.title)).toEqual(["First"]);
  });

  it("is a no-op when removing from an empty store", () => {
    const store = useAlertStore();

    expect(() => store.remove(0)).not.toThrow();
    expect(store.getAlerts).toEqual([]);
  });

  it("is a no-op for negative indexes instead of removing from the end", () => {
    const store = useAlertStore();

    store.add({ title: "First", type: "success" });
    store.add({ title: "Second", type: "warning" });
    const before = [...store.getAlerts];

    store.remove(-1);
    store.remove(-99);

    expect(store.getAlerts).toEqual(before);
    expect(store.getAlerts).toHaveLength(2);
  });

  it("removes exactly one alert by index", () => {
    const store = useAlertStore();

    store.add({ title: "First", type: "success" });
    store.add({ title: "Second", type: "warning" });
    store.add({ title: "Third", type: "error" });

    store.remove(1);

    expect(store.getAlerts).toHaveLength(2);
    expect(store.getAlerts.map((alert) => alert.title)).toEqual([
      "First",
      "Third",
    ]);
  });

  it("is a no-op when removing an out-of-range index", () => {
    const store = useAlertStore();

    store.add({ title: "First", type: "success" });
    store.add({ title: "Second", type: "warning" });
    const before = [...store.getAlerts];

    store.remove(99);
    store.remove(2);

    expect(store.getAlerts).toEqual(before);
    expect(store.getAlerts).toHaveLength(2);
  });
});
