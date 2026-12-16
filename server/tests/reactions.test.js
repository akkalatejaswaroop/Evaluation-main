const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

let t, ann, bob, cat, chatId, messageId;

/** Resolves true when `event` does NOT arrive within `ms` (used to prove a stranger changed nothing) */
const silentFor = async (socket, event, ms = 250) => {
	let heard = false;
	const listener = () => (heard = true);
	socket.on(event, listener);
	await new Promise((r) => setTimeout(r, ms));
	socket.off(event, listener);
	return !heard;
};

const emitAck = (socket, event, payload) => new Promise((r) => socket.emit(event, payload, r));

before(async () => {
	t = await startTestServer();
	[ann, bob, cat] = [await t.register('Ann'), await t.register('Bob'), await t.register('Cat')];
	chatId = (await t.api('POST', '/chats', { token: ann.token, body: { userId: bob.user._id } })).body.chat._id;

	const a = await t.socketFor(ann.token);
	messageId = '65f00000000000000000aa01';
	await emitAck(a, 'newMessage', { chatId, message: 'hi Bob', _id: messageId });
});
after(() => t.stop());

test('a reaction reaches the other person live and is stored on the message', async () => {
	const [a, b] = [await t.socketFor(ann.token), await t.socketFor(bob.token)];
	const bGets = t.waitFor(b, 'reactionUpdated');
	const ack = await emitAck(a, 'reactToMessage', { chatId, messageId, emoji: '👍' });
	const live = await bGets;

	assert.equal(ack.ok, true);
	assert.deepEqual(ack.reactions, [{ user: ann.user._id, emoji: '👍' }]);
	assert.deepEqual(live, { chatId, messageId, reactions: [{ user: ann.user._id, emoji: '👍' }] });

	// after a reload the reaction is still there
	const page = (await t.api('GET', `/messages/${chatId}`, { token: bob.token })).body;
	const message = page.messages.find((m) => m._id === messageId);
	assert.deepEqual(message.reactions, [{ user: ann.user._id, emoji: '👍' }]);
});

test('one reaction per person: another emoji replaces mine, the same emoji removes it', async () => {
	const a = await t.socketFor(ann.token);
	// My own reaction changes do not add a second entry for me
	const replaced = await emitAck(a, 'reactToMessage', { chatId, messageId, emoji: '🎉' });
	assert.deepEqual(replaced.reactions, [{ user: ann.user._id, emoji: '🎉' }]);

	const removed = await emitAck(a, 'reactToMessage', { chatId, messageId, emoji: '🎉' });
	assert.deepEqual(removed.reactions, []);

	// Bob's reaction is added next to mine, not instead of it
	const again = await emitAck(a, 'reactToMessage', { chatId, messageId, emoji: '🔥' });
	assert.deepEqual(again.reactions, [{ user: ann.user._id, emoji: '🔥' }]);
	const b = await t.socketFor(bob.token);
	const both = await emitAck(b, 'reactToMessage', { chatId, messageId, emoji: '👍' });
	assert.equal(both.reactions.length, 2);
	assert.deepEqual(
		both.reactions.map((r) => `${r.user}:${r.emoji}`).sort(),
		[`${ann.user._id}:🔥`, `${bob.user._id}:👍`].sort()
	);
});

test('a stranger cannot react, and the message does not change', async () => {
	const c = await t.socketFor(cat.token);
	const outsider = await emitAck(c, 'reactToMessage', { chatId, messageId, emoji: '😂' });
	assert.deepEqual(outsider, { ok: false, error: 'Chat not found' });

	// Cat may not even open a chat of her own with a message id from Ann and Bob's chat
	const otherChat = (await t.api('POST', '/chats', { token: cat.token, body: { userId: bob.user._id } })).body.chat._id;
	const wrongChat = await emitAck(c, 'reactToMessage', { chatId: otherChat, messageId, emoji: '😂' });
	assert.deepEqual(wrongChat, { ok: false, error: 'Message not found' });

	const page = (await t.api('GET', `/messages/${chatId}`, { token: ann.token })).body;
	assert.deepEqual(
		page.messages.find((m) => m._id === messageId).reactions.map((r) => r.emoji).sort(),
		['👍', '🔥']
	);
});

test('an emoji the server does not know, or a message that is not there, is refused', async () => {
	const a = await t.socketFor(ann.token);
	const b = await t.socketFor(bob.token);
	const wrong = await emitAck(a, 'reactToMessage', { chatId, messageId, emoji: '<script>' });
	assert.deepEqual(wrong, { ok: false, error: 'Unknown reaction' });

	const missing = await emitAck(a, 'reactToMessage', { chatId, messageId: '65f00000000000000000ffff', emoji: '👍' });
	assert.deepEqual(missing, { ok: false, error: 'Message not found' });
	assert.equal(await silentFor(b, 'reactionUpdated'), true);
});

test('a reaction is not a new message: the chat list preview and the ticks stay as they were', async () => {
	const a = await t.socketFor(ann.token);
	const b = await t.socketFor(bob.token);
	const id = '65f00000000000000000aa02';
	await emitAck(a, 'newMessage', { chatId, message: 'last one', _id: id });
	await new Promise((r) => setTimeout(r, 200)); // let the ticks settle (Bob's app says "delivered" right away)
	const before = (await t.api('GET', '/chats', { token: bob.token })).body.chats.find((c) => c._id === chatId);

	await emitAck(b, 'reactToMessage', { chatId, messageId: id, emoji: '❤️' });

	const after = (await t.api('GET', '/chats', { token: bob.token })).body.chats.find((c) => c._id === chatId);
	assert.equal(after.lastMessage._id, id);
	assert.equal(after.lastMessage.content, 'last one');
	assert.equal(after.lastMessage.status, before.lastMessage.status);
	assert.equal(after.unreadCount, before.unreadCount);
	assert.equal(after.lastActivityAt, before.lastActivityAt);
});

test('two tabs of the same person end up with the same reactions', async () => {
	const [tabA, tabB] = [await t.socketFor(ann.token), await t.socketFor(ann.token)];
	const secondTabGets = t.waitFor(tabB, 'reactionUpdated');
	const ack = await emitAck(tabA, 'reactToMessage', { chatId, messageId, emoji: '😮' });
	assert.deepEqual(await secondTabGets, { chatId, messageId, reactions: ack.reactions });
	assert.equal(ack.reactions.filter((r) => r.user === ann.user._id).length, 1);
});
