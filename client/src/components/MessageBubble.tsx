import { Check, CheckCheck, Clock, SmilePlus } from 'lucide-react';
import { useState } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import LinkifiedText from '~/components/LinkifiedText';
import RenderAttachment from '~/components/RenderAttachment';
import { useLongPress } from '~/hooks/useLongPress';
import { fileUrl } from '~/lib/api';
import type { Message, ReactionEmoji } from '~/types';
import { fileFormat } from '~/utils/files';
import { formatClock } from '~/utils/format';
import { REACTION_EMOJIS, myReactionOf, summarizeReactions } from '~/utils/reactions';

interface MessageBubbleProps {
	message: Message;
	/** sent by me, so it sits on the right */
	mine: boolean;
	/** first bubble of a group: draws the pointed tail */
	showTail: boolean;
	continuesGroup: boolean;
	me: string;
	onRetry: (id: string) => void;
	onReact: (messageId: string, emoji: ReactionEmoji) => void;
}

/**
 * One message: the bubble (attachments, text, time, ticks), the reaction picker and the reaction chips.
 * The picker opens on hover (the small smiley in the bubble's corner) or with a long press on a touch screen.
 */
export const MessageBubble = ({ message, mine, showTail, continuesGroup, me, onRetry, onReact }: MessageBubbleProps) => {
	const [pickerOpen, setPickerOpen] = useState(false);
	const reactions = summarizeReactions(message.reactions, me);
	const myEmoji = myReactionOf(message.reactions, me);
	const longPress = useLongPress(() => setPickerOpen(true));

	return (
		<div className={`flex ${mine ? 'justify-end' : 'justify-start'} ${continuesGroup ? '!mt-1' : ''}`}>
			<div className={`flex max-w-[85%] flex-col lg:max-w-2xl ${mine ? 'items-end' : 'items-start'}`}>
				<div
					{...longPress}
					className={`group relative w-fit max-w-full rounded-xl border px-4 py-3 shadow-sm ${
						mine ? 'border-[#FFE1FE] bg-[#FFE1FE] text-black' : 'border-gray-200 bg-white text-gray-900'
					} ${showTail ? (mine ? 'rounded-tr-none' : 'rounded-tl-none') : ''}`}
				>
					{/* Pointed tail at the top corner on the sender's side: 8 px stick out into the list's padding and 2 px lie over the bubble's border */}
					{showTail &&
						(mine ? (
							<svg aria-hidden width='10' height='12' viewBox='0 0 10 12' className='pointer-events-none absolute' style={{ top: -1, right: -9 }}>
								<path d='M0 0 H10 L2 12 H0 Z' fill='#FFE1FE' />
							</svg>
						) : (
							<svg aria-hidden width='10' height='12' viewBox='0 0 10 12' className='pointer-events-none absolute' style={{ top: -1, left: -9 }}>
								<path d='M10 0 H0 L8 12 H10 Z' fill='#FFFFFF' />
								{/* the bubble's grey border, continued around the tail */}
								<path d='M10 0.5 H0.9 L8.5 12' fill='none' stroke='#E5E7EB' strokeWidth='1' />
							</svg>
						))}
					{message.attachments?.map((attachment, index) => (
						<div className='mb-2 max-w-[100%]' key={index}>
							<RenderAttachment file={fileFormat(attachment.url, attachment.kind)} url={fileUrl(attachment.url)} name={attachment.name} />
						</div>
					))}
					{/* A very long word (or link) breaks inside the bubble instead of running out of it */}
					{message.content && <LinkifiedText className='whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] sm:text-base' text={message.content.trim()} />}
					<div className={`mt-1 flex items-center justify-end gap-1 text-right text-[10px] ${mine ? 'text-black/60' : 'text-gray-400'}`}>
						<span>{formatClock(message.createdAt)}</span>
						{mine && (
							<span>
								{message.status === 'sending' && <Clock className='inline h-3 w-3 text-gray-500' />}
								{message.status === 'failed' && (
									<button type='button' onClick={() => onRetry(message._id)} className='font-medium text-red-600 underline'>
										Not sent, tap to retry
									</button>
								)}
								{(!message.status || message.status === 'sent') && <Check className='inline h-3 w-3 text-gray-500' />}
								{message.status === 'delivered' && <CheckCheck className='inline h-3.5 w-3.5 text-gray-500' />}
								{message.status === 'read' && <CheckCheck className='inline h-3.5 w-3.5 text-sky-500' />}
							</span>
						)}
						{/* Hover (desktop) or long press (touch) opens the picker; keyboard users tab to it */}
						<DropdownMenu open={pickerOpen} onOpenChange={setPickerOpen}>
							<DropdownMenuTrigger asChild>
								<button
									type='button'
									aria-label={`React to this message${myEmoji ? ` (you picked ${myEmoji})` : ''}`}
									title='React'
									className={`rounded-full p-0.5 opacity-0 outline-none transition-opacity focus-visible:opacity-100 group-hover:opacity-100 ${
										mine ? 'text-black/40 hover:text-black/70' : 'text-gray-400 hover:text-gray-600'
									}`}
								>
									<SmilePlus className='h-3.5 w-3.5' />
								</button>
							</DropdownMenuTrigger>
							<DropdownMenuContent
								side='top'
								align={mine ? 'end' : 'start'}
								sideOffset={8}
								className='flex gap-0.5 rounded-full border-purple-100 bg-white p-1.5 shadow-lg'
							>
								{REACTION_EMOJIS.map((emoji) => (
									<DropdownMenuItem
										key={emoji}
										aria-label={`React with ${emoji}`}
										title={`React with ${emoji}`}
										onSelect={() => onReact(message._id, emoji)}
										className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full p-0 text-xl leading-none outline-none transition-transform hover:scale-110 focus:bg-purple-50 focus:text-inherit ${
											myEmoji === emoji ? 'bg-purple-100' : ''
										}`}
									>
										{emoji}
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</div>

				{/* Who reacted with what, under the bubble. A chip is a button: it adds or removes my reaction with that emoji */}
				{reactions.length > 0 && (
					<div className={`mt-1 flex flex-wrap gap-1 ${mine ? 'justify-end' : 'justify-start'}`}>
						{reactions.map(({ emoji, count, mine: iReacted }) => (
							<button
								key={emoji}
								type='button'
								onClick={() => onReact(message._id, emoji)}
								aria-pressed={iReacted}
								aria-label={`${emoji} ${count} ${count === 1 ? 'reaction' : 'reactions'}${iReacted ? ', including yours' : ''}. ${iReacted ? 'Remove my reaction' : 'React with the same emoji'}`}
								className={`flex h-6 items-center gap-1 rounded-full border px-2 shadow-sm transition-colors ${
									iReacted ? 'border-[#641368] bg-purple-50 text-[#641368]' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
								}`}
							>
								<span className='text-sm leading-none'>{emoji}</span>
								<span className='text-[11px] font-semibold tabular-nums'>{count}</span>
							</button>
						))}
					</div>
				)}
			</div>
		</div>
	);
};
