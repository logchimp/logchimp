<template>
  <label class="input">
    <p v-if="label" class="input-field-label">{{ label }}</p>
    <textarea
      :value="modelValue"
      class="input-field input-textarea"
      :class="{
        'input-field-disabled': disabled,
        'input-error': error.show,
      }"
      :placeholder="placeholder"
      :rows="rows"
      :disabled="disabled"
      @input="input"
      @click="hideError"
    />
    <p v-if="error.show" class="input-error-message">{{ error.message }}</p>
  </label>
</template>

<script setup lang="ts">
import type { FormFieldErrorType } from "./formBaseProps";
import { formBaseProps } from "./formBaseProps";
import { formInputBind } from "./formInputBind";

defineProps({
  rows: {
    type: String,
    default: "3",
  },
  ...formBaseProps,
  ...formInputBind,
});

const emit = defineEmits<{
  (e: "hide-error", event: FormFieldErrorType): void;
  (e: "update:modelValue", event: string): void;
}>();

function input(event: Event) {
  const target = event.target as HTMLTextAreaElement;
  emit("update:modelValue", target.value);
}

function hideError() {
  emit("hide-error", {
    show: false,
    message: "",
  });
}
</script>
