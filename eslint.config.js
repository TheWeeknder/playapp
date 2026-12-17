import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['node_modules/', 'dist/', 'out/', 'coverage/', 'spikes/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
);
