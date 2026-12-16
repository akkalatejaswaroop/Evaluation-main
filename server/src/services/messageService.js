const mongoose = require('mongoose');
const Chat = require('../models/chat.model');
const Message = require('../models/message.model');
const { toMessageDto } = require('../utils/messageDto');
const { emitToUser, isOnline } = require('../socket/realtime');
const { otherParticipant } = require('../utils/chatAccess');
const { isReactionEmoji } = require('../utils/reactions');

const STATUS_RANK = { sent: 0, delivered: 1, read: 2 };

/**
 * Saves a message and delivers it live.
 *  - `id`: the id the sender's app made up, so the sender, the database and the receiver all use the same one (and a retry
 *    of the same message can't be saved twice)
 *  - the sender's other open apps get `messageSent` (the sending app uses it to show the first tick),
 *    the receiver's apps get `newMessageReceived`
 */
const createMessage = async ({ chat, senderId, id, content = '', attachments = [] }) => {
	const _id = id && mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(id) : new mongoose.Types.ObjectId();

	let message = await Message.findById(_id);
	if (message) {
		// A retry of a message that was already saved: nothing new to store, tell the sender again
		if (String(message.sender) !== String(senderId)) throw new Error('Message id already used');
	} else {
		message = await Message.create({ _id, chat: chat._id, sender: senderId, content, attachments });
		await Chat.updateOne({ _id: chat._id }, { $set: { lastActivityAt: message.createdAt } });
	}

	const dto = toMessageDto(message);
	const receiverId = otherParticipant(chat, senderId);
	emitToUser(senderId, 'messageSent', dto);
	emitToUser(receiverId, 'newMessageReceived', dto);
	return { message, dto };
};

/** Moves messages forward to `status` (never backwards) and tells their senders. Returns the ids that changed. */
const advanceStatus = async ({ chatId, receiverId, messageIds, status }) => {
	const filter = {
		chat: chatId,
		sender: { $ne: receiverId },
		status: { $in: Object.keys(STATUS_RANK).filter((s) => STATUS_RANK[s] < STATUS_RANK[status]) },
	};
	if (messageIds) filter._id = { $in: messageIds.filter((id) => mongoose.isValidObjectId(id)) };

	const rows = await Message.find(filter, { _id: 1, sender: 1 }).lean();
	if (!rows.length) return [];
	await Message.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { status } });

	const bySender = new Map();
	for (const row of rows) {
		const key = String(row.sender);
		bySender.set(key, [...(bySender.get(key) || []), String(row._id)]);
	}
	for (const [senderId, ids] of bySender) {
		emitToUser(senderId, 'messages_status', { chatId: String(chatId), messageIds: ids, status });
	}
	return rows.map((r) => String(r._id));
};

/**
 * Adds, changes or removes one person's reaction to a message in `chat`.
 * One reaction per person: the same emoji again removes it, a different emoji replaces it.
 * The write only lands if the stored reactions are still the ones that were read (compare and set), so two people
 * reacting at the same moment cannot overwrite each other and one person cannot end up with two reactions.
 * Tells both people live; returns `{ chatId, messageId, reactions }`, or null when the message is not in the chat.
 */
const setReaction = async ({ chat, messageId, userId, emoji }) => {
	if (!isReactionEmoji(emoji)) throw new Error('Unknown reaction');
	if (!mongoose.isValidObjectId(messageId)) return null;
	const me = String(userId);

	for (let attempt = 0; attempt < 3; attempt++) {
		const message = await Message.findOne({ _id: messageId, chat: chat._id }, { reactions: 1 }).lean();
		if (!message) return null;

		const before = message.reactions || [];
		const mine = before.find((r) => String(r.user) === me);
		const others = before.filter((r) => String(r.user) !== me);
		const after = mine && mine.emoji === emoji ? others : [...others, { user: userId, emoji }];

		const updated = await Message.findOneAndUpdate({ _id: message._id, reactions: before }, { $set: { reactions: after } }, { new: true, projection: { reactions: 1 } }).lean();
		if (!updated) continue; // someone else reacted to the same message in between: read it again and retry

		const result = {
			chatId: String(chat._id),
			messageId: String(message._id),
			reactions: (updated.reactions || []).map((r) => ({ user: String(r.user), emoji: r.emoji })),
		};
		// Both people, because the reaction shows on my other open apps too
		emitToUser(userId, 'reactionUpdated', result);
		emitToUser(otherParticipant(chat, userId), 'reactionUpdated', result);
		return result;
	}
	throw new Error('Could not save the reaction, please try again');
};

module.exports = { createMessage, advanceStatus, setReaction, isOnline };
