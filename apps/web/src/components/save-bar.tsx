import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { cn } from '@videdoo/ui/lib/utils';

/**
 * The footer of a settings section that saves on its own (design spec §8.11): "Unsaved changes"
 * with Discard while the form differs from what is saved, and Save changes, enabled only then.
 */
export function SaveBar({
  dirty,
  saving,
  failed,
  onDiscard,
  saveLabel,
}: {
  dirty: boolean;
  saving: boolean;
  failed: boolean;
  onDiscard: () => void;
  saveLabel?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      className={cn('flex flex-wrap items-center justify-end gap-2 border-t pt-3')}
      data-testid="save-bar"
    >
      <output className="mr-auto text-small">
        {failed ? (
          <span className="text-destructive">{t('settings.saveFailed')}</span>
        ) : dirty ? (
          <span className="font-medium text-warning-soft-foreground">{t('settings.unsaved')}</span>
        ) : null}
      </output>
      {dirty ? (
        <Button type="button" variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
          {t('settings.discard')}
        </Button>
      ) : null}
      <Button type="submit" variant="brand" size="sm" disabled={!dirty || saving}>
        {saving ? t('settings.saving') : (saveLabel ?? t('settings.save'))}
      </Button>
    </div>
  );
}
