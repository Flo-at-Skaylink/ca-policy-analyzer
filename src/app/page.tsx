"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { useIsAuthenticated, useMsal } from "@azure/msal-react";
import { loadTenantContext, TenantContext } from "@/lib/graph-client";
import { analyzeAllPolicies, AnalysisResult, calculateCompositeScore, CompositeScoreResult, withExtraFindings } from "@/lib/analyzer";
import { analyzeTemplates, TemplateAnalysisResult } from "@/lib/template-matcher";
import { fetchGitHubTemplates, fetchLayeredGitHubTemplates } from "@/lib/github-templates";
import { runCISAlignment, CISAlignmentResult } from "@/data/cis-benchmarks";
import { Dashboard } from "@/components/dashboard";
import { PolicyList } from "@/components/policy-list";
import { FindingsList } from "@/components/findings-list";
import { TemplatesView } from "@/components/templates-view";
import { CISView } from "@/components/cis-view";
import { ExclusionsView } from "@/components/exclusions-view";
import { LocationsView } from "@/components/locations-view";
import { PersonaView } from "@/components/persona-view";
import { analyzeNamedLocations, LocationAnalysisResult } from "@/lib/location-analyzer";
import { analyzePersonaCoverage, PersonaCoverageResult } from "@/lib/persona-coverage";
import { analyzeSignInAppGap } from "@/lib/signin-app-gap";
import { buildZeroTrustScorecard, ZeroTrustScorecard } from "@/lib/zero-trust-scorecard";
import { analyzeBaselineGaps, BaselineGapResult } from "@/lib/baseline-gap";
import { TemplateCategory } from "@/data/policy-templates";
import { BaselineGapView } from "@/components/baseline-gap-view";
import { PolicyPlansView } from "@/components/policy-plans-view";
import { exportToExcel, exportToPowerPoint, loadDefaultLogo } from "@/lib/export-utils";
import { buildTenantContextFromOfflineExport, OfflineExportPayload } from "@/lib/offline-import";
import { scopesFor } from "@/lib/msal-config";
import { RUN_STEPS, liveStepList, offlineStepList } from "@/lib/run-steps";
import { RunProgress } from "@/components/run-progress";
import { ScanComplete } from "@/components/scan-complete";
import { Shield, Play, Download, RefreshCw, LayoutDashboard, FileText, AlertTriangle, Layers, CheckSquare, BookOpen, FileSpreadsheet, Presentation, MapPin, Users, GitCompareArrows, ScanSearch, FlaskConical } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type ViewTab = "dashboard" | "policies" | "findings" | "templates" | "baseline" | "cis" | "locations" | "personas" | "ms-learn" | "policyPlans";
const OFFLINE_IMPORT_WARNING_BYTES = 20 * 1024 * 1024;
const OFFLINE_IMPORT_HARD_LIMIT_BYTES = 50 * 1024 * 1024;

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

const SIGNIN_SCAN_KEY = "includeSignInLogs";

interface RunPlan {
  steps: string[];
  note?: string;
}

const COMPLETION_HOLD_MS = 3200;

/** Never 0s - a run that fast still took a moment worth naming. */
function elapsedSeconds(startedAt: number): number {
  return Math.max(1, Math.round((Date.now() - startedAt) / 1000));
}

interface Completion {
  steps: number;
  seconds: number;
  /** First run: panel takes over full-screen. Re-scan: renders as a card, so
   * the results view isn't yanked away for three seconds. */
  takeover: boolean;
}

export default function Home() {
  const isAuthenticated = useIsAuthenticated();
  const { instance, accounts } = useMsal();

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [context, setContext] = useState<TenantContext | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [templateResult, setTemplateResult] = useState<TemplateAnalysisResult | null>(null);
  const [customRepoDisplay, setCustomRepoDisplay] = useState<string | null>(null);
  const [cisResult, setCisResult] = useState<CISAlignmentResult | null>(null);
  const [personaResult, setPersonaResult] = useState<PersonaCoverageResult | null>(null);
  const [scorecard, setScorecard] = useState<ZeroTrustScorecard | null>(null);
  const [compositeScore, setCompositeScore] = useState<CompositeScoreResult | null>(null);
  const [locationResult, setLocationResult] = useState<LocationAnalysisResult | null>(null);
  const [activeTab, setActiveTab] = useState<ViewTab>("dashboard");
  const [error, setError] = useState<string | null>(null);
  const [hideMicrosoft, setHideMicrosoft] = useState(false);
  const [baselineCategory, setBaselineCategory] = useState<TemplateCategory | null>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [includeSignInLogs, setIncludeSignInLogs] = useState(true);
  const [runPlan, setRunPlan] = useState<RunPlan | null>(null);
  const [completion, setCompletion] = useState<Completion | null>(null);

  useEffect(() => {
    if (!completion) return;
    const timer = setTimeout(() => setCompletion(null), COMPLETION_HOLD_MS);
    return () => clearTimeout(timer);
  }, [completion]);

  // Client only: this page is statically exported, so there is no localStorage
  // while it prerenders.
  useEffect(() => {
    setIncludeSignInLogs(localStorage.getItem(SIGNIN_SCAN_KEY) !== "false");
  }, []);

  const toggleSignInLogs = useCallback((next: boolean) => {
    setIncludeSignInLogs(next);
    localStorage.setItem(SIGNIN_SCAN_KEY, String(next));
  }, []);

  const setAppMode = useCallback((mode: "offline" | "live" | null) => {
    if (mode === null) {
      localStorage.removeItem("caAnalyzerMode");
    } else {
      localStorage.setItem("caAnalyzerMode", mode);
    }
    window.dispatchEvent(new CustomEvent("ca-analyzer-mode", { detail: mode }));
  }, []);

  useEffect(() => {
    if (!result) setAppMode(null);
  }, [result, setAppMode]);

  const executeAnalysis = useCallback(async (ctx: TenantContext) => {
    setContext(ctx);

    setProgress(RUN_STEPS.analyzePolicies);
    const analysisResult = analyzeAllPolicies(ctx);
    setResult(analysisResult);

    setProgress(RUN_STEPS.templates);
    let activeTemplates = analyzeTemplates(ctx);
    setTemplateResult(activeTemplates);

    // Stays inside the template step - it is template work.
    const savedRepoUrl = localStorage.getItem("customRepoUrl");
    if (savedRepoUrl) {
      // Saved value is either a plain URL string (legacy) or a JSON
      // `{ url, fallbackUrl }` payload for layered baselines.
      let parsedUrl = savedRepoUrl;
      let parsedFallback: string | undefined;
      if (savedRepoUrl.startsWith("{")) {
        try {
          const j = JSON.parse(savedRepoUrl) as { url?: string; fallbackUrl?: string };
          if (j.url) parsedUrl = j.url;
          parsedFallback = j.fallbackUrl;
        } catch {
          // Fall through and treat as a plain URL.
        }
      }
      const custom = parsedFallback
        ? await fetchLayeredGitHubTemplates(parsedUrl, parsedFallback)
        : await fetchGitHubTemplates(parsedUrl);
      if (custom.templates.length > 0) {
        activeTemplates = analyzeTemplates(ctx, custom.templates);
        setTemplateResult(activeTemplates);
        setCustomRepoDisplay(custom.repoDisplay);
      } else {
        localStorage.removeItem("customRepoUrl");
      }
    }

    // One step from here on: local computation, so finer labels only flicker.
    setProgress(RUN_STEPS.posture);
    const cis = runCISAlignment(ctx);
    setCisResult(cis);

    const locResult = analyzeNamedLocations(ctx);
    setLocationResult(locResult);

    const persona = analyzePersonaCoverage(ctx);
    setPersonaResult(persona);

    const signInGap = analyzeSignInAppGap(ctx, activeTemplates);

    // withExtraFindings re-derives summary and score, so the dashboard,
    // completion panel and export can't disagree with the Findings tab.
    const mergedResult = withExtraFindings(ctx, analysisResult, [
      ...persona.findings,
      ...signInGap.findings,
    ]);
    if (mergedResult !== analysisResult) setResult(mergedResult);

    const composite = calculateCompositeScore(mergedResult, cis, activeTemplates);
    setCompositeScore(composite);

    const zt = buildZeroTrustScorecard(ctx, mergedResult, persona);
    setScorecard(zt);

    setActiveTab("dashboard");
  }, []);

  /** Lazy-derived baseline gap report. Recomputes whenever templates or context change. */
  const baselineGapResult: BaselineGapResult | null = useMemo(() => {
    if (!context || !templateResult) return null;
    return analyzeBaselineGaps(context, templateResult, baselineCategory);
  }, [context, templateResult, baselineCategory]);

  /** Load templates from a custom GitHub repo and re-run template analysis */
  const handleLoadGitHub = useCallback(async (url: string, fallbackUrl?: string): Promise<string | null> => {
    if (!context) return "Run an analysis first before loading custom templates.";
    const result = fallbackUrl
      ? await fetchLayeredGitHubTemplates(url, fallbackUrl)
      : await fetchGitHubTemplates(url);
    if (result.error && result.templates.length === 0) return result.error;
    const templates = analyzeTemplates(context, result.templates);
    setTemplateResult(templates);
    setCustomRepoDisplay(result.repoDisplay);
    // Persist as JSON when a fallback is in play, otherwise keep the legacy
    // plain-string format so older saved values still work.
    if (fallbackUrl) {
      localStorage.setItem(
        "customRepoUrl",
        JSON.stringify({ url, fallbackUrl })
      );
    } else {
      localStorage.setItem("customRepoUrl", url);
    }
    return result.error ?? null; // partial error (some files skipped)
  }, [context]);

  /** Reset back to built-in templates */
  const handleResetTemplates = useCallback(() => {
    if (!context) return;
    const templates = analyzeTemplates(context);
    setTemplateResult(templates);
    setCustomRepoDisplay(null);
    localStorage.removeItem("customRepoUrl");
  }, [context]);

  /** Explicit, so "Re-scan with sign-in logs" can override the saved
   * preference for a single run. */
  const runAnalysis = useCallback(async (withSignInLogs: boolean) => {
    if (!accounts[0]) return;
    const steps = liveStepList(withSignInLogs);
    const startedAt = Date.now();
    setLoading(true);
    setError(null);
    setCompletion(null);
    setRunPlan({
      steps,
      note: withSignInLogs ? undefined : "sign-in log scan skipped",
    });

    try {
      setAppMode("live");
      const ctx = await loadTenantContext(instance, accounts[0], setProgress, {
        includeSignInLogs: withSignInLogs,
      });
      await executeAnalysis(ctx);
      setCompletion({
        steps: steps.length,
        seconds: elapsedSeconds(startedAt),
        takeover: result === null,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Unknown error occurred";
      setError(msg);
      console.error("Analysis failed:", e);
    } finally {
      setLoading(false);
      setProgress("");
      setRunPlan(null);
    }
  }, [instance, accounts, executeAnalysis, setAppMode, result]);

  const handleLogin = useCallback(() => {
    setAppMode("live");
    // Turning the scan on later triggers incremental consent from the auth
    // provider.
    instance.loginRedirect({ scopes: scopesFor(includeSignInLogs) }).catch((e) => {
      console.error("Login failed:", e);
    });
  }, [instance, setAppMode, includeSignInLogs]);

  const handleOfflineImport = useCallback(async (file: File) => {
    const startedAt = Date.now();
    setLoading(true);
    setError(null);
    setCompletion(null);
    const isLargeFile = file.size > OFFLINE_IMPORT_WARNING_BYTES;
    setRunPlan({
      steps: offlineStepList,
      note: isLargeFile
        ? "Large assessment file detected. Processing may take longer and require additional browser memory."
        : undefined,
    });

    try {
      setProgress(RUN_STEPS.parseOffline);
      if (file.size > OFFLINE_IMPORT_HARD_LIMIT_BYTES) {
        throw new Error(
          `This assessment file (${formatMiB(file.size)}) exceeds the current 50 MiB safety limit.`
        );
      }
      const text = await file.text();
      const parsed = JSON.parse(text) as OfflineExportPayload;

      const asAny = parsed as Record<string, unknown>;
      if (asAny.policyResults !== undefined || asAny.findings !== undefined || asAny.overallScore !== undefined) {
        throw new Error(
          "This looks like an analysis results export, not a raw policy export. " +
          "To use offline mode, export your policies directly from PowerShell using " +
          "Get-MgIdentityConditionalAccessPolicy | ConvertTo-Json -Depth 10, then upload that file."
        );
      }

      const ctx = buildTenantContextFromOfflineExport(parsed);
      if (ctx.policies.length === 0) {
        throw new Error("No Conditional Access policies found. Make sure you're uploading a raw Graph PowerShell export (Get-MgIdentityConditionalAccessPolicy | ConvertTo-Json -Depth 10).");
      }
      setAppMode("offline");
      await executeAnalysis(ctx);
      setCompletion({
        steps: offlineStepList.length,
        seconds: elapsedSeconds(startedAt),
        takeover: result === null,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to import offline export";
      setError(msg);
      console.error("Offline import failed:", e);
    } finally {
      setLoading(false);
      setProgress("");
      setRunPlan(null);
    }
  }, [executeAnalysis, setAppMode, result]);

  const exportResults = useCallback(() => {
    if (!result) return;
    const exportData = { ...result, compositeScore: compositeScore ?? undefined };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ca-analysis-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [result, compositeScore]);

  const completionPanel =
    completion && result ? (
      <ScanComplete
        summary={result.tenantSummary}
        score={compositeScore?.overall ?? result.overallScore}
        grade={compositeScore?.grade}
        steps={completion.steps}
        seconds={completion.seconds}
        signInScanRan={!!context?.unregisteredSignInApps}
        onRescanWithSignInLogs={
          isAuthenticated ? () => void runAnalysis(true) : null
        }
        onDismiss={() => setCompletion(null)}
      />
    ) : null;

  // ── Not Authenticated and no offline result yet ──────────────────────
  if (!isAuthenticated && !result) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <Shield className="h-16 w-16 text-blue-500 mb-6" />
        <h2 className="text-3xl font-bold text-white mb-3">
          CA Policy Analyzer
        </h2>
        <p className="max-w-lg text-gray-400 mb-2">
          Analyze Conditional Access policies for best practices, FOCI token-sharing risks, and known bypasses.
          Built on research by{" "}
          <a
            href="https://www.entrascopes.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-400 underline hover:text-blue-300"
          >
            Fabian Bader / EntraScopes
          </a>.
        </p>
        <div className="mt-8 grid w-full max-w-4xl gap-4 text-left md:grid-cols-2">
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-5">
            <p className="text-sm font-medium text-gray-100">Offline export import</p>
            <p className="mt-1 text-xs text-gray-400">
              Default mode for least privilege and fully offline analysis. Export once, then upload JSON.
            </p>
            <p className="mt-2 text-xs text-gray-500">
              Files over 20 MiB may take longer to process. The current safety limit is 50 MiB.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <label
                htmlFor="offline-import"
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-500"
              >
                <Download className="h-4 w-4" />
                Import Offline Export
              </label>
              <Link
                href="/offline-export"
                className="inline-flex items-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800"
              >
                Offline Export Instructions
              </Link>
            </div>
            <input
              id="offline-import"
              type="file"
              accept=".json,application/json"
              className="hidden"
              disabled={loading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleOfflineImport(file);
                  e.target.value = "";
                }
              }}
            />
          </div>

          <div className="rounded-xl border border-gray-800 bg-gray-900 p-5">
            <p className="text-sm font-medium text-gray-200">Direct tenant connection</p>
            <p className="mt-1 text-xs text-gray-500">
              Connect live to Microsoft Graph for real-time reads using delegated permissions.
            </p>
            <p className="mt-2 text-xs text-gray-600">
              Requires <code className="text-gray-400">Policy.Read.All</code>,{" "}
              <code className="text-gray-400">Application.Read.All</code> and{" "}
              <code className="text-gray-400">Directory.Read.All</code>
              {includeSignInLogs && (
                <>
                  , plus <code className="text-gray-400">AuditLog.Read.All</code> for the
                  sign-in log scan
                </>
              )}
              . All read-only.
            </p>

            <SignInScanToggle
              className="mt-4"
              checked={includeSignInLogs}
              onChange={toggleSignInLogs}
            />

            <button
              onClick={handleLogin}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm font-medium text-white hover:bg-gray-700"
            >
              <Play className="h-4 w-4" />
              Connect Tenant
              <span className="text-xs text-gray-500">
                ({includeSignInLogs ? 4 : 3} permissions)
              </span>
            </button>
          </div>
        </div>

        {loading && runPlan && (
          <div className="mt-10 flex justify-center">
            <RunProgress steps={runPlan.steps} current={progress} note={runPlan.note} />
          </div>
        )}
        {error && (
          <div className="mt-8 max-w-md rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-left text-sm text-red-400">
            {error}
          </div>
        )}
      </div>
    );
  }

  // ── Authenticated but not yet analyzed ────────────────────────────────
  if (isAuthenticated && !result) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <Shield className="h-12 w-12 text-blue-500 mb-4" />
        <h2 className="text-2xl font-bold text-white mb-2">
          Ready to Analyze
        </h2>
        <p className="max-w-md text-gray-400 mb-6">
          Connected as{" "}
          <strong className="text-white">
            {accounts[0]?.name ?? accounts[0]?.username}
          </strong>
          . Click below to read your CA policies via Microsoft Graph and run the
          best-practice analysis.
        </p>

        {error && (
          <div className="mb-4 max-w-md rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
            {error}
          </div>
        )}

        {loading && runPlan ? (
          <div className="flex justify-center">
            <RunProgress steps={runPlan.steps} current={progress} note={runPlan.note} />
          </div>
        ) : (
          <>
            <SignInScanToggle
              checked={includeSignInLogs}
              onChange={toggleSignInLogs}
            />

            <p className="mt-3 text-xs text-gray-500">
              {includeSignInLogs
                ? "Run time: slower - the sign-in log scan is the heaviest step"
                : "Run time: fastest - no audit log queries"}
            </p>

            <button
              onClick={() => runAnalysis(includeSignInLogs)}
              className="mt-5 flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
            >
              <Play className="h-4 w-4" />
              {includeSignInLogs ? "Run Analysis with sign-in logs" : "Run Analysis"}
            </button>

            {includeSignInLogs && (
              <p className="mt-3 max-w-md text-xs text-gray-600">
                If this session has not granted{" "}
                <code className="text-gray-500">AuditLog.Read.All</code> yet, Microsoft asks
                for consent once before the scan starts.
              </p>
            )}

            {/* A cached MSAL session (e.g. reused browser tab) lands a user
                here even when they intend to use offline import instead - the
                import control must stay reachable, not just on the signed-out
                landing screen. */}
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <label
                htmlFor="offline-import-authed"
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800"
              >
                <Download className="h-4 w-4" />
                Import Offline Export Instead
              </label>
              <Link
                href="/offline-export"
                className="inline-flex items-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800"
              >
                Offline Export Instructions
              </Link>
            </div>
            <input
              id="offline-import-authed"
              type="file"
              accept=".json,application/json"
              className="hidden"
              disabled={loading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleOfflineImport(file);
                  e.target.value = "";
                }
              }}
            />
          </>
        )}
      </div>
    );
  }

  if (!result || !context || !templateResult || !cisResult || !locationResult || !personaResult || !scorecard) {
    if (completion?.takeover && completionPanel) {
      return (
        <div className="flex items-center justify-center py-24">
          {completionPanel}
        </div>
      );
    }
    return (
      <div className="flex items-center justify-center py-32">
        {loading && runPlan ? (
          <RunProgress steps={runPlan.steps} current={progress} note={runPlan.note} />
        ) : (
          <div className="text-red-400">{error || "Analysis failed"}</div>
        )}
      </div>
    );
  }

  const handleExportPptx = async () => {
    setProgress("Preparing PowerPoint...");
    try {
      const logo = logoBase64 ?? await loadDefaultLogo();
      if (!logoBase64) setLogoBase64(logo);
      await exportToPowerPoint(result, templateResult, cisResult, context, locationResult, logo, compositeScore);
    } finally {
      setProgress("");
    }
  };

  return (
    <div>
      {/* Completion card for re-scans; first-run takeover is handled above. */}
      {completion && !completion.takeover && (
        <div className="mb-6">{completionPanel}</div>
      )}
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Conditional Access Assessment
          </h1>
          <p className="mt-1 text-sm text-gray-400">
            {context.policies.length} policies analyzed
            {customRepoDisplay && (
              <span className="ml-2 text-blue-400">
                · Custom framework: {customRepoDisplay}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-xs text-gray-400 hover:bg-gray-800">
            <input
              type="checkbox"
              checked={hideMicrosoft}
              onChange={(e) => setHideMicrosoft(e.target.checked)}
              className="accent-blue-500"
            />
            Hide Microsoft-Managed
          </label>
          <button
            onClick={() => runAnalysis(includeSignInLogs)}
            disabled={loading || !isAuthenticated}
            title={!isAuthenticated ? "Sign in to re-scan the tenant" : undefined}
            className="flex items-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 disabled:opacity-50"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            Re-scan
          </button>
          <button
            onClick={exportResults}
            className="flex items-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800"
          >
            <Download className="h-4 w-4" />
            JSON
          </button>
          <button
            onClick={() => exportToExcel(result, templateResult, cisResult, context, locationResult, compositeScore)}
            className="flex items-center gap-2 rounded-lg border border-green-700/60 bg-green-900/20 px-3 py-2 text-sm text-green-300 hover:bg-green-900/40"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </button>
          <button
            onClick={handleExportPptx}
            className="flex items-center gap-2 rounded-lg border border-orange-700/60 bg-orange-900/20 px-3 py-2 text-sm text-orange-300 hover:bg-orange-900/40"
          >
            <Presentation className="h-4 w-4" />
            PowerPoint
          </button>
        </div>
      </div>

      {/* Loading overlay */}
      {loading && runPlan && (
        <div className="mb-6 flex justify-center rounded-lg border border-gray-800 bg-gray-900/80 p-5">
          <RunProgress steps={runPlan.steps} current={progress} note={runPlan.note} />
        </div>
      )}

      {/* Tabs */}
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-gray-800">
        <TabButton active={activeTab === "dashboard"} onClick={() => setActiveTab("dashboard")} icon={<LayoutDashboard className="h-4 w-4" />} label="Dashboard" />
        <TabButton active={activeTab === "policies"} onClick={() => setActiveTab("policies")} icon={<FileText className="h-4 w-4" />} label={`Policies (${context.policies.length})`} />
        <TabButton active={activeTab === "findings"} onClick={() => setActiveTab("findings")} icon={<AlertTriangle className="h-4 w-4" />} label={`Findings (${result.findings.length})`} />
        <TabButton active={activeTab === "templates"} onClick={() => setActiveTab("templates")} icon={<Layers className="h-4 w-4" />} label="Templates" />
        <TabButton active={activeTab === "baseline"} onClick={() => setActiveTab("baseline")} icon={<GitCompareArrows className="h-4 w-4" />} label="Baseline Gap" />
        <TabButton active={activeTab === "cis"} onClick={() => setActiveTab("cis")} icon={<CheckSquare className="h-4 w-4" />} label="CIS" />
        <TabButton active={activeTab === "locations"} onClick={() => setActiveTab("locations")} icon={<MapPin className="h-4 w-4" />} label="Locations" />
        <TabButton active={activeTab === "personas"} onClick={() => setActiveTab("personas")} icon={<Users className="h-4 w-4" />} label="Personas" />
        <TabButton active={activeTab === "policyPlans"} onClick={() => setActiveTab("policyPlans")} icon={<FlaskConical className="h-4 w-4" />} label="Policy Plans" />
        <TabButton active={activeTab === "ms-learn"} onClick={() => setActiveTab("ms-learn")} icon={<BookOpen className="h-4 w-4" />} label="MS Learn" />
      </div>

      {/* Content */}
      {activeTab === "dashboard" && <Dashboard result={result} context={context} personaResult={personaResult} zeroTrustScorecard={scorecard} compositeScore={compositeScore} onNavigate={(tab) => setActiveTab(tab as ViewTab)} />}
      {activeTab === "policies" && <PolicyList policies={context.policies} hideMicrosoft={hideMicrosoft} />}
      {activeTab === "findings" && <FindingsList findings={result.findings} policies={context.policies} />}
      {activeTab === "templates" && <TemplatesView result={templateResult} context={context} onLoadGitHub={handleLoadGitHub} customRepoDisplay={customRepoDisplay} onReset={handleResetTemplates} />}
      {activeTab === "baseline" && <BaselineGapView result={baselineGapResult} category={baselineCategory} onCategoryChange={setBaselineCategory} />}
      {activeTab === "cis" && <CISView result={cisResult} />}
      {activeTab === "locations" && <LocationsView result={locationResult} />}
      {activeTab === "personas" && <PersonaView result={personaResult} context={context} />}
      {activeTab === "policyPlans" && <PolicyPlansView context={context} analysis={result} />}
      {activeTab === "ms-learn" && (
        <div className="rounded-lg border border-gray-800 bg-gray-900 p-8 text-center">
          <BookOpen className="mx-auto mb-4 h-10 w-10 text-blue-400" />
          <h3 className="text-lg font-semibold text-white">Microsoft Learn</h3>
          <p className="mt-2 text-sm text-gray-400">
            Explore official Microsoft documentation for Conditional Access.
          </p>
          <a
            href="https://learn.microsoft.com/en-us/entra/identity/conditional-access/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700"
          >
            Open Microsoft Learn
          </a>
        </div>
      )}
    </div>
  );
}

function SignInScanToggle({
  checked,
  onChange,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex max-w-md cursor-pointer items-start gap-3 rounded-lg border border-gray-800 bg-gray-950/60 p-3 text-left",
        className
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-blue-500"
      />
      <span>
        <span className="block text-xs font-medium text-gray-300">
          Include sign-in log scan
        </span>
        <span className="mt-1 block text-xs text-gray-600">
          {checked
            ? "Adds AuditLog.Read.All. Detects unregistered apps and client-ID gaps, but takes longer."
            : "Fastest and least-privileged mode. Uses the three core read-only permissions only."}
        </span>
      </span>
    </label>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm transition-colors",
        active
          ? "border-blue-500 text-blue-400"
          : "border-transparent text-gray-500 hover:text-gray-300"
      )}
    >
      {icon}
      {label}
    </button>
  );
}
