import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useRouter } from '@tanstack/react-router';
import { useMutation } from 'convex/react';
import { MessageCircleIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';

/** Opens (or creates) the conversation with a person and goes to it. */
export function MessageButton({
  userId,
  area,
  variant = 'outline',
  className,
}: {
  userId: Id<'users'>;
  area: 'app' | 'teach';
  variant?: 'outline' | 'default' | 'ghost';
  className?: string;
}) {
  const { t } = useTranslation('common');
  const router = useRouter();
  const start = useMutation(api.messages.start);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <>
      <Button
        variant={variant}
        className={className}
        disabled={busy}
        data-testid="message-button"
        onClick={() => {
          setBusy(true);
          setFailed(false);
          start({ otherUserId: userId })
            .then((conversationId) =>
              router.navigate({ href: `/${area}/messages?c=${conversationId}` }),
            )
            .catch(() => setFailed(true))
            .finally(() => setBusy(false));
        }}
      >
        <MessageCircleIcon aria-hidden="true" />
        {t('messages.message')}
      </Button>
      {failed ? (
        <span role="alert" className="text-sm text-destructive">
          {t('messages.errors.generic')}
        </span>
      ) : null}
    </>
  );
}
