import { LogOutIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@videdoo/ui/components/ui/sheet';
import { cn } from '@videdoo/ui/lib/utils';
import { useTheme } from '@videdoo/ui/theme';
import { UserAvatar, themeOptions, type LanguageOption, type ShellUser } from './account-menu';
import { PlainLink, type NavItem, type ShellLink } from './nav';

interface MobileMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user?: ShellUser;
  shortcuts: NavItem[];
  activeId?: string;
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
  onSignOut?: () => void;
  /** The mode switch card (phase D2). */
  modeSlot?: React.ReactNode;
  linkComponent?: ShellLink;
}

const segmentGroup = 'grid gap-1 rounded-xl bg-muted p-1';
const segment =
  'flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium text-muted-foreground outline-none transition-colors duration-fast hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs';

/**
 * The phone Menu tab (spec §6.3): a full-height sheet with the person, the mode switch,
 * a grid of every destination that isn't a tab, language, theme and sign out.
 */
export function MobileMenu({
  open,
  onOpenChange,
  user,
  shortcuts,
  activeId,
  language,
  languages,
  onLanguageChange,
  onSignOut,
  modeSlot,
  linkComponent: Link = PlainLink,
}: MobileMenuProps) {
  const { t } = useTranslation('common');
  const { theme, setTheme } = useTheme();
  const close = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="gap-0 overflow-y-auto data-[side=bottom]:h-dvh bg-background pb-[calc(1rem+env(safe-area-inset-bottom))]"
        data-testid="mobile-menu"
      >
        <SheetHeader className="px-4 pt-4 pb-2">
          <SheetTitle className="text-title">{t('nav.menu')}</SheetTitle>
          <SheetDescription className="sr-only">{t('nav.menuDescription')}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          {user?.name ? (
            <div className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-xs ring-1 ring-border">
              <UserAvatar user={user} className="size-12" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-subheading">{user.name}</span>
                {user.email ? (
                  <span className="truncate text-small text-muted-foreground">{user.email}</span>
                ) : null}
              </div>
            </div>
          ) : null}

          {modeSlot}

          <nav aria-label={t('nav.shortcuts')}>
            <ul className="grid grid-cols-2 gap-2">
              {shortcuts.map((item) => {
                const active = item.id === activeId;
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={close}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex h-full min-h-20 flex-col justify-between gap-2 rounded-2xl bg-card p-3 text-sm font-medium shadow-xs ring-1 ring-border outline-none transition-[transform,box-shadow] duration-fast active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50',
                        active && 'ring-brand-emphasis',
                      )}
                    >
                      <item.icon
                        aria-hidden="true"
                        className="size-6 text-brand-emphasis"
                        strokeWidth={1.75}
                      />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex flex-col gap-3 rounded-2xl bg-card p-3 shadow-xs ring-1 ring-border">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-overline text-muted-foreground">
                {t('shell.language')}
              </legend>
              <div className={cn(segmentGroup, 'grid-cols-2')}>
                {languages.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={option.value === language}
                    onClick={() => onLanguageChange(option.value)}
                    className={segment}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-overline text-muted-foreground">
                {t('shell.theme')}
              </legend>
              <div className={cn(segmentGroup, 'grid-cols-3')}>
                {themeOptions.map(({ value, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={theme === value}
                    onClick={() => setTheme(value)}
                    className={segment}
                  >
                    <Icon aria-hidden="true" className="size-4" />
                    {t(`theme.${value}`)}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          {onSignOut ? (
            <Button
              variant="outline"
              size="lg"
              onClick={() => {
                close();
                onSignOut();
              }}
            >
              <LogOutIcon aria-hidden="true" />
              {t('shell.signOut')}
            </Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
