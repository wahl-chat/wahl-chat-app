/**
 * The maths of dragging the Stimmkarte into the urn: where the card sits
 * under the finger, when a release finishes the cast, how long the finish
 * takes, and how it slides through the slot. Pure, so the feel of the
 * gesture is pinned by tests.
 */

/** One point of a finger's path: time in ms, position in client px. */
export type Sample = { t: number; x: number; y: number };

/** A measured rectangle, as `getBoundingClientRect()` gives it. */
export type Box = { left: number; top: number; width: number; height: number };

/**
 * Where the card lands on the slot, relative to where it rests: across by
 * `dx`, down by `drop` (both px), shrunk to `scale`.
 */
export type SlotTarget = { dx: number; drop: number; scale: number };

/** The card's transform while dragged: px, px, factor, degrees, 0–1. */
export type Pose = {
  x: number;
  y: number;
  scale: number;
  tilt: number;
  shadow: number;
};

export const REST_POSE: Pose = { x: 0, y: 0, scale: 1, tilt: 0, shadow: 0 };

/** A pointer that moves less than this is still undecided, or tapping (px). */
export const DRAG_SLOP = 8;
/**
 * Released past this share of the way, the card goes in. Low, since there is
 * nothing else to do with the card: a shorter pull is meant just as much.
 */
export const FINISH_PROGRESS = 0.35;
/** A pull at least this fast (px/ms) finishes from a shorter distance... */
export const FLICK_SPEED = 0.6;
/** ...but not from less than this share of the way. */
export const FLICK_MIN_PROGRESS = 0.1;
/**
 * A press that never got farther than this from where it started is a tap,
 * even though it moved past the slop (px). Phones send no click after such a
 * wobble, so the release casts the card itself. A pull that went farther and
 * came back is not a tap: that is the card being put back.
 */
export const TAP_WOBBLE = 24;
/**
 * An upward move under this is the jitter of a finger landing, not a scroll
 * (px). It decides the whole gesture, so it must not let the page go early.
 */
const UPWARD_JITTER = 4;
/** The finish after a drag carries its speed, within these bounds (ms). */
export const MIN_FINISH_MS = 120;
export const MAX_FINISH_MS = 300;
/** A tap, click or Enter has no speed, so it finishes in a fixed time. */
export const TAP_FINISH_MS = 450;
/** The tilt halfway down, where the card is lifted most. */
export const MAX_TILT_DEG = 4;

/** Only the end of the gesture sets its speed (ms). */
const SPEED_WINDOW_MS = 80;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Where the card ends: centred on the slot, shrunk to its width, its bottom
 * edge resting just above it. Measured, so it lands wherever the layout puts
 * the urn.
 */
export function slotTarget(from: Box, to: Box): SlotTarget {
  const scale = to.width / from.width;
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const drop =
    to.top - 2 - (from.height * scale) / 2 - (from.top + from.height / 2);
  return { dx, drop, scale };
}

/**
 * How far along the way to the slot the card is, 0–1. A slot that does not
 * sit below the card counts as reached, so nothing divides by zero.
 */
export function progress(travel: number, drop: number): number {
  if (drop <= 0) {
    return 1;
  }
  return clamp(travel / drop, 0, 1);
}

/**
 * The card under a finger that has moved `travel` px down. It follows the
 * finger exactly and, the nearer the slot, moves over to it and shrinks to
 * its width. Tilt and shadow peak halfway and are gone at the landing, so
 * the card enters the slot straight and the slot's clip never cuts a shadow.
 */
export function dragPose(travel: number, target: SlotTarget): Pose {
  const p = progress(travel, target.drop);
  const lift = Math.sin(Math.PI * p);
  return {
    x: target.dx * p,
    y: clamp(travel, 0, Math.max(target.drop, 0)),
    scale: 1 + (target.scale - 1) * p,
    tilt: MAX_TILT_DEG * lift,
    shadow: lift,
  };
}

/**
 * The downward speed at release in px/ms. Only the end of the gesture
 * counts, so a slow start with a quick finish still finishes. When the last
 * window holds a single sample (a quick pull with few move events), the
 * sample before it starts the measurement.
 */
export function releaseSpeed(samples: readonly Sample[]): number {
  const last = samples.at(-1);
  if (!last || samples.length < 2) {
    return 0;
  }
  let start = samples.findIndex((s) => s.t >= last.t - SPEED_WINDOW_MS);
  if (start === samples.length - 1) {
    start -= 1;
  }
  const first = samples[start];
  const dt = last.t - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

/**
 * Whether a move so far (from the press) must keep the page from scrolling:
 * every move but a clearly upward one, which is the page being scrolled down
 * to what follows. Asked from the very first move, since once a browser
 * starts to scroll it no longer lets the page stop it; a start that is
 * sideways or diagonal is still a drag, as a thumb rarely starts straight
 * down. Upward, the sideways part does not count: the card only moves down,
 * so a thumb sweeping up at a slant can only be scrolling.
 */
export function holdsPage(dx: number, dy: number): boolean {
  if (dx === 0 && dy === 0) {
    return false;
  }
  return dy > -UPWARD_JITTER;
}

/**
 * What a move from the press is: too small to tell yet, a drag toward the
 * urn, or a move up, which is left to the page to scroll.
 */
export function classifyMove(
  dx: number,
  dy: number,
): 'undecided' | 'drag' | 'scroll' {
  if (Math.hypot(dx, dy) <= DRAG_SLOP) {
    return 'undecided';
  }
  return holdsPage(dx, dy) ? 'drag' : 'scroll';
}

/**
 * What a release does: an unmoved press is left to the click; a drag that
 * went far or fast enough finishes, and so does one that never left its
 * start, which was a tap; anything else springs back. `reach` is the
 * farthest the pointer got from the press (px).
 */
export function releaseOutcome({
  moved,
  dragging,
  p,
  speed,
  reach,
}: {
  moved: boolean;
  dragging: boolean;
  p: number;
  speed: number;
  reach: number;
}): 'tap' | 'finish' | 'spring' {
  if (!moved) {
    return 'tap';
  }
  const finishes =
    p > FINISH_PROGRESS ||
    (speed >= FLICK_SPEED && p > FLICK_MIN_PROGRESS) ||
    reach <= TAP_WOBBLE;
  return dragging && finishes ? 'finish' : 'spring';
}

/**
 * How long the rest of the way takes after a release: as long as the
 * finger's speed would need, so a fast drag ends fast, within bounds.
 */
export function finishMs(remaining: number, speed: number): number {
  if (remaining <= 0) {
    return MIN_FINISH_MS;
  }
  if (speed <= 0) {
    return MAX_FINISH_MS;
  }
  return Math.round(clamp(remaining / speed, MIN_FINISH_MS, MAX_FINISH_MS));
}

/**
 * The card sliding through the slot, `f` of the way (0–1): it moves down by
 * its own shrunken height while the part below the slot line is clipped
 * away. `clipBottom` is in the card's own px, since `clip-path` applies
 * before the transform scales it. Both are linear in `f`, which is why the
 * keyframe that plays this must run linearly.
 */
export function sinkPose(
  f: number,
  target: SlotTarget,
  cardHeight: number,
): { y: number; clipBottom: number } {
  return {
    y: target.drop + f * cardHeight * target.scale,
    clipBottom: f * cardHeight,
  };
}

/**
 * Whether a click on the card is the one a browser sends after a drag, and
 * so must not cast. A keyboard click (Enter, Space) has `detail` 0 and is
 * never swallowed: after a touch drag no click may come at all, and a flag
 * left over from it must not eat the keyboard's cast.
 */
export function swallowsClick(
  pending: boolean,
  event: { detail: number },
): boolean {
  return pending && event.detail !== 0;
}

/**
 * Lets one cast start. Claimed at once, unlike React state, so a second
 * cast that arrives before the next render (Enter during the drag's
 * finish, a second finger) is refused rather than run twice.
 */
export function createCastLock(): { claim: () => boolean } {
  let claimed = false;
  return {
    claim: () => {
      if (claimed) {
        return false;
      }
      claimed = true;
      return true;
    },
  };
}
