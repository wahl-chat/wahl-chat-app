import AppleIcon from '@/components/icons/apple-icon';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Apple's design rules for its sign-in button: black with white text, white
 * on a dark page, the Apple logo, and no smaller than the other providers'
 * buttons.
 */
export function AppleSignInButton({
  onClick,
  disabled,
  className,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex items-center gap-2 bg-black text-white hover:bg-black/85 dark:bg-white dark:text-black dark:hover:bg-white/85',
        className,
      )}
    >
      <AppleIcon className="!size-4" />
      {children}
    </Button>
  );
}
