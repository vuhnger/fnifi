import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'node_modules', '.claude', 'public'] },
  ...tseslint.configs.recommended,
  { rules: { '@typescript-eslint/no-non-null-assertion': 'off', eqeqeq: 'error', 'no-console': ['error', { allow: ['error', 'info'] }] } },
  { files: ['tools/**'], rules: { 'no-console': 'off' } },
)
