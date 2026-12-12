import { useTranslation } from 'react-i18next';
import { UserIcon } from 'lucide-react';
import { Avatar, AvatarFallback } from '@videdoo/ui/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { isTheme, useTheme } from '@videdoo/ui/theme';

export interface LanguageOption {
  value: string;
  label: string;
}

interface AccountMenuProps {
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
}

/** Account menu: language (TR/EN placeholder) and the theme toggle (Light, Dark, System). */
export function AccountMenu({ language, languages, onLanguageChange }: AccountMenuProps) {
  const { t } = useTranslation('common');
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('shell.account')}
        className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Avatar>
          <AvatarFallback className="bg-brand-soft text-brand-soft-foreground">
            <UserIcon aria-hidden="true" className="size-4" />
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
