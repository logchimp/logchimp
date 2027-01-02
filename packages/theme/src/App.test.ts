import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { defineComponent, nextTick, ref } from "vue";

import App from "./App.vue";
import UiDialog from "./components/ui/Dialog/Dialog.vue";
import i18n from "./plugins/i18n";
import { useAlertStore } from "./store/alert";

vi.mock("@unhead/vue", () => ({
  useHead: vi.fn(),
}));

vi.mock("./store/settings", () => ({
  useSettingStore: () => ({
    get: {
      accentColor: "",
      title: "LogChimp",
      description: "",
      googleAnalyticsId: "",
      logo: "",
    },
    getSiteSettings: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("./store/user", () => ({
  useUserStore: () => ({
    setUser: vi.fn(),
    setPermissions: vi.fn(),
  }),
}));

vi.mock("./modules/me", () => ({
  MeAPI: class {
    GetPermissions = vi.fn().mockResolvedValue({ permissions: [] });
  },
}));

describe("App alert portal", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("keeps an empty persistent live region in document.body when there are no alerts", () => {
    const wrapper = mount(App, {
      global: {
        stubs: {
          "router-view": true,
        },
      },
    });

    const region = document.body.querySelector('[aria-label="Notifications"]');
    expect(region).not.toBeNull();
    expect(region?.getAttribute("role")).toBe("status");
    expect(region?.getAttribute("aria-live")).toBe("polite");
    expect(region?.className).toContain("pointer-events-none");
    expect(region?.children.length).toBe(0);
    wrapper.unmount();
  });

  it("teleports alerts to document.body above an open dialog portal", async () => {
    const TestHost = defineComponent({
      components: { App, UiDialog },
      template: `
        <div>
          <App />
          <UiDialog :open="true">
            <template #title>Confirm</template>
            <template #description>Action</template>
          </UiDialog>
        </div>
      `,
    });

    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);

    const wrapper = mount(TestHost, {
      attachTo: appRoot,
      global: {
        plugins: [i18n],
        stubs: {
          "router-view": true,
        },
      },
    });

    await nextTick();

    const alertStore = useAlertStore();
    alertStore.add({
      title: "Action failed",
      type: "error",
    });

    await nextTick();

    const alertRegion = document.body.querySelector(
      '[aria-label="Notifications"]',
    );
    const dialogContent = document.body.querySelector('[role="dialog"]');

    expect(alertRegion).not.toBeNull();
    expect(dialogContent).not.toBeNull();
    expect(appRoot.contains(alertRegion)).toBe(false);
    expect(alertRegion?.parentElement).toBe(document.body);
    expect(alertRegion?.textContent).toContain("Action failed");
    expect(alertRegion?.getAttribute("role")).toBe("status");
    expect(alertRegion?.getAttribute("aria-live")).toBe("polite");
    expect(alertRegion?.getAttribute("aria-hidden")).not.toBe("true");
    expect(appRoot.getAttribute("aria-hidden")).toBe("true");
    expect(alertRegion?.className).toContain("z-[100]");
    expect(alertRegion?.className).toContain("pointer-events-auto");

    wrapper.unmount();
  });

  it("keeps an open dialog open when a toast is clicked", async () => {
    const open = ref(true);
    const TestHost = defineComponent({
      components: { App, UiDialog },
      setup: () => ({ open }),
      template: `
        <div>
          <App />
          <UiDialog v-model:open="open">
            <template #title>Confirm</template>
          </UiDialog>
        </div>
      `,
    });

    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);

    const wrapper = mount(TestHost, {
      attachTo: appRoot,
      global: {
        plugins: [i18n],
        stubs: {
          "router-view": true,
        },
      },
    });

    useAlertStore().add({ title: "Action failed", type: "error" });
    // reka-ui registers its outside-pointerdown listener in a setTimeout
    // after the dialog content mounts
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve));

    const toast = document.body.querySelector("[data-toast-container]");
    expect(toast?.textContent).toContain("Action failed");

    toast?.firstElementChild?.dispatchEvent(
      new Event("pointerdown", { bubbles: true }),
    );
    await new Promise((resolve) => setTimeout(resolve));
    expect(open.value).toBe(true);

    // a pointerdown elsewhere outside the dialog still closes it
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));
    expect(open.value).toBe(false);

    wrapper.unmount();
  });
});
