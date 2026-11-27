/**
 * Public Runtime Configuration Template (Lisa Nicole Commerce System)
 * Replaced at Netlify build time by `scripts/build-site.py` into `dist/assets/js/public-config.js`
 * with context-scoped browser-safe public identifiers ONLY.
 *
 * SECURITY BOUNDARY:
 * Never place secret keys, webhook secrets, PayPal client secrets, Resend API keys,
 * or Supabase service-role keys in this file or anywhere in client-side JS.
 */
window.LN_PUBLIC_CONFIG = Object.freeze({
  deployContext: 'unconfigured',
  branch: 'unconfigured',
  resolvedEnv: 'unconfigured',
  isStaging: true,
  stripePublishableKey: null,
  paypalClientId: null,
  paypalEnvironment: 'unconfigured',
  supabaseUrl: null,
  supabaseAnonKey: null
});
