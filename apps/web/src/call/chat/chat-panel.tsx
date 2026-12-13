import { CHAT_MAX_CHARS } from '@videdoo/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Input } from '@videdoo/ui/components/ui/input';
import { errorCode } from '~/lib/errors';
import type { ChatItem } from './use-lesson-chat';

const LINK = /(https?:\/\/[^\s]+)/g;

/** Text with clickable links (decision L3). The contact filter already removed the others. */
function Linked({ text }: { text: string }) {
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
}: {
  items: ChatItem[];
  onSend: (text: string) => Promise<void>;
  notice: 'blocked' | null;
  otherName: string;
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
          <p
            key={item.clientId}
            data-testid="chat-message"
            data-mine={item.mine}
            className={`max-w-[85%] rounded-lg px-3 py-1.5 text-sm break-words ${
              item.mine ? 'self-end bg-primary text-primary-foreground' : 'self-start bg-muted'
            }`}
          >
            <span className="block text-xs opacity-80">
              {item.mine ? t('call.chat.you') : otherName} · {time.format(item.at)}
            </span>
            <Linked text={item.text} />
          </p>
        ))}
        <div ref={end} />
      </div>
      {notice === 'blocked' ? (
        <output className="block text-xs text-muted-foreground" data-testid="chat-blocked">
          {t('call.chat.blocked')}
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
