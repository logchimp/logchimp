import { createPinia } from "pinia";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../store/user", () => ({
  useUserStore: () => ({ authToken: "" }),
}));

import LicenseRequired from "./LicenseRequired.vue";
import { useSettingsEEStore } from "../store/settings";

describe("LicenseRequired", () => {
  it("shows an unavailable message instead of the upsell when validation fails", () => {
    const pinia = createPinia();
    const settings = useSettingsEEStore(pinia);
    settings.loading = false;
    settings.licenseCheckUnavailable = true;

    const wrapper = mount(LicenseRequired, {
      global: {
        plugins: [pinia],
      },
      slots: {
        default: '<div data-test="paid-content">Paid feature</div>',
      },
    });

    expect(wrapper.text()).toContain("Unable to verify license");
    expect(wrapper.text()).toContain(
      "License verification is temporarily unavailable.",
    );
    expect(wrapper.text()).not.toContain("This is a commercial feature");
    expect(wrapper.find('[data-test="paid-content"]').exists()).toBe(false);
  });
});
