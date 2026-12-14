import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { toast } from '@videdoo/ui/components/ui/toast';

/**
 * "Share your profile" (spec §9.1 empty state): copies the public profile link. Available once the
 * teacher's profile is listed, since an unlisted profile is not public.
 */
export function useShareProfile() {
  const { t } = useTranslation('common');
  const profile = useQuery(api.teachers.mine);
  const available = Boolean(profile?.listed);
  return {
    available,
    copy: () => {
      if (!profile) return;
      const url = `${window.location.origin}/teachers/${profile._id}`;
      navigator.clipboard
        .writeText(url)
        .then(() => toast({ title: t('dashboard.shareCopied'), description: url }))
        .catch(() => toast({ title: t('dashboard.shareFailed'), description: url }));
    },
  };
}
