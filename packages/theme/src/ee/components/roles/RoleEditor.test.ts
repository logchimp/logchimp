import { describe, expect, it } from "vitest";
import { createPinia } from "pinia";
import { shallowMount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { nextTick } from "vue";
import type { components } from "@logchimp/api-ts-types";

import RoleEditor from "./RoleEditor.vue";
import RoleModifyPermissionScope from "./ModifyPermissionScope.vue";
import { useSettingStore } from "../../../store/settings";
import type { IPermissionsState } from "../../types";

function makePermissions(): IPermissionsState {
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

function makeRole(): components["schemas"]["GetRoleByIdResponseBody"]["role"] {
  const now = new Date().toISOString();
  return {
    id: "role-id",
    name: "Editor",
    description: "",
    isSystem: false,
    created_at: now,
    updated_at: now,
    permissions: [],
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

  const wrapper = shallowMount(RoleEditor, {
    props: {
      title: "Editor",
      role: makeRole(),
      permissions: makePermissions(),
    },
    global: { plugins: [pinia, i18n] },
  });

  const deleteNote = () =>
    wrapper
      .findAllComponents(RoleModifyPermissionScope)
      .find((component) => component.props("label") === "Delete")
      ?.props("note");

  return { wrapper, settingsStore, deleteNote };
}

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
