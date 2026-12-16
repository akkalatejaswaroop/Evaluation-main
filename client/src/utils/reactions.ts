import type { Reaction, ReactionEmoji } from '~/types';

/** Same list as server/src/utils/reactions.js: the picker and the server must agree on what is allowed */
export const REACTION_EMOJIS: ReactionEmoji[] = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉'];

export interface ReactionSummary {
	emoji: ReactionEmoji;
	count: number;
	/** I am one of the people behind this count */
	mine: boolean;
}

/** The reactions of a message grouped by emoji, biggest group first, so the bubble shows "👍 2  ❤️ 1" */
export const summarizeReactions = (reactions: Reaction[] | undefined, me: string): ReactionSummary[] => {
	const groups = new Map<ReactionEmoji, ReactionSummary>();
	for (const reaction of reactions || []) {
		const group = groups.get(reaction.emoji) || { emoji: reaction.emoji, count: 0, mine: false };
		group.count += 1;
		group.mine = group.mine || reaction.user === me;
		groups.set(reaction.emoji, group);
	}
	return [...groups.values()].sort((a, b) => b.count - a.count);
};

/** The emoji I picked on this message, if any (one reaction per person) */
export const myReactionOf = (reactions: Reaction[] | undefined, me: string): ReactionEmoji | undefined =>
	(reactions || []).find((r) => r.user === me)?.emoji;

/**
 * What my reactions become if I press `emoji`: the same emoji again removes mine, a different one replaces it.
 * Used for the instant (optimistic) update; the server applies the same rule.
 */
export const withMyReaction = (reactions: Reaction[] | undefined, me: string, emoji: ReactionEmoji): Reaction[] => {
	const others = (reactions || []).filter((r) => r.user !== me);
	const mine = (reactions || []).find((r) => r.user === me);
	return mine?.emoji === emoji ? others : [...others, { user: me, emoji }];
};
