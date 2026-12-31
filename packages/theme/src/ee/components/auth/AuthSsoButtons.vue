<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import Button from "../../../components/ui/Button.vue";

import { VITE_API_URL } from "../../../constants";
import { useSettingStore } from "../../../store/settings";
import { getQueryParam } from "../../../utils/func";

const { get: siteSettings } = useSettingStore();
const { t } = useI18n();
const route = useRoute();

const oidcLoginUrl = computed(() => {
  const redirect = getQueryParam(route.query.redirect);
  const params = new URLSearchParams();
  if (redirect) {
    params.set("redirect", redirect);
  }

  const query = params.toString();
  return `${VITE_API_URL}/api/v1/auth/oidc/login${query ? `?${query}` : ""}`;
});
</script>

<template>
  <div class="mb-8">
    <Button
      as="a"
      type="primary"
      :href="oidcLoginUrl"
      :full-width="true"
      data-testid="oidc-login-button"
    >
      {{
        t("auth.login_with_oidc", {
          siteName: siteSettings.title,
        })
      }}
    </Button>
  </div>
</template>
