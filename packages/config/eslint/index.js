import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';

/** Shared flat config. `react: true` adds hooks and a11y rules. */
export function createConfig({ react = false, ignores = [] } = {}) {
  return tseslint.config(
    {
      ignores: [
        '**/dist/**',
        '**/out/**',
        '**/.output/**',
        '**/.nitro/**',
        '**/.tanstack/**',
        '**/routeTree.gen.ts',
        '**/_generated/**',
        '**/playwright-report/**',
        '**/test-results/**',
        ...ignores,
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      languageOptions: { globals: { ...globals.browser, ...globals.node } },
      rules: {
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { fixStyle: 'inline-type-imports' },
        ],
        '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      },
    },
    ...(react
      ? [
          jsxA11y.flatConfigs.recommended,
          {
            plugins: { 'react-hooks': reactHooks },
            rules: reactHooks.configs.recommended.rules,
          },
        ]
      : []),
  );
}
