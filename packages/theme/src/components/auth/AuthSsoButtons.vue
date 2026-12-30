<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Button from "../ui/Button.vue";

import { VITE_API_URL } from "../../constants";
import { useSettingStore } from "../../store/settings";

const { get: siteSettings } = useSettingStore();
const { t } = useI18n();

const oidcLoginUrl = `${VITE_API_URL}/api/v1/auth/oidc/login`;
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

<style scoped lang="sass"></style>
