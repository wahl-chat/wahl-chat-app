import HomeSocialMediaIcon from '@/components/icons/home-social-media-icon';
import { useTranslations } from 'next-intl';

/**
 * Cards render an h2 by default, which is right on the election home page
 * where each card is a top-level block. Under a section heading on the
 * how-to and about pages they must be h3 so the outline does not flatten.
 */
type CardTitleProps = {
  titleAs?: 'h2' | 'h3';
};

function ContactCard({ titleAs: Title = 'h2' }: CardTitleProps) {
  const t = useTranslations('home.contactCard');

  return (
    <div className="flex flex-col rounded-md border border-border">
      <div className="flex grow flex-col justify-between p-4">
        <div>
          <Title className="font-bold">{t('title')}</Title>
          <p className="text-sm text-muted-foreground">{t('description')}</p>
        </div>
        <div className="mt-4 flex flex-row items-center gap-3">
          <HomeSocialMediaIcon type="instagram" />
          <HomeSocialMediaIcon type="linkedin" />
          <HomeSocialMediaIcon type="email" />
        </div>
      </div>
    </div>
  );
}

export default ContactCard;
