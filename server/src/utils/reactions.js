// The emoji the picker offers. The web app keeps the same list in client/src/utils/reactions.ts;
// the server keeps the final say, so a hand-made payload cannot store arbitrary text as a reaction.
const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉'];

const isReactionEmoji = (value) => typeof value === 'string' && REACTION_EMOJIS.includes(value);

module.exports = { REACTION_EMOJIS, isReactionEmoji };
