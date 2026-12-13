import { CHAT_MAX_CHARS, type NotebookSection } from '@videdoo/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { Input } from '@videdoo/ui/components/ui/input';
import { errorCode } from '../lib/errors';
import type { ChatItem } from './use-lesson-chat';

const LINK = /(https?:\/\/[^\s]+)/g;

/** Text with clickable links (decision L3). The contact filter already removed the others. */
export function Linked({ text }: { text: string }) {
  return text.split(LINK).map((part, index) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={index}
        href={part}
        target="_blank"
        rel="noreferrer noopener"
        className="underline underline-offset-4"
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

export function ChatPanel({
  items,
  onSend,
  notice,
  otherName,
  onAddToNotebook,
  notebookStatus,
}: {
  items: ChatItem[];
  onSend: (text: string) => Promise<void>;
  notice: 'blocked' | null;
  otherName: string;
  /** Adds a message to a section of the notebook (the "Add to notebook" menu on each message). */
  onAddToNotebook?: (section: NotebookSection, text: string) => Promise<void>;
  notebookStatus?: { ok: boolean; text: string } | null;
}) {
  const { t, i18n } = useTranslation('common');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short' });

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [items.length]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(value);
      setText('');
    } catch (failure) {
      const code = errorCode(failure);
      setError(t(`call.chat.errors.${code}`, { defaultValue: t('call.chat.errors.UNKNOWN') }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t('call.chat.label')} className="flex min-h-64 flex-col gap-2">
      <div
        role="log"
        aria-live="polite"
        aria-label={t('call.chat.log')}
        data-testid="chat-log"
        className="flex max-h-80 min-h-40 flex-col gap-2 overflow-y-auto rounded-lg border p-2"
      >
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('call.chat.empty')}</p>
        ) : null}
        {items.map((item) => (
          <div
            key={item.clientId}
            className={`flex max-w-[85%] flex-col gap-0.5 ${item.mine ? 'self-end items-end' : 'self-start items-start'}`}
          >
            <p
              data-testid="chat-message"
              data-mine={item.mine}
              className={`rounded-lg px-3 py-1.5 text-sm break-words ${
                item.mine ? 'bg-primary text-primary-foreground' : 'bg-muted'
              }`}
            >
              <span className="block text-xs opacity-80">
                {item.mine ? t('call.chat.you') : otherName} · {time.format(item.at)}
              </span>
              <Linked text={item.text} />
            </p>
            {onAddToNotebook ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button type="button" variant="ghost" size="xs" />}
                  aria-label={t('call.chat.addToNotebook.menu')}
                  data-testid="chat-add-to-notebook"
                >
                  {t('call.chat.addToNotebook.label')}
                </DropdownMenuTrigger>
                <DropdownMenuContent align={item.mine ? 'end' : 'start'}>
                  {(['vocabulary', 'corrections', 'homework'] as const).map((section) => (
                    <DropdownMenuItem
                      key={section}
                      data-testid={`chat-add-${section}`}
                      onClick={() => void onAddToNotebook(section, item.text)}
                    >
                      {t(`call.chat.addToNotebook.${section}`)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ))}
        <div ref={end} />
      </div>
      {notice === 'blocked' ? (
        <output className="block text-xs text-muted-foreground" data-testid="chat-blocked">
          {t('call.chat.blocked')}
        </output>
      ) : null}
      {notebookStatus ? (
        <output
          className={`block text-xs ${notebookStatus.ok ? 'text-muted-foreground' : 'text-destructive'}`}
          data-testid="chat-notebook-status"
        >
          {notebookStatus.text}
        </output>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <form onSubmit={(event) => void submit(event)} className="flex gap-2">
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={CHAT_MAX_CHARS}
          aria-label={t('call.chat.input')}
          placeholder={t('call.chat.placeholder')}
          data-testid="chat-input"
          autoComplete="off"
        />
        <Button type="submit" disabled={busy || text.trim().length === 0} data-testid="chat-send">
          {t('call.chat.send')}
        </Button>
      </form>
    </section>
  );
}
