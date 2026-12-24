import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia } from "pinia";
import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { nextTick } from "vue";
import type { components } from "@logchimp/api-ts-types";

import RoleEditor from "./RoleEditor.vue";
import RoleModifyPermissionScope from "./ModifyPermissionScope.vue";
import { useSettingStore } from "../../../store/settings";
import type { IPermissionsState } from "../../types";

const mocks = vi.hoisted(() => ({
  updateRole: vi.fn(),
  alertAdd: vi.fn(),
  routerPush: vi.fn(),
  dashboardUpdateRole: vi.fn(),
}));

vi.mock("../../../router", () => ({
  router: { push: mocks.routerPush },
}));

vi.mock("../../../store/user", () => ({
  useUserStore: () => ({ permissions: ["role:update"] }),
}));

vi.mock("../../modules/roles", () => ({
  RolesEEAPI: class {
    UpdateRole = mocks.updateRole;
  },
}));

vi.mock("../../store/dashboard/roles", () => ({
  useDashboardRoles: () => ({ updateRole: mocks.dashboardUpdateRole }),
}));

vi.mock("../../../store/alert.ts", () => ({
  useAlertStore: () => ({ add: mocks.alertAdd }),
}));

// vi.mock("vue-i18n", () => ({
//   useI18n: () => ({ t: (key: string) => key }),
// }));

function createPermissions(): IPermissionsState {
  return {
    post: { create: false, read: false, update: false, destroy: false },
    board: {
      create: false,
      read: false,
      update: false,
      destroy: false,
      assign: false,
      unassign: false,
    },
    roadmap: {
      create: false,
      read: false,
      update: false,
      destroy: false,
      assign: false,
      unassign: false,
    },
    vote: { create: false, destroy: false, assign: false, unassign: false },
    dashboard: { read: false },
    comment: {
      create: false,
      view_internal: false,
      create_internal: false,
      update: "none",
      delete: "none",
    },
    role: {
      create: false,
      read: false,
      update: false,
      destroy: false,
      assign: false,
      unassign: false,
    },
    settings: { read: false, update: false },
  };
}

function makeRole(): components["schemas"]["RoleItem"] {
  const now = new Date().toISOString();
  return {
    id: "role-id",
    name: "Editor",
    description: "",
    isSystem: false,
    created_at: now,
    updated_at: now,
  };
}

function mountRoleEditor() {
  const pinia = createPinia();
  const i18n = createI18n({
    legacy: false,
    locale: "en",
    messages: { en: { actions: { save: "Save" } } },
  });

  const settingsStore = useSettingStore(pinia);

  const wrapper = mount(RoleEditor, {
    props: {
      title: "Editor",
      role: makeRole(),
      permissions: createPermissions(),
    },
    global: {
      plugins: [pinia, i18n],
      stubs: {
        RouterLink: RouterLinkStub,
      },
    },
  });

  const deleteNote = () =>
    wrapper
      .findAllComponents(RoleModifyPermissionScope)
      .find((component) => component.props("label") === "Delete")
      ?.props("note");

  return { wrapper, settingsStore, deleteNote };
}

async function clickSaveButton(
  wrapper: ReturnType<typeof mountRoleEditor>["wrapper"],
) {
  const button = wrapper
    .findAll("button")
    .find((item) => item.text() === "Save");
  if (!button) throw new Error("Save button not found");
  await button.trigger("click");
}

describe("RoleEditor validation errors", () => {
  beforeEach(() => {
    mocks.updateRole.mockReset();
    mocks.alertAdd.mockReset();
    mocks.routerPush.mockReset();
    mocks.dashboardUpdateRole.mockReset();
  });

  it("shows an inline field error and does not toast for VALIDATION_ERROR", async () => {
    mocks.updateRole.mockRejectedValue({
      response: {
        data: {
          code: "VALIDATION_ERROR",
          message: "Invalid body parameters",
          errors: [
            {
              field: "name",
              message: "Role name missing",
              code: "ROLE_NAME_MISSING",
            },
          ],
        },
      },
    });

    const { wrapper } = mountRoleEditor();
    await clickSaveButton(wrapper);
    await flushPromises();

    expect(wrapper.find('[data-testid="input-error-message"]').text()).toBe(
      "Role name missing",
    );
    expect(mocks.alertAdd).not.toHaveBeenCalled();
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });

  it("still toasts non-validation errors", async () => {
    mocks.updateRole.mockRejectedValue({
      response: {
        data: {
          code: "INVALID_PERMISSION",
          message: "Unknown permission: foo",
        },
      },
    });

    const { wrapper } = mountRoleEditor();
    await clickSaveButton(wrapper);
    await flushPromises();

    expect(mocks.alertAdd).toHaveBeenCalledWith({
      title: "Unknown permission: foo",
      type: "error",
    });
    expect(wrapper.find('[data-testid="input-error-message"]').exists()).toBe(
      false,
    );
  });

  it("clears field errors on a successful submit", async () => {
    mocks.updateRole.mockRejectedValueOnce({
      response: {
        data: {
          code: "VALIDATION_ERROR",
          message: "Invalid body parameters",
          errors: [
            {
              field: "name",
              message: "Role name missing",
              code: "ROLE_NAME_MISSING",
            },
          ],
        },
      },
    });

    const { wrapper } = mountRoleEditor();
    await clickSaveButton(wrapper);
    await flushPromises();
    expect(wrapper.find('[data-testid="input-error-message"]').exists()).toBe(
      true,
    );

    const role = {
      id: "b474072b-9e8e-41c1-8bd7-a10f52bf8650",
      name: "Support",
      description: "",
      isSystem: false,
      created_at: new Date("2026-01-01").toISOString(),
      updated_at: new Date("2026-01-01").toISOString(),
    };
    mocks.updateRole.mockResolvedValueOnce({ role, permissions: [] });

    await clickSaveButton(wrapper);
    await flushPromises();

    expect(mocks.routerPush).toHaveBeenCalledWith("/dashboard/settings/roles");
    expect(wrapper.find('[data-testid="input-error-message"]').exists()).toBe(
      false,
    );
  });
});

describe("RoleEditor comment delete note", () => {
  it("mentions marking comments as spam only when commentSpamModeration is enabled", async () => {
    const { settingsStore, deleteNote } = mountRoleEditor();

    expect(deleteNote()).toBe("This permission allows you to delete comments.");

    settingsStore.updateLabs({ commentSpamModeration: true });
    await nextTick();
    expect(deleteNote()).toContain("marking them as spam");
    expect(deleteNote()).toContain("Own applies to their own comments");

    settingsStore.updateLabs({ commentSpamModeration: false });
    await nextTick();
    expect(deleteNote()).toBe("This permission allows you to delete comments.");
  });
});
