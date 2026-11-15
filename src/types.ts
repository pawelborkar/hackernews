export interface HNComment {
  id: number;
  author: string;
  created_at_i: number;
  text: string;
  children: HNComment[];
}
export interface Story {
  id: number;
  objectID?: string;
  title: string;
  url?: string;
  author?: string;
  points: number;
  num_comments: number;
  created_at_i?: number;
  domain?: string;
  text?: string;
  type?: string;
  parent?: number;
  children?: HNComment[];
  story_id?: number | string;
  story_title?: string;
  parent_id?: number;
  comment_text?: string;
}
export interface UserProfile {
  id: string;
  username?: string;
  created: number | null;
  karma: number;
  about: string;
  submittedCount: number | null;
  isLocal?: boolean;
}
export const FEEDS = [
  'top',
  'new',
  'past',
  'comments',
  'ask',
  'show',
  'saved',
] as const;
export type Feed = (typeof FEEDS)[number];
export type ProfileTab = 'submissions' | 'comments' | 'saved' | 'upvoted';
export type Route =
  | { kind: 'feed'; feed: Feed }
  | { kind: 'item'; id: number; anchor?: string }
  | { kind: 'profile'; username: string; tab: ProfileTab };
export interface FeedPage {
  stories: Story[];
  hasMore: boolean;
}
export interface DataClient {
  feedPage(
    feed: string,
    page?: number,
    settings?: { force?: boolean },
  ): Promise<FeedPage>;
  peekFeedPage(feed: string, page?: number): FeedPage | undefined;
  feed(
    feed: string,
    page?: number,
    settings?: { force?: boolean },
  ): Promise<Story[]>;
  thread(id: number | string, settings?: { force?: boolean }): Promise<Story>;
  user(username: string, settings?: { force?: boolean }): Promise<UserProfile>;
  userActivity(
    username: string,
    type?: string,
    page?: number,
    settings?: { force?: boolean },
  ): Promise<Story[]>;
  peekFeed(feed: string, page?: number): Story[] | undefined;
  peekThread(id: number | string): Story | undefined;
  peekUser(username: string): UserProfile | undefined;
  prefetchThread(id: number | string): void;
}
