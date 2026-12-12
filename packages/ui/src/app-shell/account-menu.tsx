import { LogOutIcon, SettingsIcon, UserIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback } from '@videdoo/ui/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { isTheme, useTheme } from '@videdoo/ui/theme';
import { PlainLink, type ShellLink } from './nav';

export interface LanguageOption {
  value: string;
  label: string;
}

interface AccountMenuProps {
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
  /** `account`: avatar button (signed in). `preferences`: gear button (public pages). */
  variant?: 'account' | 'preferences';
  /** Signed-in only: a Settings link and a Sign out item. */
  settingsHref?: string;
  onSignOut?: () => void;
  /** Shown at the top of the menu for signed-in users. */
  userName?: string;
  linkComponent?: ShellLink;
}

/** Account menu: language (TR/EN) and the theme toggle (Light, Dark, System), plus Settings and Sign out. */
export function AccountMenu({
  language,
  languages,
  onLanguageChange,
  variant = 'account',
  settingsHref,
  onSignOut,
  userName,
  linkComponent: Link = PlainLink,
}: AccountMenuProps) {
  const { t } = useTranslation('common');
  const { theme, setTheme } = useTheme();
  const isAccount = variant === 'account';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={isAccount ? t('shell.account') : t('shell.preferences')}
        className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Avatar>
          <AvatarFallback className="bg-brand-soft text-brand-soft-foreground">
            {isAccount ? (
              <UserIcon aria-hidden="true" className="size-4" />
            ) : (
              <SettingsIcon aria-hidden="true" className="size-4" />
            )}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {userName ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="truncate text-sm text-foreground">
                {userName}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {settingsHref ? (
          <DropdownMenuItem render={<Link href={settingsHref} />} nativeButton={false}>
            <SettingsIcon aria-hidden="true" />
            {t('nav.settings')}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('shell.language')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={language} onValueChange={onLanguageChange}>
            {languages.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('shell.theme')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={theme}
            onValueChange={(value) => {
              if (isTheme(value)) setTheme(value);
            }}
          >
            <DropdownMenuRadioItem value="light">{t('theme.light')}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">{t('theme.dark')}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">{t('theme.system')}</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        {onSignOut ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onSignOut}>
              <LogOutIcon aria-hidden="true" />
              {t('shell.signOut')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
