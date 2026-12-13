import { reactive, ref } from "vue";
import { defineStore } from "pinia";
import { useThrottleFn } from "@vueuse/core";
import type { ICheckLicenseControllerResponseBody } from "@logchimp/types";

import { SettingsEE } from "../modules/settings";

const settingsEEStore = new SettingsEE();

function isWellFormedLicenseResponse(response: unknown) {
  if (typeof response !== "object" || response === null) {
    return false;
  }

  const licenseResponse = response as Record<string, unknown>;
  return (
    typeof licenseResponse.status === "string" &&
    licenseResponse.status.length > 0 &&
    typeof licenseResponse.hierarchy === "number" &&
    Number.isFinite(licenseResponse.hierarchy)
  );
}

export const useSettingsEEStore = defineStore("settingsEE", () => {
  const loading = ref<boolean>(true);
  const license = reactive<ICheckLicenseControllerResponseBody>({
    status: "",
    hierarchy: 0,
  });
  const hasValidLicense = ref<boolean>(false);
  const licenseCheckUnavailable = ref<boolean>(false);

  const getLicenseInfo = useThrottleFn(async () => {
    loading.value = true;
    hasValidLicense.value = false;
    licenseCheckUnavailable.value = false;
    Object.assign(license, {
      status: "",
      hierarchy: 0,
    });

    try {
      const response = await settingsEEStore.checkLicense();

      if (!isWellFormedLicenseResponse(response)) {
        licenseCheckUnavailable.value = true;
        return;
      }

      hasValidLicense.value = response.status === "active";
      Object.assign(license, response);
    } catch (e) {
      // @ts-expect-error
      if (e?.response?.status === 404) {
        // EE routes (and /v1/license) are not mounted on an unlicensed instance.
        licenseCheckUnavailable.value = false;
      } else {
        licenseCheckUnavailable.value =
          // @ts-expect-error
          e?.response?.data?.code !== "LICENSE_VALIDATION_FAILED";
      }
    } finally {
      loading.value = false;
    }
    // 5 seconds
  }, 5000);

  return {
    license,
    getLicenseInfo,

    loading,
    hasValidLicense,
    licenseCheckUnavailable,
  };
});
