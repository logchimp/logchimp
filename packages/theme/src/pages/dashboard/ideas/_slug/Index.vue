<template>
  <div
    :class="[
      'flex-1',
      {
        'flex items-center': loading || errorCode,
      },
    ]"
  >
    <Dashboard404 v-if="errorCode === 'POST_NOT_FOUND'">
      {{ t("errors.post_not_found") }}
    </Dashboard404>
    <LoaderContainer v-else-if="loading" />
    <DashboardPostViewer
      v-else-if="post.postId"
      :post="post"
      @updated="handlePostUpdated"
    />
    <Dashboard500 v-else>
      {{ t("errors.something_went_wrong") }}
    </Dashboard500>
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent, onMounted, reactive, ref } from "vue";
import { useHead } from "@unhead/vue";
import type { components } from "@logchimp/api-ts-types";
import { useI18n } from "vue-i18n";
import type { AxiosError } from "axios";

// modules
import { router } from "../../../../router";
import { PostsAPI } from "../../../../modules/posts";

// components
import Dashboard404 from "../../../../components/dashboard/404.vue";
import Dashboard500 from "../../../../components/dashboard/500.vue";
import LoaderContainer from "../../../../components/ui/LoaderContainer.vue";

const DashboardPostViewer = defineAsyncComponent(
  () => import("../../../../components/dashboard/posts/PostViewer.vue"),
);

const { t } = useI18n();
const postsAPI = new PostsAPI();
const errorCode = ref<string | undefined>();
const loading = ref<boolean>(false);
const post = reactive<components["schemas"]["DashboardPost"]>({
  postId: "",
  title: "",
  slug: "",
  slugId: "",
  contentMarkdown: "",
  updatedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  author: {
    userId: "",
    name: "",
    username: "",
    avatar: "",
  },
  board: {
    boardId: "",
    name: "",
    url: "",
    color: "",
    createdAt: new Date().toISOString(),
  },
  roadmap: {
    id: "",
    name: "",
    url: "",
    color: "",
  },
  voters: {
    votes: [],
    votesCount: 0,
    viewerVote: undefined,
  },
});

async function postBySlug(slug: string) {
  loading.value = true;
  errorCode.value = undefined;

  try {
    const response = await postsAPI.GetPostBySlug(slug);
    Object.assign(post, response.post);
  } catch (error) {
    const err = error as AxiosError<
      components["schemas"]["GenericAPIErrorResponseBody"]
    >;
    console.error(err);
    errorCode.value = err.response?.data.code;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  const route = router.currentRoute.value;
  const slugParam = (route.params.slug || "").toString();
  if (slugParam) {
    postBySlug(slugParam);
  } else {
    router.push("/dashboard/ideas");
  }
});

function handlePostUpdated(
  updatedPost: components["schemas"]["DashboardPost"],
) {
  Object.assign(post, updatedPost);
}

useHead({
  title: () => `${post.title ? `${post.title} • ` : ""}Post • Dashboard`,
});

defineOptions({
  name: "DashboardIdeasView",
});
</script>
