<template>
  <auth-form>
    <AuthFormHeader>
      <template #heading>Create your account</template>
    </AuthFormHeader>

    <server-error v-if="serverError" @close="serverError = false" />

    <form data-testid="signup-form" @submit.prevent="join">
      <div>
        <input-label html-for="email">Email Address</input-label>
        <l-text
          v-model="email"
          type="email"
          name="email"
          placeholder="Email address"
          :error="emailError"
          @keyup-enter="join"
          @hide-error="hideEmailError"
        />
      </div>
      <div>
        <input-label html-for="password">Password</input-label>
        <l-text
          v-model="password"
          type="password"
          name="password"
          placeholder="Password"
          :error="passwordError"
          @keyup-enter="join"
          @hide-error="hidePasswordError"
        />
      </div>

      <div class="flex justify-center">
        <Button
          :full-width="true"
          type="primary"
          :loading="buttonLoading"
          :disabled="buttonLoading || !siteSettings.allowSignup"
        >
          Create Account
        </Button>
      </div>
    </form>

    <AuthFormHelperText>
      Already have an account?
      <router-link to="/login">Log in</router-link>
    </AuthFormHelperText>
  </auth-form>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import { useHead } from "@unhead/vue";
import type { AxiosError } from "axios";
import type { components } from "@logchimp/api-ts-types";
import { useRoute, useRouter } from "vue-router";

// modules
import { AuthAPI } from "../modules/auth";
import { MeAPI } from "../modules/me";
import { useSettingStore } from "../store/settings";
import { useUserStore } from "../store/user";

// component
import AuthForm from "../layout/AuthForm.vue";
import AuthFormHelperText from "../components/auth/AuthFormHelperText.vue";
import type { FormFieldErrorType } from "../components/ui/input/formBaseProps";
import ServerError from "../components/serverError.vue";
import LText from "../components/ui/input/LText.vue";
import Button from "../components/ui/Button.vue";
import AuthFormHeader from "../components/auth/AuthFormHeader.vue";
import { getQueryParam } from "../utils/func.ts";
import InputLabel from "../components/ui/input/InputLabel.vue";

const router = useRouter();
const route = useRoute();
const { get: siteSettings } = useSettingStore();
const { getUserId, login, setPermissions } = useUserStore();
const authAPI = new AuthAPI();
const meAPI = new MeAPI();

const email = ref("");
const emailError = reactive({
  show: false,
  message: "",
});
const password = ref("");
const passwordError = reactive({
  show: false,
  message: "",
});
const buttonLoading = ref(false);
const serverError = ref(false);

function hideEmailError(event: FormFieldErrorType) {
  emailError.message = event.message;
  emailError.show = event.show;
}

function hidePasswordError(event: FormFieldErrorType) {
  passwordError.message = event.message;
  passwordError.show = event.show;
}

async function join() {
  if (buttonLoading.value) {
    return;
  }

  if (!(email.value && password.value)) {
    if (!email.value) {
      emailError.show = true;
      emailError.message = "Required";
    }

    if (!password.value) {
      passwordError.show = true;
      passwordError.message = "Required";
    }

    return;
  }

  buttonLoading.value = true;

  try {
    const response = await authAPI.Signup({
      email: email.value,
      password: password.value,
    });

    login(response.user);
    const permissions = await meAPI.GetPermissions();
    setPermissions(permissions.permissions);

    const redirect = getQueryParam(route.query.redirect);
    router.push(redirect ? redirect : "/");
  } catch (error) {
    const err = error as AxiosError<
      components["schemas"]["GenericAPIErrorResponseBody"]
    >;

    if (err.response?.data?.code === "MAIL_CONFIG_MISSING") {
      serverError.value = true;
    }

    if (err.response?.data?.code === "EMAIL_INVALID") {
      emailError.show = true;
      emailError.message = "Invalid email";
    }

    if (err.response?.data?.code === "USER_EXISTS") {
      emailError.show = true;
      emailError.message = "Exists";
    }

    if (err.response?.data?.code === "EMAIL_DOMAIN_BLACKLISTED") {
      emailError.show = true;
      emailError.message = "Email domain is blacklisted";
    }
  } finally {
    buttonLoading.value = false;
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

watch(
  () => siteSettings.allowSignup,
  (allowSignup) => {
    if (!allowSignup) {
      router.replace("/login");
    }
  },
  { immediate: true },
);

useHead({
  title: "Join",
  meta: [
    {
      name: "og:title",
      content: () => `Join • ${siteSettings.title}`,
    },
  ],
});

defineOptions({
  name: "Join",
});
</script>
