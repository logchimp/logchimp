export const IS_DEV = import.meta.env.DEV;
export const IS_PROD = import.meta.env.PROD;

export const VITE_LOGCHIMP_VERSION =
  window.__APP_ENV__?.VITE_LOGCHIMP_VERSION ||
  import.meta.env.VITE_LOGCHIMP_VERSION;

export const VITE_API_URL =
  window.__APP_ENV__?.VITE_API_URL || import.meta.env.VITE_API_URL;

export const IS_SELF_HOSTED =
  window.__APP_ENV__?.VITE_IS_SELF_HOSTED === "true" ||
  import.meta.env.VITE_IS_SELF_HOSTED === "true";

export const MAX_TITLE_LENGTH = 100;

export const DEFAULT_LOGCHIMP_PILOT_URL = "https://pilot.logchimp.app";

export const TOAST_CONTAINER_ATTR = "data-toast-container";
