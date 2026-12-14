import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { PageHeader } from '@videdoo/ui/patterns';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { errorCode, errorData } from '~/lib/errors';

export const Route = createFileRoute('/admin/settings')({
  component: AdminSettings,
  staticData: { layout: 'wide' },
});

type Json = number | number[] | { [key: string]: Json };
type Policy = Record<string, Json>;

/** Every number (or list of numbers) of a policy group, by dotted path, as the text to edit. */
function flatten(value: Json, path: string, out: Map<string, string>) {
  if (typeof value === 'number') out.set(path, String(value));
  else if (Array.isArray(value)) out.set(path, value.join(', '));
  else for (const [key, child] of Object.entries(value)) flatten(child, `${path}.${key}`, out);
}

function flattenPolicy(policy: Policy): Map<string, string> {
  const out = new Map<string, string>();
  for (const [group, value] of Object.entries(policy)) flatten(value, group, out);
  return out;
}

/** Rebuilds the policy from the edited texts, or the paths whose text is not a number. */
function rebuild(template: Json, path: string, texts: Map<string, string>, bad: string[]): Json {
  const parse = (text: string | undefined) => {
    const n = Number(text);
    if (text === undefined || text.trim() === '' || !Number.isFinite(n)) {
      bad.push(path);
      return 0;
    }
    return n;
  };
  if (typeof template === 'number') return parse(texts.get(path));
  if (Array.isArray(template)) {
    const text = texts.get(path) ?? '';
    const parts = text.split(',').map((part) => part.trim());
    return parts.map((part) => {
      const n = Number(part);
      if (part === '' || !Number.isFinite(n)) {
        if (!bad.includes(path)) bad.push(path);
        return 0;
      }
      return n;
    });
  }
  return Object.fromEntries(
    Object.entries(template).map(([key, child]) => [
      key,
      rebuild(child, `${path}.${key}`, texts, bad),
    ]),
  );
}

function AdminSettings() {
  const { t } = useTranslation('common');
  const view = useQuery(api.settings.adminView);
  const [justSaved, setJustSaved] = useState(false);
  if (view === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  return (
    <SettingsEditor
      key={view.updatedAt ?? 0}
      defaults={view.defaults as unknown as Policy}
      policy={view.policy as unknown as Policy}
      overridden={view.overriddenGroups}
      justSaved={justSaved}
      onSavedChange={setJustSaved}
    />
  );
}

function SettingsEditor({
  defaults,
  policy,
  overridden,
  justSaved,
  onSavedChange,
}: {
  defaults: Policy;
  policy: Policy;
  overridden: string[];
  /** Kept by the parent: the editor is mounted again (new key) when a save lands. */
  justSaved: boolean;
  onSavedChange: (saved: boolean) => void;
}) {
  const { t } = useTranslation('common');
  const save = useMutation(api.settings.save);
  const initial = useMemo(() => flattenPolicy(policy), [policy]);
  const defaultTexts = useMemo(() => flattenPolicy(defaults), [defaults]);
  const [texts, setTexts] = useState<Map<string, string>>(initial);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [problems, setProblems] = useState<{ path: string; reason: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage(null);
    onSavedChange(false);
    setProblems([]);
    const bad: string[] = [];
    const values: Record<string, Json> = {};
    for (const [group, template] of Object.entries(defaults)) {
      const value = rebuild(template, group, texts, bad);
      if (JSON.stringify(value) !== JSON.stringify(template)) values[group] = value;
    }
    if (bad.length > 0) {
      setProblems(bad.map((path) => ({ path, reason: 'not_a_number' })));
      setMessage({ kind: 'error', text: t('adminSettings.errors.INVALID_SETTINGS') });
      return;
    }
    setBusy(true);
    try {
      await save({ values: values as never });
      onSavedChange(true);
    } catch (e) {
      const code = errorCode(e) ?? 'UNKNOWN';
      const list = errorData(e)['problems'];
      if (Array.isArray(list)) {
        setProblems(list as { path: string; reason: string }[]);
      }
      setMessage({
        kind: 'error',
        text: t(`adminSettings.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }),
      });
    } finally {
      setBusy(false);
    }
  };

  const groups = Object.keys(defaults);
  const problemPaths = new Set(problems.map((problem) => problem.path));
  return (
    <>
      <PageHeader title={t('adminSettings.title')} subtitle={t('adminSettings.intro')} />
      <form
        className="flex max-w-3xl flex-col gap-4"
        onSubmit={onSubmit}
        data-testid="settings-form"
      >
        {groups.map((group) => {
          const paths = [...defaultTexts.keys()].filter(
            (path) => path === group || path.startsWith(`${group}.`),
          );
          return (
            <Card key={group} data-testid={`settings-group-${group}`}>
              <CardHeader>
                <CardTitle>
                  <h2>
                    {t(`adminSettings.groups.${group}`, { defaultValue: group })}
                    {overridden.includes(group) ? (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">
                        {t('adminSettings.changed')}
                      </span>
                    ) : null}
                  </h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {paths.map((path) => {
                  const id = `setting-${path}`;
                  const invalid = problemPaths.has(path);
                  const problem = problems.find((entry) => entry.path === path);
                  return (
                    <Field key={path} data-invalid={invalid ? true : undefined}>
                      <FieldLabel htmlFor={id}>{path}</FieldLabel>
                      <Input
                        id={id}
                        value={texts.get(path) ?? ''}
                        inputMode="decimal"
                        aria-invalid={invalid ? true : undefined}
                        onChange={(event) => {
                          setTexts((current) => new Map(current).set(path, event.target.value));
                        }}
                      />
                      <FieldDescription>
                        {t('adminSettings.default', { value: defaultTexts.get(path) })}
                      </FieldDescription>
                      {problem ? (
                        <FieldError>
                          {t(`adminSettings.problems.${problem.reason}`, {
                            defaultValue: problem.reason,
                          })}
                        </FieldError>
                      ) : null}
                    </Field>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}
        {justSaved && !message ? (
          <output className="block text-sm" data-testid="settings-message">
            {t('adminSettings.saved')}
          </output>
        ) : null}
        {message ? (
          <p
            className={message.kind === 'error' ? 'text-sm text-destructive' : 'text-sm'}
            role={message.kind === 'error' ? 'alert' : 'status'}
            data-testid="settings-message"
          >
            {message.text}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy} data-testid="settings-save">
            {t('adminSettings.save')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setTexts(new Map(defaultTexts));
              setProblems([]);
              setMessage(null);
            }}
          >
            {t('adminSettings.resetAll')}
          </Button>
        </div>
      </form>
    </>
  );
}
