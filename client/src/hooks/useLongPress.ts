import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 10;

/**
 * Long-press on a touch screen or with a pen, without a library.
 * A mouse has hover instead, so holding the button down with a mouse does nothing; moving the finger cancels the press.
 * Returns the pointer handlers to put on the element that should react to the press.
 */
export const useLongPress = (onLongPress: () => void) => {
	const timer = useRef<ReturnType<typeof setTimeout>>();
	const origin = useRef<{ x: number; y: number } | null>(null);

	const cancel = useCallback(() => {
		clearTimeout(timer.current);
		origin.current = null;
	}, []);

	const onPointerDown = useCallback(
		(e: ReactPointerEvent) => {
			if (e.pointerType === 'mouse') return;
			origin.current = { x: e.clientX, y: e.clientY };
			clearTimeout(timer.current);
			timer.current = setTimeout(() => {
				origin.current = null;
				onLongPress();
			}, LONG_PRESS_MS);
		},
		[onLongPress]
	);

	// Scrolling or swiping across the bubble is not a long press
	const onPointerMove = useCallback(
		(e: ReactPointerEvent) => {
			const from = origin.current;
			if (!from) return;
			if (Math.abs(e.clientX - from.x) > MOVE_TOLERANCE_PX || Math.abs(e.clientY - from.y) > MOVE_TOLERANCE_PX) cancel();
		},
		[cancel]
	);

	useEffect(() => () => clearTimeout(timer.current), []);

	return { onPointerDown, onPointerMove, onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel };
};
