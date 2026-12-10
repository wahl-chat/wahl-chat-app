import {
  type Pose,
  REST_POSE,
  type Sample,
  type SlotTarget,
  classifyMove,
  dragPose,
  holdsPage,
  progress,
  releaseOutcome,
  releaseSpeed,
  swallowsClick,
} from '@/lib/stimmts/drag';
import { type RefObject, useEffect, useRef } from 'react';

/** Enough of the path to cover the speed window at any move rate. */
const KEPT_SAMPLES = 12;

/**
 * Writes a pose as CSS variables (`--x`, `--y`, `--scale`, `--tilt`,
 * `--shadow`, each after `prefix`), which the card's transform and the cast
 * keyframes read.
 */
export function writePose(el: HTMLElement, pose: Pose, prefix = ''): void {
  el.style.setProperty(`--${prefix}x`, `${pose.x.toFixed(2)}px`);
  el.style.setProperty(`--${prefix}y`, `${pose.y.toFixed(2)}px`);
  el.style.setProperty(`--${prefix}scale`, pose.scale.toFixed(4));
  el.style.setProperty(`--${prefix}tilt`, `${pose.tilt.toFixed(2)}deg`);
  el.style.setProperty(`--${prefix}shadow`, pose.shadow.toFixed(3));
}

/**
 * Lets a finger, pen or mouse drag the Stimmkarte down into the urn: the
 * card follows the pointer, and a release far or fast enough finishes the
 * cast, as does a tap that wobbled; anything else springs back. A press that
 * does not move is left to the click, which casts. Only a move that is
 * clearly upward is left to the page, to scroll.
 *
 * Native listeners, not React props: the page must be kept from scrolling
 * with a non-passive `touchmove`, which React cannot register, and the
 * following writes CSS variables instead of re-rendering on every move.
 */
export function useDrag({
  cardRef,
  dragRef,
  enabled,
  measure,
  onPress,
  onFinish,
}: {
  cardRef: RefObject<HTMLElement | null>;
  /** The card's wrapper: gets the pose variables and `data-held`. */
  dragRef: RefObject<HTMLElement | null>;
  /** False once a cast has started, or when there is nothing to cast. */
  enabled: boolean;
  /** Where the card lands; null when the urn is not on the page. */
  measure: () => SlotTarget | null;
  /** Called on first contact. */
  onPress?: () => void;
  /** Called on a release that finishes, with the pose and downward speed. */
  onFinish: (release: { pose: Pose; speed: number }) => void;
}): void {
  const callbacks = useRef({ measure, onPress, onFinish });
  callbacks.current = { measure, onPress, onFinish };

  useEffect(() => {
    const card = cardRef.current;
    if (!enabled || !card) {
      return;
    }
    let samples: Sample[] = [];
    let pointerId: number | null = null;
    let target: SlotTarget | null = null;
    let direction: 'undecided' | 'drag' | 'scroll' = 'undecided';
    let travel = 0;
    // The farthest the pointer got from the press: a tap is told from a
    // pull that came back by where it went, not where it ended.
    let reach = 0;
    // A drag is followed by a click the browser may send; the release has
    // already decided, so the click must not cast. A move that turned into a
    // scroll keeps its click: a phone sends none after a real scroll, so one
    // that comes is a tap that jittered upward.
    let swallowClick = false;

    const hold = () => dragRef.current?.setAttribute('data-held', '');
    const springBack = () => {
      const wrapper = dragRef.current;
      if (wrapper) {
        wrapper.removeAttribute('data-held');
        writePose(wrapper, REST_POSE);
      }
    };
    const record = (event: PointerEvent) => {
      samples.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
      if (samples.length > KEPT_SAMPLES) {
        samples = samples.slice(-KEPT_SAMPLES);
      }
    };
    const fromStart = (x: number, y: number) => {
      const start = samples[0];
      return start ? { dx: x - start.x, dy: y - start.y } : { dx: 0, dy: 0 };
    };
    const letGo = () => {
      if (pointerId !== null && card.hasPointerCapture?.(pointerId)) {
        card.releasePointerCapture(pointerId);
      }
      pointerId = null;
    };

    // The click, when one comes, is sent right after pointerup; a flag
    // still set a tick later belongs to a gesture that sent none.
    const clearSwallowSoon = () =>
      setTimeout(() => {
        swallowClick = false;
      }, 0);

    const onPointerDown = (event: PointerEvent) => {
      if (pointerId !== null) {
        return;
      }
      swallowClick = false;
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }
      callbacks.current.onPress?.();
      target = callbacks.current.measure();
      if (!target) {
        return;
      }
      pointerId = event.pointerId;
      samples = [];
      direction = 'undecided';
      travel = 0;
      reach = 0;
      record(event);
      card.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId || !target) {
        return;
      }
      record(event);
      const { dx, dy } = fromStart(event.clientX, event.clientY);
      reach = Math.max(reach, Math.hypot(dx, dy));
      if (direction === 'undecided') {
        direction = classifyMove(dx, dy);
        if (direction === 'drag') {
          swallowClick = true;
        }
        if (direction === 'scroll') {
          letGo();
          return;
        }
        if (direction === 'drag') {
          hold();
        }
      }
      if (direction === 'drag' && dragRef.current) {
        travel = Math.max(0, dy);
        writePose(dragRef.current, dragPose(travel, target));
      }
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId || !target) {
        return;
      }
      record(event);
      pointerId = null;
      clearSwallowSoon();
      const speed = releaseSpeed(samples);
      const { dx, dy } = fromStart(event.clientX, event.clientY);
      reach = Math.max(reach, Math.hypot(dx, dy));
      const outcome = releaseOutcome({
        moved: direction !== 'undecided',
        dragging: direction === 'drag',
        p: progress(travel, target.drop),
        speed,
        reach,
      });
      if (outcome === 'finish') {
        // `data-held` stays, so no spring transition runs under the finish.
        callbacks.current.onFinish({ pose: dragPose(travel, target), speed });
      } else if (outcome === 'spring') {
        springBack();
      }
    };
    const onPointerLost = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) {
        return;
      }
      pointerId = null;
      clearSwallowSoon();
      springBack();
    };
    const onTouchMove = (event: TouchEvent) => {
      if (pointerId === null || direction === 'scroll') {
        return;
      }
      const touch = event.touches[0];
      if (!touch) {
        return;
      }
      const { dx, dy } = fromStart(touch.clientX, touch.clientY);
      // Even inside the slop: a browser may start scrolling there, and then
      // no longer lets the page stop it. Holding the page also keeps
      // pull-to-refresh from starting. The card's `touch-action` says the
      // same, but iOS Safari and Firefox ignore `pan-down`.
      if (direction === 'drag' || holdsPage(dx, dy)) {
        event.preventDefault();
      }
    };
    const onClick = (event: MouseEvent) => {
      if (swallowsClick(swallowClick, event)) {
        swallowClick = false;
        event.stopPropagation();
        event.preventDefault();
      }
    };

    card.addEventListener('pointerdown', onPointerDown);
    card.addEventListener('pointermove', onPointerMove);
    card.addEventListener('pointerup', onPointerUp);
    card.addEventListener('pointercancel', onPointerLost);
    card.addEventListener('lostpointercapture', onPointerLost);
    card.addEventListener('touchmove', onTouchMove, { passive: false });
    card.addEventListener('click', onClick, { capture: true });
    return () => {
      card.removeEventListener('pointerdown', onPointerDown);
      card.removeEventListener('pointermove', onPointerMove);
      card.removeEventListener('pointerup', onPointerUp);
      card.removeEventListener('pointercancel', onPointerLost);
      card.removeEventListener('lostpointercapture', onPointerLost);
      card.removeEventListener('touchmove', onTouchMove);
      card.removeEventListener('click', onClick, { capture: true });
    };
  }, [cardRef, dragRef, enabled]);
}
