import eslint from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import globals from 'globals';

export default [
  // Global ignores: an object with only `ignores` applies to every config
  // below. (The `ignores` in the next object only scopes that one object.)
  // test/doi-citations.umd.js is a built bundle copied in for the test page.
  {
    ignores: ['dist/', 'node_modules/', 'test/*.js'],
  },
  {
    ignores: ['**/dist/*', '**/node_modules/*', '**/graphql/*', '**/tests/*'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  eslint.configs.recommended,
  prettierConfig,
  {
    files: ['src/**/*.js'],
    rules: {
      'import/prefer-default-export': 'off',
      'no-case-declarations': 'off',
    },
  },
];
