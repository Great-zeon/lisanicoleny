/**
 * Authoritative Netlify Deploy Context, Provider Mode & Database Boundary Guard
 *
 * IMPORTANT NETLIFY ARCHITECTURE FACT:
 * Built-in Netlify metadata vars `CONTEXT` and `BRANCH` are injected at BUILD TIME,
 * NOT automatically into HTTP-invoked Netlify Functions at runtime unless persisted.
 * This module validates BOTH:
 *   1. Build-time baked metadata (`_shared/build-context.json` created during Netlify build)
 *   2. Runtime context env (`process.env.LN_DEPLOY_ENV` + optional `CONTEXT`/`BRANCH` in tests)
 *
 * Fails CLOSED if context is missing, ambiguous, mismatched, or crosses prod/staging boundaries.
 */

const VALID_CONTEXTS = ['production', 'branch-deploy', 'deploy-preview'];
const VALID_DEPLOY_ENVS = ['production', 'staging', 'deploy-preview', 'branch-deploy'];

function readBuildMetadata() {
  try {
    const bundled = require('./build-context.json');
    if (bundled?.built === true) return bundled;
  } catch (_) {
    // Development and unit tests may run without a generated manifest.
  }

  try {
    // Static path relative to _shared/; bundled cleanly via included_files in netlify.toml
    const fs = require('fs');
    const path = require('path');
    const p = path.join(__dirname, 'build-context.json');
    if (fs && fs.existsSync && fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && parsed.built === true) {
        return parsed;
      }
    }
  } catch (_) {
    // Unbuilt or sandboxed JS runtime (unit tests pass process.env or _buildMetaOverride)
  }
  return null;
}

function extractSupabaseProjectRef(supabaseUrl) {
  if (!supabaseUrl || typeof supabaseUrl !== 'string') return null;
  const match = supabaseUrl.trim().match(/^https:\/\/([a-z0-9-]+)\.supabase\.co(?:\/.*)?$/i);
  return match ? match[1].toLowerCase() : null;
}

function normalizeRefOrUrl(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://')) {
    return extractSupabaseProjectRef(trimmed);
  }
  return trimmed.toLowerCase();
}

/**
 * Validates deployment context and provider boundaries. Fail-closed by default.
 * @param {Object} opts
 * @param {boolean} [opts.requireStripe=false]
 * @param {boolean} [opts.requireStripeWebhook=false]
 * @param {boolean} [opts.requirePayPal=false]
 * @param {boolean} [opts.requirePayPalWebhook=false]
 * @param {boolean} [opts.requireSupabase=false]
 * @param {boolean} [opts.requireResend=false]
 * @param {Object|null} [opts._buildMetaOverride] Used only for automated testing
 */
function validateRuntimeEnvironment(opts = {}) {
  const env = process.env || {};
  const buildMeta = opts._buildMetaOverride !== undefined ? opts._buildMetaOverride : readBuildMetadata();

  const runtimeContext = env.CONTEXT || '';
  const runtimeBranch = env.BRANCH || '';
  const manualPublicRelease = buildMeta?.built === true && buildMeta.manualPublicRelease === true &&
    buildMeta.context === 'production' && buildMeta.branch === 'master' && buildMeta.resolvedEnv === 'production';
  const declaredEnv = env.LN_DEPLOY_ENV || (manualPublicRelease ? 'production' : '');

  // Determine authoritative context & branch
  const context = (buildMeta && buildMeta.context) || runtimeContext;
  const branch = (buildMeta && buildMeta.branch) || runtimeBranch;

  if (!context || !VALID_CONTEXTS.includes(context)) {
    return {
      ok: false,
      statusCode: 503,
      error: `Fail-closed: Missing or unrecognized Netlify CONTEXT ("${context || 'empty'}"). Expected one of ${VALID_CONTEXTS.join(', ')}.`
    };
  }

  if (!branch) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Fail-closed: Missing Netlify BRANCH metadata. Cannot verify deployment isolation.'
    };
  }

  if (!declaredEnv || !VALID_DEPLOY_ENVS.includes(declaredEnv)) {
    return {
      ok: false,
      statusCode: 503,
      error: `Fail-closed: Missing or invalid LN_DEPLOY_ENV ("${declaredEnv || 'empty'}").`
    };
  }

  // Detect conflict between baked build metadata and runtime metadata (if both exist)
  if (buildMeta) {
    if (runtimeContext && runtimeContext !== buildMeta.context) {
      return {
        ok: false,
        statusCode: 500,
        error: `Fail-closed: Context mismatch between build ("${buildMeta.context}") and runtime ("${runtimeContext}").`
      };
    }
    if (runtimeBranch && runtimeBranch !== buildMeta.branch) {
      return {
        ok: false,
        statusCode: 500,
        error: `Fail-closed: Branch mismatch between build ("${buildMeta.branch}") and runtime ("${runtimeBranch}").`
      };
    }
  }

  // Enforce strict matrix between Netlify built-in CONTEXT, BRANCH, and LN_DEPLOY_ENV
  let resolvedEnv = null;
  if (context === 'production') {
    if ((branch !== 'main' && !manualPublicRelease) || declaredEnv !== 'production') {
      return {
        ok: false,
        statusCode: 500,
        error: `Fail-closed: Ambiguous production context (BRANCH="${branch}", LN_DEPLOY_ENV="${declaredEnv}"). Production requires main or an authorized manual public build, with production deployment metadata.`
      };
    }
    resolvedEnv = 'production';
  } else if (context === 'deploy-preview') {
    if (branch === 'main' || declaredEnv === 'production') {
      return {
        ok: false,
        statusCode: 400,
        error: `Fail-closed: Deploy Preview cannot target production branch or production environment (BRANCH="${branch}", LN_DEPLOY_ENV="${declaredEnv}").`
      };
    }
    if (declaredEnv !== 'deploy-preview') {
      return {
        ok: false,
        statusCode: 500,
        error: `Fail-closed: Deploy Preview requires LN_DEPLOY_ENV="deploy-preview" (got "${declaredEnv}").`
      };
    }
    resolvedEnv = 'deploy-preview';
  } else if (context === 'branch-deploy') {
    if (branch === 'main' || declaredEnv === 'production') {
      return {
        ok: false,
        statusCode: 400,
        error: `Fail-closed: Branch deploy ("${branch}") cannot operate in production mode.`
      };
    }
    if (branch === 'staging') {
      if (declaredEnv !== 'staging') {
        return {
          ok: false,
          statusCode: 500,
          error: `Fail-closed: Staging branch requires LN_DEPLOY_ENV="staging" (got "${declaredEnv}").`
        };
      }
      resolvedEnv = 'staging';
    } else {
      if (declaredEnv !== 'branch-deploy') {
        return {
          ok: false,
          statusCode: 500,
          error: `Fail-closed: Non-staging branch deploy requires LN_DEPLOY_ENV="branch-deploy" (got "${declaredEnv}").`
        };
      }
      resolvedEnv = 'branch-deploy';
    }
  }

  const isProduction = resolvedEnv === 'production';

  // Enforce Stripe credential boundary BEFORE Stripe SDK usage
  if (opts.requireStripe || opts.requireStripeWebhook) {
    const stripeSecret = env.STRIPE_SECRET_KEY || '';
    if (!stripeSecret) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Stripe payment configuration is missing (STRIPE_SECRET_KEY).'
      };
    }
    const isTestKey = stripeSecret.startsWith('sk_test_');
    const isLiveKey = stripeSecret.startsWith('sk_live_');

    if (!isTestKey && !isLiveKey) {
      return {
        ok: false,
        statusCode: 500,
        error: 'Fail-closed: Invalid STRIPE_SECRET_KEY prefix.'
      };
    }

    if (!isProduction && isLiveKey) {
      return {
        ok: false,
        statusCode: 400,
        error: `Security Mismatch: Live Stripe credentials rejected in ${resolvedEnv} context (BRANCH="${branch}"). Staging/previews require sk_test_ keys.`
      };
    }

    if (isProduction && isTestKey) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Configuration Mismatch: Stripe Test credentials rejected in production context.'
      };
    }

    const pubKey = env.STRIPE_PUBLISHABLE_KEY || '';
    if (pubKey) {
      if (!isProduction && pubKey.startsWith('pk_live_')) {
        return {
          ok: false,
          statusCode: 400,
          error: `Security Mismatch: Live Stripe publishable key rejected in ${resolvedEnv} context.`
        };
      }
      if (isProduction && pubKey.startsWith('pk_test_')) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Configuration Mismatch: Test Stripe publishable key rejected in production context.'
        };
      }
    }

    if (opts.requireStripeWebhook) {
      // Webhook signing secrets are endpoint-specific (do NOT classify test vs live by whsec_ prefix;
      // enforce environment match using Stripe cryptographic verification + event.livemode in handler).
      const whSecret = (env.STRIPE_WEBHOOK_SECRET || '').trim();
      if (!whSecret) {
        return {
          ok: false,
          statusCode: 500,
          error: 'Fail-closed: Endpoint-specific Stripe webhook signing secret (STRIPE_WEBHOOK_SECRET) is missing.'
        };
      }
    }
  }

  // Enforce PayPal credential boundary BEFORE PayPal API calls
  if (opts.requirePayPal || opts.requirePayPalWebhook) {
    const clientId = env.PAYPAL_CLIENT_ID || '';
    const clientSecret = env.PAYPAL_CLIENT_SECRET || '';
    const paypalEnv = env.PAYPAL_ENVIRONMENT || '';

    if (!clientId || !clientSecret || !paypalEnv) {
      return {
        ok: false,
        statusCode: 503,
        error: 'PayPal configuration is incomplete (PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENVIRONMENT required).'
      };
    }

    if (!isProduction && paypalEnv !== 'sandbox') {
      return {
        ok: false,
        statusCode: 400,
        error: `Security Mismatch: PayPal environment "${paypalEnv}" rejected in ${resolvedEnv} context. Non-production requires PAYPAL_ENVIRONMENT="sandbox".`
      };
    }

    if (isProduction && paypalEnv !== 'production') {
      return {
        ok: false,
        statusCode: 400,
        error: `Configuration Mismatch: PayPal environment "${paypalEnv}" rejected in production context.`
      };
    }

    if (opts.requirePayPalWebhook && !env.PAYPAL_WEBHOOK_ID) {
      return {
        ok: false,
        statusCode: 500,
        error: 'Fail-closed: PAYPAL_WEBHOOK_ID is missing.'
      };
    }
  }

  // Enforce Supabase database project boundary BEFORE database connection
  let verifiedStagingProject = false;
  if (opts.requireSupabase) {
    const supabaseUrl = env.SUPABASE_URL || '';
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
    const projectRef = extractSupabaseProjectRef(supabaseUrl);

    if (!supabaseUrl || !serviceRoleKey || !projectRef) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Fail-closed: Valid https://<project>.supabase.co SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.'
      };
    }

    const prodRef = normalizeRefOrUrl(env.PROD_SUPABASE_PROJECT_REF || env.PROD_SUPABASE_URL || (buildMeta && buildMeta.prodSupabaseRef) || '');
    const stagingRef = normalizeRefOrUrl(env.STAGING_SUPABASE_PROJECT_REF || env.STAGING_SUPABASE_URL || (buildMeta && buildMeta.stagingSupabaseRef) || '');
    const expectedRef = normalizeRefOrUrl(env.EXPECTED_SUPABASE_PROJECT_REF || '');

    if (!isProduction && prodRef && projectRef.toLowerCase() === prodRef) {
      return {
        ok: false,
        statusCode: 400,
        error: `Security Mismatch: ${resolvedEnv} environment attempted to connect to production Supabase project (${prodRef}).`
      };
    }

    if (isProduction && stagingRef && projectRef.toLowerCase() === stagingRef) {
      return {
        ok: false,
        statusCode: 400,
        error: `Configuration Mismatch: Production environment attempted to connect to staging Supabase project (${stagingRef}).`
      };
    }

    verifiedStagingProject = resolvedEnv === 'staging' && Boolean(stagingRef) && projectRef.toLowerCase() === stagingRef;

    if (expectedRef && projectRef.toLowerCase() !== expectedRef) {
      return {
        ok: false,
        statusCode: 400,
        error: `Configuration Mismatch: Connected Supabase project (${projectRef}) does not match expected ref (${expectedRef}).`
      };
    }
  }

  // Enforce Resend API credential presence when required (does NOT assume key prefixes imply verification)
  if (opts.requireResend) {
    const resendKey = (env.RESEND_API_KEY || '').trim();
    if (!resendKey) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Fail-closed: RESEND_API_KEY is required for email dispatch.'
      };
    }
  }

  // Determine authoritative site URL (production always uses https://www.lisanicoleny.com)
  const deployUrl = isProduction
    ? 'https://www.lisanicoleny.com'
    : (env.DEPLOY_PRIME_URL || (buildMeta && buildMeta.deployUrl) || env.URL || 'https://staging.lisanicoleny.com');

  return {
    ok: true,
    context,
    branch,
    resolvedEnv,
    isProduction,
    isSandbox: !isProduction,
    verifiedStagingProject,
    deployUrl
  };
}

module.exports = {
  validateRuntimeEnvironment,
  extractSupabaseProjectRef,
  normalizeRefOrUrl
};
