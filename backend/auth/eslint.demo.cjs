// Temporary demo config (eslintrc format for ESLint 8) — delete after the scan demo.
module.exports = {
  plugins: ["security"],
  extends: ["plugin:security/recommended"],
  parserOptions: { ecmaVersion: 2022 },
  env: { node: true, es2022: true },
};
