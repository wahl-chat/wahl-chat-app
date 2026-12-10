import { describe, expect, it } from 'bun:test';
import {
  MAX_FINISH_MS,
  MAX_TILT_DEG,
  MIN_FINISH_MS,
  REST_POSE,
  type Sample,
  TAP_WOBBLE,
  classifyMove,
  createCastLock,
  dragPose,
  finishMs,
  holdsPage,
  progress,
  releaseOutcome,
  releaseSpeed,
  sinkPose,
  slotTarget,
  swallowsClick,
} from './drag';

/** A finger's path as [time in ms, x, y] points. */
const swipe = (points: [number, number, number][]): Sample[] =>
  points.map(([t, x, y]) => ({ t, x, y }));

const target = { dx: 40, drop: 400, scale: 0.2 };

describe('progress', () => {
  it('is travel over the drop, clamped to 0–1', () => {
    expect(progress(200, 400)).toBe(0.5);
    expect(progress(-30, 400)).toBe(0);
    expect(progress(900, 400)).toBe(1);
  });

  it('is 1 when the slot does not sit below the card', () => {
    expect(progress(10, 0)).toBe(1);
    expect(progress(10, -50)).toBe(1);
  });
});

describe('dragPose', () => {
  it('is at rest at p = 0', () => {
    expect(dragPose(0, target)).toEqual(REST_POSE);
  });

  it('follows the finger 1:1 and is halfway across and down in size at p = 0.5', () => {
    const pose = dragPose(200, target);
    expect(pose.y).toBe(200);
    expect(pose.x).toBe(20);
    expect(pose.scale).toBeCloseTo(0.6);
    expect(pose.tilt).toBeCloseTo(MAX_TILT_DEG);
    expect(pose.shadow).toBeCloseTo(1);
  });

  it('sits on the landing, straight and flat, at p = 1 and beyond', () => {
    for (const travel of [400, 650]) {
      const pose = dragPose(travel, target);
      expect(pose.y).toBe(400);
      expect(pose.x).toBe(40);
      expect(pose.scale).toBeCloseTo(0.2);
      expect(pose.tilt).toBeCloseTo(0);
      expect(pose.shadow).toBeCloseTo(0);
    }
  });

  it('never moves up past its rest', () => {
    expect(dragPose(-40, target).y).toBe(0);
  });

  it('stays finite when the slot does not sit below the card', () => {
    const pose = dragPose(30, { dx: 10, drop: 0, scale: 0.5 });
    expect(Object.values(pose).every(Number.isFinite)).toBe(true);
    expect(pose.y).toBe(0);
  });
});

describe('releaseOutcome', () => {
  // A deliberate pull: well past the wobble of a tap.
  const r = { moved: true, dragging: true, speed: 0, reach: 120 };

  it('leaves an unmoved press to the click', () => {
    expect(
      releaseOutcome({
        moved: false,
        dragging: false,
        p: 0,
        speed: 0,
        reach: 0,
      }),
    ).toBe('tap');
  });

  it('finishes past a third of the way and springs back short of it', () => {
    expect(releaseOutcome({ ...r, p: 0.36 })).toBe('finish');
    expect(releaseOutcome({ ...r, p: 0.35 })).toBe('spring');
  });

  it('finishes a quick short pull, not a slow one', () => {
    expect(releaseOutcome({ ...r, p: 0.15, speed: 0.6 })).toBe('finish');
    expect(releaseOutcome({ ...r, p: 0.15, speed: 0.59 })).toBe('spring');
    expect(releaseOutcome({ ...r, p: 0.1, speed: 2 })).toBe('spring');
  });

  it('casts a tap that wobbled past the slop, which sends no click on a phone', () => {
    expect(releaseOutcome({ ...r, p: 0.02, reach: 14 })).toBe('finish');
    expect(releaseOutcome({ ...r, p: 0, reach: TAP_WOBBLE })).toBe('finish');
    expect(releaseOutcome({ ...r, p: 0, reach: TAP_WOBBLE + 1 })).toBe(
      'spring',
    );
  });

  it('springs back a pull that went far and came back near its start', () => {
    expect(releaseOutcome({ ...r, p: 0.03, reach: 150 })).toBe('spring');
  });

  it('a move that turned into a scroll is neither a tap nor a cast', () => {
    expect(
      releaseOutcome({
        moved: true,
        dragging: false,
        p: 0,
        speed: 3,
        reach: 10,
      }),
    ).toBe('spring');
  });
});

describe('classifyMove', () => {
  it('waits inside the slop', () => {
    expect(classifyMove(3, 7)).toBe('undecided');
  });

  it('drags a move that is mostly down', () => {
    expect(classifyMove(4, 9)).toBe('drag');
  });

  it('drags a diagonal or sideways start: a thumb rarely starts straight down', () => {
    expect(classifyMove(6, 6)).toBe('drag');
    expect(classifyMove(-7, 5)).toBe('drag');
    expect(classifyMove(12, 0)).toBe('drag');
  });

  it('leaves a move that is mostly up to the page', () => {
    expect(classifyMove(0, -12)).toBe('scroll');
    expect(classifyMove(5, -9)).toBe('scroll');
  });

  it('leaves a thumb sweeping up at a slant to the page', () => {
    expect(classifyMove(10, -9)).toBe('scroll');
    expect(classifyMove(-14, -5)).toBe('scroll');
  });
});

describe('holdsPage', () => {
  it('holds the page for any move that is not clearly upward', () => {
    expect(holdsPage(1, 3)).toBe(true);
    expect(holdsPage(5, 0)).toBe(true);
    expect(holdsPage(3, 3)).toBe(true);
  });

  it('holds it through the jitter of a finger landing', () => {
    expect(holdsPage(0, -3)).toBe(true);
    expect(holdsPage(1, -2)).toBe(true);
    expect(holdsPage(12, -3)).toBe(true);
  });

  it('lets a clearly upward move, or no move, scroll', () => {
    expect(holdsPage(0, -4)).toBe(false);
    expect(holdsPage(2, -6)).toBe(false);
    expect(holdsPage(10, -5)).toBe(false);
    expect(holdsPage(0, 0)).toBe(false);
  });
});

describe('releaseSpeed', () => {
  it('reads only the last 80 ms, downward positive', () => {
    expect(
      releaseSpeed(
        swipe([
          [0, 0, 0],
          [400, 0, 12],
          [440, 0, 12],
          [480, 0, 72],
        ]),
      ),
    ).toBeCloseTo(0.75);
  });

  it('uses the sample before when only the release is in the window', () => {
    expect(
      releaseSpeed(
        swipe([
          [0, 0, 0],
          [100, 0, 100],
        ]),
      ),
    ).toBeCloseTo(1);
  });

  it('is 0 for one sample', () => {
    expect(releaseSpeed(swipe([[0, 0, 0]]))).toBe(0);
  });
});

describe('finishMs', () => {
  it('is the remaining distance over the speed, clamped', () => {
    expect(finishMs(200, 1)).toBe(200);
    expect(finishMs(200, 10)).toBe(MIN_FINISH_MS);
    expect(finishMs(200, 0.1)).toBe(MAX_FINISH_MS);
  });

  it('handles no speed and no distance left', () => {
    expect(finishMs(200, 0)).toBe(MAX_FINISH_MS);
    expect(finishMs(0, 1)).toBe(MIN_FINISH_MS);
    expect(finishMs(-20, 1)).toBe(MIN_FINISH_MS);
  });
});

describe('sinkPose', () => {
  it('keeps the visible bottom edge on the slot line while sinking', () => {
    const height = 150;
    for (const f of [0, 0.3, 1]) {
      const { y, clipBottom } = sinkPose(f, target, height);
      // Relative to the card's untransformed centre: the translation, plus
      // the scaled half-height, less the clipped part scaled.
      expect(
        y + (height * target.scale) / 2 - clipBottom * target.scale,
      ).toBeCloseTo(target.drop + (height * target.scale) / 2);
    }
  });

  it('hides nothing at the start and the whole card at the end', () => {
    expect(sinkPose(0, target, 150).clipBottom).toBe(0);
    expect(sinkPose(1, target, 150).clipBottom).toBe(150);
  });
});

describe('slotTarget', () => {
  it('ends centred on the slot, at its width, just above it', () => {
    const from = { left: 20, top: 100, width: 300, height: 150 };
    const to = { left: 140, top: 500, width: 60, height: 4 };
    const { dx, drop, scale } = slotTarget(from, to);
    expect(scale).toBeCloseTo(0.2);
    // Both centred at x = 170.
    expect(dx).toBe(0);
    expect(drop).toBeCloseTo(500 - 2 - 15 - 175);
  });
});

describe('swallowsClick', () => {
  it('swallows the pointer click that follows a drag', () => {
    expect(swallowsClick(true, { detail: 1 })).toBe(true);
  });

  it('never swallows a keyboard click, even with a drag’s flag left over', () => {
    // Enter or Space on the focused card: a click with no pointer behind it.
    expect(swallowsClick(true, { detail: 0 })).toBe(false);
  });

  it('lets a plain click through', () => {
    expect(swallowsClick(false, { detail: 1 })).toBe(false);
  });
});

describe('createCastLock', () => {
  it('lets one cast start and refuses every other one', () => {
    const lock = createCastLock();
    expect(lock.claim()).toBe(true);
    expect(lock.claim()).toBe(false);
    expect(lock.claim()).toBe(false);
  });
});
