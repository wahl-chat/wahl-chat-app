import { CTEC_LINK } from '@/lib/site-links';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

/**
 * "Ein Projekt der CTEC": names the non-profit that runs wahl.chat and links
 * its site. Kept out of the header, which has no room for it; both footers
 * carry it, so it is one click away from every page.
 */
export function CtecCredit({ className }: { className?: string }) {
  const t = useTranslations('footer');

  return (
    <span className={cn('text-xs text-muted-foreground', className)}>
      {t.rich('ctec', {
        link: (chunks) => (
          <a
            href={CTEC_LINK}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 transition-colors hover:text-foreground"
          >
            {chunks}
          </a>
        ),
      })}
    </span>
  );
}
