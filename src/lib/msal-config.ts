/**
 * MSAL Authentication Configuration
 *
 * Configures Microsoft Authentication Library for reading
 * Conditional Access policies from any Entra ID tenant.
 */

import { Configuration, LogLevel, RedirectRequest } from "@azure/msal-browser";

// Skaylink multi-tenant SPA registration. Override for local or customer-hosted
// deployments through NEXT_PUBLIC_MSAL_CLIENT_ID at build time.
const CLIENT_ID =
  process.env.NEXT_PUBLIC_MSAL_CLIENT_ID || "d2047e2f-68fe-4abf-9daf-ddd544b9fa6f";

// Use the current origin as the redirect URI. Each deployed origin must be
// registered as a Single-page application redirect URI in Microsoft Entra ID.
const REDIRECT_URI =
  typeof window !== "undefined"
    ? window.location.origin
    : process.env.NEXT_PUBLIC_MSAL_REDIRECT_URI ?? "http://<scrubbed-url-domain>";

export const msalConfig: Configuration = {
  auth: {
    clientId: CLIENT_ID,
    authority: "https://<scrubbed-url-domain>/common",
    redirectUri: REDIRECT_URI,
  },
  cache: {
    cacheLocation: "sessionStorage",
  },
  system: {
    loggerOptions: {
      loggerCallback: (level, message, containsPii) => {
        if (containsPii) return;
        switch (level) {
          case LogLevel.Error:
            console.error(message);
            break;
          case LogLevel.Warning:
            console.warn(message);
            break;
          case LogLevel.Info:
            // console.info(message);
            break;
          case LogLevel.Verbose:
            // console.debug(message);
            break;
        }
      },
      logLevel: LogLevel.Warning,
    },
  },
};

// ─── Graph Permission Scopes ─────────────────────────────────────────────────
// These are the delegated permissions needed to read CA policies and resolve
// the service principals / named locations they reference.

export const graphScopes = {
  /** Read Conditional Access policies */
  policyRead: "Policy.Read.All",
  /** Read service principal metadata (to describe excluded apps) */
  applicationRead: "Application.Read.All",
  /** Read directory objects (groups, roles, users referenced in policies) */
  directoryRead: "Directory.Read.All",
  /** Read sign-in logs, to find apps with no service principal */
  auditLogRead: "AuditLog.Read.All",
};

/**
 * AuditLog.Read.All is deliberately absent: it needs admin consent and Entra ID
 * P1, so asking up front blocks the whole analysis in tenants that can't grant
 * it. Requested incrementally when the scan is switched on.
 */
const baseScopes = [
  graphScopes.policyRead,
  graphScopes.applicationRead,
  graphScopes.directoryRead,
];

export function scopesFor(includeSignInLogs: boolean): string[] {
  return includeSignInLogs ? [...baseScopes, graphScopes.auditLogRead] : [...baseScopes];
}

export const loginRequest: RedirectRequest = { scopes: [...baseScopes] };

export const graphTokenRequest = {
  scopes: ["https://<scrubbed-url-domain>/.default"],
};

/**
 * A response MSAL didn't consume makes its `isInPopup()` preflight true, after
 * which every `acquireTokenSilent` fails with `block_nested_popups` for the
 * session. Both hash and query - MSAL supports a hybrid response format.
 */
export function hasAuthResponseInUrl(hash: string, search: string): boolean {
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  if (hashParams.has("state")) return true;
  const queryParams = new URLSearchParams(search.replace(/^\?/, ""));
  return queryParams.has("state");
}
