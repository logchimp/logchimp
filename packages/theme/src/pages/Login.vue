<template>
  <auth-form>
    <AuthFormHeader>
      <template #heading>
        {{ t("auth.welcome_back") }}
      </template>
    </AuthFormHeader>

    <form data-testid="login-form" @submit.prevent="login">
      <div>
        <input-label html-for="email">
          {{ t("auth.email_address_label") }}
        </input-label>
        <l-text
          v-model="email"
          type="email"
          name="email"
          :placeholder="t('auth.email_address_label')"
          :error="emailError"
          @keyup-enter="login"
          @hide-error="hideEmailError"
        />
      </div>
      <div>
        <div class="flex items-start justify-between">
          <input-label html-for="password">
            {{ t("auth.password_label") }}
          </input-label>

          <router-link
            to="/password-reset"
            tabindex="-1"
            class="text-sm font-medium"
          >
            {{ t("auth.forgot_password") }}
          </router-link>
        </div>
        <l-text
          v-model="password"
          type="password"
          name="password"
          :placeholder="t('auth.password_label')"
          :error="passwordError"
          @keyup-enter="login"
          @hide-error="hidePasswordError"
        />
      </div>

      <div class="flex justify-center">
        <Button
          :full-width="true"
          type="primary"
          :loading="buttonLoading"
          @click="login"
        >
          {{ t("auth.login") }}
        </Button>
      </div>
    </form>

    <template v-if="siteSettings.oidcLogin">
      <AuthDivider class="mt-4" />
      <AuthSsoButtons class="mt-4" />
    </template>

    <AuthFormHelperText>
      <div v-if="siteSettings.allowSignup">
        {{ t("auth.dont_have_account_yet") }}
        <router-link to="/join">{{ t("auth.signup") }}</router-link>
      </div>
    </AuthFormHelperText>
  </auth-form>
</template>

<script setup lang="ts">
// packages
import { onMounted, reactive, ref } from "vue";
import { useHead } from "@unhead/vue";
import type { components } from "@logchimp/api-ts-types";
import type { AxiosError } from "axios";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";

// modules
import { AuthAPI } from "../modules/auth";
import { MeAPI } from "../modules/me";
import { useSettingStore } from "../store/settings";
import { useUserStore } from "../store/user";

// component
import AuthForm from "../layout/AuthForm.vue";
import AuthFormHelperText from "../components/auth/AuthFormHelperText.vue";
import LText from "../components/ui/input/LText.vue";
import Button from "../components/ui/Button.vue";
import AuthFormHeader from "../components/auth/AuthFormHeader.vue";
import { getQueryParam } from "../utils/func.ts";
import InputLabel from "../components/ui/input/InputLabel.vue";
import AuthDivider from "../components/auth/AuthDivider.vue";
import AuthSsoButtons from "../ee/components/auth/AuthSsoButtons.vue";

const router = useRouter();
const route = useRoute();
const { t } = useI18n();

const email = ref<string>("");
const emailError = reactive({
  show: false,
  message: "",
});
const password = ref<string>("");
const passwordError = reactive({
  show: false,
  message: "",
});
const buttonLoading = ref<boolean>(false);

const { get: siteSettings } = useSettingStore();
const authAPI = new AuthAPI();
const meAPI = new MeAPI();
const { getUserId, setUser, setPermissions } = useUserStore();

function hideEmailError() {
  emailError.show = false;
  emailError.message = "";
}

function hidePasswordError() {
  passwordError.show = false;
  passwordError.message = "";
}

async function login() {
  if (!(email.value && password.value)) {
    if (!email.value) {
      emailError.show = true;
      emailError.message = "Required";
    }
    if (!password.value) {
      passwordError.show = true;
      passwordError.message = "Required";
    }
  }

  buttonLoading.value = true;

  try {
    const response = await authAPI.Signin({
      email: email.value,
      password: password.value,
    });
    setUser(response.user);

    const permissions = await meAPI.GetPermissions();
    setPermissions(permissions.permissions);

    const redirect = getQueryParam(route.query.redirect);
    router.push(redirect ? redirect : "/");
  } catch (error) {
    const err = error as AxiosError<
      components["schemas"]["GenericAPIErrorResponseBody"]
    >;
    buttonLoading.value = false;

    if (err.response?.data?.code === "EMAIL_INVALID") {
      emailError.show = true;
      emailError.message = "Invalid email";
    }

    if (err.response?.data?.code === "USER_NOT_FOUND") {
      emailError.show = true;
      emailError.message = "User not found";
    }

    if (err.response?.data?.code === "EMAIL_DOMAIN_BLACKLISTED") {
      emailError.show = true;
      emailError.message = "Email domain is blacklisted";
    }

    if (err.response?.data?.code === "INCORRECT_PASSWORD") {
      passwordError.show = true;
      passwordError.message = "Incorrect password";
    }
  }
}

onMounted(() => {
  /**
   * Redirect the user to homepage or "redirect" query param
   * If the user is already authenticated.
   */
  if (getUserId) {
    const redirect = getQueryParam(route.query.redirect);
    router.push(redirect ? redirect : "/");
  }
});

useHead({
  title: () => t("auth.login"),
  meta: [
    {
      name: "og:title",
      content: () => `${t("auth.login")} • ${siteSettings.title}`,
    },
  ],
});

defineOptions({
  name: "LoginPage",
});
</script>
