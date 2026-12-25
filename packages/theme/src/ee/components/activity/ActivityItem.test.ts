import { describe, expect, it } from "vitest";
import { createPinia } from "pinia";
import { shallowMount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import type { components } from "@logchimp/api-ts-types";

import ActivityItem from "./ActivityItem.vue";
import { useUserStore } from "../../../store/user";
import { useSettingsEEStore } from "../../store/settings";

type Permission = components["schemas"]["Permission"];

const AUTHOR_ID = "author-id";
const OTHER_USER_ID = "other-user-id";

function makeActivity(
  isInternal: boolean,
): components["schemas"]["PostActivityItem"] {
  const now = new Date().toISOString();
  return {
    id: "activity-id",
    created_at: now,
    type: "comment",
    author: {
      userId: AUTHOR_ID,
      name: "Author",
      avatar: "https://example.com/avatar.png",
      username: "author",
    },
    comment: {
      id: "comment-id",
      body: "Comment body",
      is_edited: false,
      is_internal: isInternal,
      is_spam: false,
      parent_id: null,
      created_at: now,
      updated_at: now,
    },
  };
}

function mountActivityItem({
  isInternal,
  permissions,
  userId = AUTHOR_ID,
  licenseHierarchy = 2,
}: {
  isInternal: boolean;
  permissions: Permission[];
  userId?: string;
  licenseHierarchy?: number;
}) {
  const pinia = createPinia();
  const i18n = createI18n({
    legacy: false,
    locale: "en",
    messages: { en: { actions: { save: "Save" } } },
  });

  const userStore = useUserStore(pinia);
  userStore.user.userId = userId;
  userStore.setPermissions(permissions);

  const settingsEEStore = useSettingsEEStore(pinia);
  settingsEEStore.license.hierarchy = licenseHierarchy;

  return shallowMount(ActivityItem, {
    props: { postId: "post-id", activity: makeActivity(isInternal) },
    global: { plugins: [pinia, i18n] },
  });
}

function hasEditControl(wrapper: ReturnType<typeof mountActivityItem>) {
  return wrapper
    .findAll("button")
    .some((button) => button.text() === "Edit comment");
}

describe("ActivityItem edit affordance", () => {
  it("shows Edit for the author of a public comment with comment:update:own", () => {
    const wrapper = mountActivityItem({
      isInternal: false,
      permissions: ["comment:update:own"],
    });

    expect(hasEditControl(wrapper)).toBe(true);
  });

  it("shows Edit for another user on a public comment with comment:update:any", () => {
    const wrapper = mountActivityItem({
      isInternal: false,
      permissions: ["comment:update:any"],
      userId: OTHER_USER_ID,
    });

    expect(hasEditControl(wrapper)).toBe(true);
  });

  it("hides Edit for another user on a public comment with only comment:update:own", () => {
    const wrapper = mountActivityItem({
      isInternal: false,
      permissions: ["comment:update:own"],
      userId: OTHER_USER_ID,
    });

    expect(hasEditControl(wrapper)).toBe(false);
  });

  it("hides Edit for the author of an internal comment without comment:create_internal", () => {
    const wrapper = mountActivityItem({
      isInternal: true,
      permissions: ["comment:update:own"],
    });

    expect(hasEditControl(wrapper)).toBe(false);
  });

  it("hides Edit for another user on an internal comment with only comment:update:any", () => {
    const wrapper = mountActivityItem({
      isInternal: true,
      permissions: ["comment:update:any"],
      userId: OTHER_USER_ID,
    });

    expect(hasEditControl(wrapper)).toBe(false);
  });

  it("shows Edit for the author of an internal comment with comment:create_internal", () => {
    const wrapper = mountActivityItem({
      isInternal: true,
      permissions: ["comment:update:own", "comment:create_internal"],
    });

    expect(hasEditControl(wrapper)).toBe(true);
  });

  it("shows Edit for another user on an internal comment with comment:update:any and comment:create_internal", () => {
    const wrapper = mountActivityItem({
      isInternal: true,
      permissions: ["comment:update:any", "comment:create_internal"],
      userId: OTHER_USER_ID,
    });

    expect(hasEditControl(wrapper)).toBe(true);
  });

  it("hides Edit for the author of an internal comment on a pro license with comment:create_internal", () => {
    const wrapper = mountActivityItem({
      isInternal: true,
      permissions: ["comment:update:own", "comment:create_internal"],
      licenseHierarchy: 1,
    });

    expect(hasEditControl(wrapper)).toBe(false);
  });

  it("shows Edit for the author of a public comment on a pro license", () => {
    const wrapper = mountActivityItem({
      isInternal: false,
      permissions: ["comment:update:own"],
      licenseHierarchy: 1,
    });

    expect(hasEditControl(wrapper)).toBe(true);
  });
});
