import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { useAlertStore } from "./alert";

describe("alert store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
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
    expect(store.getAlerts).toEqual(store.alert);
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
