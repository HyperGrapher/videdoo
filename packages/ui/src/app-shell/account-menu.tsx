import { Menu as MenuPrimitive } from '@base-ui/react/menu';
import {
  LanguagesIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, AvatarImage } from '@videdoo/ui/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { avatarTint, initials } from '@videdoo/ui/lib/avatar';
import { isTheme, useTheme, type Theme } from '@videdoo/ui/theme';
import { PlainLink, type ShellLink } from './nav';

export interface LanguageOption {
  value: string;
  label: string;
}

/** A row with a value on the right: Wallet and the balance (student), Earnings (teacher, phase D2+). */
export interface AccountBalanceRow {
  href: string;
  label: string;
  value?: React.ReactNode;
  icon: LucideIcon;
}

/** The signed-in person, as the shell shows them. */
export interface ShellUser {
  id?: string;
  name?: string;
  email?: string;
  avatarUrl?: string;
}

interface AccountMenuProps {
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
  /** `account`: avatar button (signed in). `preferences`: gear button (public pages). */
  variant?: 'account' | 'preferences';
  /** Signed-in only: a Settings link and a Sign out item. */
  settingsHref?: string;
  /** Teacher mode: the teacher's public profile, a row above Settings. */
  profileHref?: string;
  onSignOut?: () => void;
  user?: ShellUser;
  balanceRow?: AccountBalanceRow;
  /** Rows for switching mode and becoming a teacher (phase D2). */
  modeSlot?: React.ReactNode;
  linkComponent?: ShellLink;
}

export const themeOptions: { value: Theme; icon: LucideIcon }[] = [
  { value: 'light', icon: SunIcon },
  { value: 'dark', icon: MoonIcon },
  { value: 'system', icon: MonitorIcon },
];

/** The person's avatar: photo, else initials on their tint, else a person icon. */
export function UserAvatar({
  user,
  size = 'md',
  className,
}: {
  user?: ShellUser;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const letters = initials(user?.name);
  return (
    <Avatar size={size} className={className}>
      {user?.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
      <AvatarFallback
        className={
          letters
            ? avatarTint(user?.id ?? user?.name ?? '')
            : 'bg-brand-soft text-brand-soft-foreground'
        }
      >
        {letters || <UserIcon aria-hidden="true" className="size-4" />}
      </AvatarFallback>
    </Avatar>
  );
}

/** Theme as a segmented control inside the menu: three radio items with icons, named for screen readers. */
function ThemeSegments() {
  const { t } = useTranslation('common');
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenuGroup className="flex items-center justify-between gap-3 px-2 py-1.5">
      <DropdownMenuLabel className="p-0 text-sm font-normal text-foreground">
        {t('shell.theme')}
      </DropdownMenuLabel>
      <MenuPrimitive.RadioGroup
        value={theme}
        onValueChange={(value: unknown) => {
          if (isTheme(value)) setTheme(value);
        }}
        className="flex gap-0.5 rounded-lg bg-muted p-0.5"
      >
        {themeOptions.map(({ value, icon: Icon }) => (
          <MenuPrimitive.RadioItem
            key={value}
            value={value}
            closeOnClick={false}
            className="flex size-8 cursor-default items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-fast select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:bg-card data-checked:text-foreground data-checked:shadow-xs data-highlighted:text-foreground"
          >
            <Icon aria-hidden="true" className="size-4" />
            <span className="sr-only">{t(`theme.${value}`)}</span>
          </MenuPrimitive.RadioItem>
        ))}
      </MenuPrimitive.RadioGroup>
    </DropdownMenuGroup>
  );
}

/**
 * Account menu (spec §6.2): who is signed in, the mode rows (D2), Wallet with the balance,
 * Settings, Language (submenu), Theme (segmented) and Sign out. The public pages use the
 * `preferences` variant: language and theme only.
 */
export function AccountMenu({
  language,
  languages,
  onLanguageChange,
  variant = 'account',
  settingsHref,
  profileHref,
  onSignOut,
  user,
  balanceRow,
  modeSlot,
  linkComponent: Link = PlainLink,
}: AccountMenuProps) {
  const { t } = useTranslation('common');
  const isAccount = variant === 'account';
  const currentLanguage = languages.find((option) => option.value === language)?.label;

  const languageItems = (
    <DropdownMenuRadioGroup value={language} onValueChange={onLanguageChange}>
      {languages.map((option) => (
        <DropdownMenuRadioItem key={option.value} value={option.value}>
          {option.label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={isAccount ? t('shell.account') : t('shell.preferences')}
        data-testid={isAccount ? 'account-menu' : 'preferences-menu'}
        className="rounded-full outline-none transition-transform duration-instant active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {isAccount ? (
          <UserAvatar user={user} />
        ) : (
          <Avatar size="md">
            <AvatarFallback className="bg-muted text-foreground">
              <SettingsIcon aria-hidden="true" className="size-4" />
            </AvatarFallback>
          </Avatar>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={isAccount ? 'w-80' : 'w-64'}>
        {isAccount && user?.name ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2">
                <UserAvatar user={user} className="size-12" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-subheading text-foreground">{user.name}</span>
                  {user.email ? (
                    <span className="truncate text-small font-normal text-muted-foreground">
                      {user.email}
                    </span>
                  ) : null}
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {modeSlot ? (
          <>
            {modeSlot}
            <DropdownMenuSeparator />
          </>
        ) : null}
        {balanceRow ? (
          <DropdownMenuItem
            render={<Link href={balanceRow.href} />}
            nativeButton={false}
            data-testid="account-balance-row"
          >
            <balanceRow.icon aria-hidden="true" />
            {balanceRow.label}
            {balanceRow.value !== undefined ? (
              <span className="ml-auto text-small text-muted-foreground tabular">
                {balanceRow.value}
              </span>
            ) : null}
          </DropdownMenuItem>
        ) : null}
        {profileHref ? (
          <DropdownMenuItem
            render={<Link href={profileHref} />}
            nativeButton={false}
            data-testid="view-public-profile"
          >
            <UserIcon aria-hidden="true" />
            {t('nav.viewPublicProfile')}
          </DropdownMenuItem>
        ) : null}
        {settingsHref ? (
          <DropdownMenuItem render={<Link href={settingsHref} />} nativeButton={false}>
            <SettingsIcon aria-hidden="true" />
            {t('nav.settings')}
          </DropdownMenuItem>
        ) : null}
        {isAccount ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <LanguagesIcon aria-hidden="true" />
              {t('shell.language')}
              <span className="ml-auto text-small text-muted-foreground">{currentLanguage}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">{languageItems}</DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : (
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('shell.language')}</DropdownMenuLabel>
            {languageItems}
          </DropdownMenuGroup>
        )}
        {isAccount ? (
          <ThemeSegments />
        ) : (
          <>
            <DropdownMenuSeparator />
            <PreferencesThemeItems />
          </>
        )}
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

/** The public pages' gear menu keeps the theme as a plain list (it has room and no account rows). */
function PreferencesThemeItems() {
  const { t } = useTranslation('common');
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t('shell.theme')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={theme}
        onValueChange={(value) => {
          if (isTheme(value)) setTheme(value);
        }}
      >
        {themeOptions.map(({ value, icon: Icon }) => (
          <DropdownMenuRadioItem key={value} value={value}>
            <Icon aria-hidden="true" className="text-muted-foreground" />
            {t(`theme.${value}`)}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}
