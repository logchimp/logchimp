<template>
  <div class="flex items-start mb-5 last:mb-0">
    <vote
      :post-id="postData.postId"
      :votes-count="postData.voters.votesCount"
      :is-voted="isVoted"
      @update-voters="updateVoters"
    />
    <div>
      <router-link
        data-test="post-link"
        :to="`${dashboardUrl}/posts/${encodeURIComponent(postData.slug)}`"
      >
        <div
          data-testid="title"
          class="text-(--color-text-black) text-xl font-medium break-all"
        >
          {{ postData.title }}
        </div>
      </router-link>
      <p
        v-if="postData.roadmap?.id"
        class="mt-1 uppercase font-medium text-sm break-all"
        :style="{
          color: `#${postData.roadmap.color}`,
        }"
      >
        {{ postData.roadmap.name }}
      </p>
      <p
        v-if="postData.contentMarkdown"
        data-test="post-description"
        class="mt-2 text-(--color-gray-40)"
      >
        {{ useTrim(postData.contentMarkdown, 120, "...") }}
      </p>
      <board-badge
        v-if="postData.board?.boardId && showBoard"
        class="mt-2.5"
        :name="postData.board.name"
        :color="postData.board.color"
        :url="postData.board.url"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { components } from "@logchimp/api-ts-types";

import { useTrim } from "../../hooks";

// components
import Vote from "../vote/Vote.vue";
import BoardBadge from "../../ee/components/boards/BoardBadge.vue";

interface Props {
  post: components["schemas"]["Post"];
  dashboard?: boolean;
  showBoard?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  dashboard: false,
  showBoard: true,
});

const postData = ref(props.post);
const dashboardUrl = computed(() => (props.dashboard ? "/dashboard" : ""));
const isVoted = computed<boolean>(() =>
  Boolean(props.post.voters?.viewerVote?.voteId),
);

function updateVoters(voters: components["schemas"]["PostVote"]) {
  postData.value.voters.votesCount = voters.votesCount;
  postData.value.voters.viewerVote = voters.viewerVote;
}
</script>
