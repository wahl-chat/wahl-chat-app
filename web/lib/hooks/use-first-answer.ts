import { useEffect, useRef } from 'react';

/**
 * Calls `onAnswer` with the first answer given while a sheet is open and
 * ignores the rest. ResponsiveDialog mounts a Drawer and a Dialog on the same
 * handler, so a close can still arrive after a button was pressed; without
 * this it would count as a second answer.
 */
export function useFirstAnswer<T>(
  open: boolean,
  onAnswer: (answer: T) => void,
): (answer: T) => void {
  const answered = useRef(false);
  useEffect(() => {
    if (open) {
      answered.current = false;
    }
  }, [open]);
  return (answer: T) => {
    if (answered.current) {
      return;
    }
    answered.current = true;
    onAnswer(answer);
  };
}
