import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScreenSource } from '@videdoo/shared/desktop-bridge';
import { Button } from '@videdoo/ui/components/ui/button';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@videdoo/ui/components/ui/sheet';
import { bridge } from '../lib/bridge';
import { usePicker } from '../lib/picker-store';

/** Our own screen and window picker (plan/06): thumbnails, and the computer's sound as an option. */
export function ScreenPicker() {
  const open = usePicker((state) => state.resolver !== null);
  const finish = usePicker((state) => state.finish);
  return (
    <Sheet open={open} onOpenChange={(next) => !next && finish(false)}>
      <SheetContent side="right" className="w-full max-w-2xl sm:max-w-2xl">
        {open ? <PickerBody onDone={finish} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function PickerBody({ onDone }: { onDone: (chosen: boolean) => void }) {
  const { t } = useTranslation('common');
  const [sources, setSources] = useState<ScreenSource[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [systemAudio, setSystemAudio] = useState(false);
  const [round, setRound] = useState(0);
  const refresh = () => {
    setFailed(false);
    setRound((n) => n + 1);
  };

  useEffect(() => {
    let cancelled = false;
    bridge.screens
      .list()
      .then((list) => {
        if (cancelled) return;
        setSources(list);
        setSelected((current) => current ?? list[0]?.id ?? null);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [round]);

  const share = async () => {
    if (!selected) return;
    await bridge.screens.choose({ id: selected, systemAudio });
    onDone(true);
  };

  const group = (kind: ScreenSource['kind'], title: string) => {
    const list = (sources ?? []).filter((source) => source.kind === kind);
    if (list.length === 0) return null;
    return (
      <section aria-label={title} className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
        <ul className="grid grid-cols-2 gap-3">
          {list.map((source) => (
            <li key={source.id}>
              <button
                type="button"
                aria-pressed={selected === source.id}
                onClick={() => setSelected(source.id)}
                className="flex w-full flex-col gap-2 rounded-lg border p-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-accent"
              >
                <img
                  src={source.thumbnail}
                  alt=""
                  className="aspect-video w-full rounded object-contain bg-muted"
                />
                <span className="flex items-center gap-2 text-sm">
                  {source.appIcon ? <img src={source.appIcon} alt="" className="size-4" /> : null}
                  <span className="truncate">{source.name}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle>{t('desktop.picker.title')}</SheetTitle>
        <SheetDescription className="sr-only">{t('desktop.picker.title')}</SheetDescription>
      </SheetHeader>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        {failed ? (
          <p role="alert" className="text-sm text-destructive">
            {t('desktop.picker.loadFailed')}
          </p>
        ) : sources === null ? (
          <output className="text-sm text-muted-foreground">{t('desktop.loading')}</output>
        ) : sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('desktop.picker.empty')}</p>
        ) : (
          <>
            {group('screen', t('desktop.picker.screens'))}
            {group('window', t('desktop.picker.windows'))}
          </>
        )}
        <Button variant="outline" size="sm" className="self-start" onClick={refresh}>
          {t('desktop.picker.refresh')}
        </Button>
      </div>
      <SheetFooter>
        <Field orientation="horizontal">
          <Checkbox
            id="system-audio"
            checked={systemAudio}
            onCheckedChange={(value) => setSystemAudio(value === true)}
          />
          <FieldLabel htmlFor="system-audio">{t('desktop.picker.systemAudio')}</FieldLabel>
        </Field>
        <div className="flex gap-2">
          <Button disabled={!selected} onClick={() => void share()}>
            {t('desktop.picker.share')}
          </Button>
          <Button variant="outline" onClick={() => onDone(false)}>
            {t('desktop.picker.cancel')}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}
