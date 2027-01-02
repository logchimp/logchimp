export interface IPostRoadmapChangeEvent {
  readonly postId: string;
  readonly roadmapId: string;
  readonly postTitle: string;
  readonly postSlug: string;
  readonly postDescription: string;
  readonly roadmapTitle: string;
  readonly roadmapColor: string;
}
