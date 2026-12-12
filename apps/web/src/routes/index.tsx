import { createFileRoute } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppShell, studentNavItems } from '@videdoo/ui/app-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { HealthCard } from '~/components/health-card';
import { i18n, isLanguage, readStoredLanguage, storeLanguage } from '~/lib/i18n';

export const Route = createFileRoute('/')({ component: Home });

const languages = [
  { value: 'tr', label: 'Türkçe' },
  { value: 'en', label: 'English' },
];

function PlaceholderCard({ n }: { n: number }) {
  const { t } = useTranslation('common');
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {t('hello.placeholderTitle')} {n}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {t('hello.placeholderBody')}
      </CardContent>
    </Card>
  );
}

function Home() {
  const { t, i18n: instance } = useTranslation('common');

  // Apply the saved language after hydration so server and client first render match.
  useEffect(() => {
    const stored = readStoredLanguage();
    if (stored && stored !== i18n.language) void i18n.changeLanguage(stored);
  }, []);

  useEffect(() => {
    document.documentElement.lang = instance.language;
  }, [instance.language]);

  return (
    <AppShell
      navItems={studentNavItems(t)}
      activeNavId="home"
      language={instance.language}
      languages={languages}
      onLanguageChange={(language) => {
        if (!isLanguage(language)) return;
        storeLanguage(language);
        void i18n.changeLanguage(language);
      }}
      rightRail={
        <>
          <PlaceholderCard n={4} />
          <PlaceholderCard n={5} />
        </>
      }
    >
      <h1 className="text-2xl font-semibold tracking-tight">{t('hello.title')}</h1>
      <HealthCard />
      <PlaceholderCard n={1} />
      <PlaceholderCard n={2} />
      <PlaceholderCard n={3} />
    </AppShell>
  );
}
