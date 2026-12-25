<template>
  <div class="flex items-start group">
    <avatar
      :src="activity.author.avatar"
      :name="activity.author.name || activity.author.username"
    />

    <div class="ml-4 flex-1">
      <div class="flex items-center mb-1">
        <div class="font-medium">
          {{ activity.author.name }}
        </div>

        <div v-if="activity.comment.is_internal" class="flex items-center">
          <span class="mx-2 text-xs text-neutral-500">•</span>
          <LockKeyhole class="size-4 stroke-neutral-700" />
        </div>
      </div>

      <div v-if="isEditing" class="mb-2">
        <l-textarea
          class="w-full mb-2!"
          :model-value="comment"
          @update:model-value="comment = $event"
        />
        <div class="flex justify-end mt-0.5">
          <LButton type="primary" size="small" @click="updateCommentHandler">
            {{ t("actions.save") }}
          </LButton>
        </div>
      </div>
      <p v-else class="mb-0.5 text-sm break-all">
        {{ activity.comment.body }}
      </p>

      <div class="flex items-center gap-1.5 text-xs text-neutral-600">
        <time
          :datetime="dayjs(activity.created_at).toISOString()"
          :title="dayjs(activity.created_at).format('dddd, DD MMMM YYYY hh:mm')"
        >
          {{ dayjs(activity.created_at).fromNow() }}
        </time>
        <span v-if="activity.comment.is_edited">&middot; Edited</span>
        <div
          v-if="commentUpdateAuthor && !isEditing"
          class="hidden group-hover:flex items-center gap-1.5"
          @click="isEditing = !isEditing"
        >
          &middot;
          <button type="button" class="cursor-pointer">Edit comment</button>
        </div>
        <div
          v-if="allowDelete && commentDeleteAuthor"
          class="hidden group-hover:flex items-center gap-1.5"
        >
          &middot;
          <button
            type="button"
            class="cursor-pointer flex items-center gap-1.5 text-red-600"
            @click="openConfirmDialog = true"
          >
            <trash2-icon class="size-3" />
            Delete comment
          </button>

          <delete-comment-dialog
            :open="openConfirmDialog"
            :post-id="postId"
            :activity="activity"
            @close="(e) => (openConfirmDialog = e)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from "vue";
import dayjs from "dayjs";
import type { components } from "@logchimp/api-ts-types";
import { LockKeyhole, Trash2Icon } from "lucide-vue";
import relativeTime from "dayjs/plugin/relativeTime";
import type { AxiosError } from "axios";
import { useI18n } from "vue-i18n";

import { useUserStore } from "../../../store/user";
import { PostsEE } from "../../modules/posts";
import tokenError from "../../../utils/tokenError";

import { Avatar } from "../../../components/ui/Avatar";
import LTextarea from "../../../components/ui/input/LTextarea.vue";
import LButton from "../../../components/ui/Button.vue";
import { usePostActivityEEStore } from "../../store/postActivity";
import { useSettingsEEStore } from "../../store/settings";

const DeleteCommentDialog = defineAsyncComponent(
  () => import("./DeleteCommentDialog.vue"),
);

dayjs.extend(relativeTime);
const { permissions, getUserId } = useUserStore();
const { t } = useI18n();
const postActivityEEStore = usePostActivityEEStore();
const settingsEEStore = useSettingsEEStore();
const postsEEAPI = new PostsEE();

interface Props {
  postId: string;
  activity: components["schemas"]["PostActivityItem"];
  allowDelete?: boolean;
}
const props = defineProps<Props>();

const isLoading = ref(false);
const isEditing = ref(false);
const comment = ref(props.activity.comment.body);
const openConfirmDialog = ref(false);

const commentUpdateAuthor = computed(() => {
  if (
    props.activity.comment.is_internal &&
    !(
      settingsEEStore.license.hierarchy >= 2 &&
      permissions.includes("comment:create_internal")
    )
  )
    return false;

  const commentUpdateAny = permissions.includes("comment:update:any");
  const commentUpdateOwn = permissions.includes("comment:update:own");

  if (commentUpdateAny) return true;
  if (commentUpdateOwn) return props.activity.author.userId === getUserId;
  return false;
});

const commentDeleteAuthor = computed(() => {
  const commentDeleteAny = permissions.includes("comment:delete:any");
  const commentDeleteOwn = permissions.includes("comment:delete:own");

  if (commentDeleteAny) return true;
  if (commentDeleteOwn) return props.activity.author.userId === getUserId;
  return false;
});

async function updateCommentHandler() {
  if (!commentUpdateAuthor.value) return;
  if (!comment.value) return;
  if (isLoading.value) return;

  isLoading.value = true;
  try {
    const res = await postsEEAPI.UpdateComment(
      props.postId,
      props.activity.comment.id,
      {
        body: comment.value,
        is_internal: props.activity.comment.is_internal,
      },
    );

    postActivityEEStore.updatePostActivity(props.postId, {
      ...props.activity,
      comment: res.comment,
    });
    isEditing.value = false;
  } catch (error) {
    const err = error as AxiosError<
      components["schemas"]["GenericAPIErrorResponseBody"]
    >;
    tokenError(err);
  } finally {
    isLoading.value = false;
  }
}
</script>
