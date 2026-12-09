'use client';

import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogTrigger,
} from '@/components/chat/responsive-drawer-dialog';
import LoginForm, { type LoginPurpose } from './login-form';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  purpose?: LoginPurpose;
  /** Rendered as the dialog's trigger; leave out to open it from elsewhere. */
  trigger?: React.ReactNode;
};

export default function LoginDialog({
  open,
  onOpenChange,
  purpose,
  trigger,
}: Props) {
  const handleSuccess = () => {
    onOpenChange(false);

    // hacky fix since the sidebar collides with the drawer's pointer events settings
    setTimeout(() => {
      if (document) {
        document.body.style.pointerEvents = 'auto';
      }
    }, 500);
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      {trigger && (
        <ResponsiveDialogTrigger asChild>{trigger}</ResponsiveDialogTrigger>
      )}
      {/* Scrolls on short screens: the "Meine Woche" pitch with its sample
          email is taller than a phone. The inner box scrolls, so the
          drawer's handle stays put and a drag still closes it. */}
      <ResponsiveDialogContent className="flex max-h-[95dvh] flex-col">
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <LoginForm onSuccess={handleSuccess} purpose={purpose} />
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
