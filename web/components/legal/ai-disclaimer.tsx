import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/chat/responsive-drawer-dialog';
import { TranslationNotice } from '@/components/locale/translation-notice';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CpuIcon,
  DatabaseIcon,
  GitBranch,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

type Variant = 'chat' | 'feed';

const bold = (chunks: React.ReactNode) => (
  <span className="font-semibold">{chunks}</span>
);

const privacyLink = (chunks: React.ReactNode) => (
  <Link href="/datenschutz" className="font-semibold underline">
    {chunks}
  </Link>
);

const POINTS = [
  { key: 'automated', Icon: CpuIcon },
  { key: 'notOfficial', Icon: AlertCircleIcon },
  { key: 'nuance', Icon: GitBranch },
  { key: 'inaccuracies', Icon: AlertTriangleIcon },
] as const;

function AiDisclaimerContent({ variant }: { variant: Variant }) {
  const t = useTranslations('disclaimer');
  // Only the chat stores what the reader writes.
  const points =
    variant === 'chat'
      ? [...POINTS, { key: 'storage', Icon: DatabaseIcon } as const]
      : POINTS;

  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 text-sm text-foreground md:px-0 md:pb-0">
      <p>{t.rich(`intro.${variant}`, { b: bold })}</p>

      <ul className="flex list-inside flex-col gap-4 py-4 *:flex *:items-center *:gap-2">
        {points.map(({ key, Icon }) => (
          <li key={key}>
            <Icon className="me-2 size-6 shrink-0" />
            <span className="inline-block">
              {t.rich(key, { b: bold, link: privacyLink })}
            </span>
          </li>
        ))}
      </ul>

      <p>{t.rich(`outro.${variant}`, { b: bold })}</p>
      {/* The feed's texts are translated; the chat writes its own. */}
      {variant === 'feed' && (
        <TranslationNotice kind="content" className="mt-4" />
      )}
    </div>
  );
}

/** What the AI does here and what to watch out for, for a menu entry that is
 * gone by the time this opens. */
export function AiInfoDialog({
  open,
  onOpenChange,
  variant,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: Variant;
}) {
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <AiInfoContent variant={variant} />
    </ResponsiveDialog>
  );
}

export function AiInfoContent({ variant }: { variant: Variant }) {
  const t = useTranslations('disclaimer');
  return (
    <ResponsiveDialogContent className="flex max-h-[90dvh] flex-col">
      <ResponsiveDialogHeader>
        <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
      </ResponsiveDialogHeader>
      <AiDisclaimerContent variant={variant} />
    </ResponsiveDialogContent>
  );
}

/**
 * Says that AI is at work, with the explanation one tap away. On the feed's
 * pages it stands before the first summary; in a translation, the explanation
 * also says that German is the reliable version and links it.
 */
function AiDisclaimer({
  className,
  variant = 'chat',
}: {
  className?: string;
  variant?: Variant;
}) {
  const t = useTranslations('disclaimer');
  return (
    <ResponsiveDialog>
      <p
        className={cn(
          'my-2 text-center text-xs text-muted-foreground',
          className,
        )}
      >
        {t(`notice.${variant}`)}{' '}
        <ResponsiveDialogTrigger className="font-semibold underline">
          {t(`learnMore.${variant}`)}
        </ResponsiveDialogTrigger>
      </p>
      <AiInfoContent variant={variant} />
    </ResponsiveDialog>
  );
}

export default AiDisclaimer;
