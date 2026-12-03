import Link from "next/link";

const codeClass =
  "overflow-x-auto rounded-lg border border-gray-800 bg-gray-950 p-4 text-xs text-gray-300";

export default function OfflineExportGuidePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-gray-400 hover:text-gray-200"
        >
          ← Back to analyzer
        </Link>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6">
        <h2 className="text-2xl font-bold text-white">Offline Export Guide</h2>
        <p className="mt-2 text-sm text-gray-400">
          Use the Skaylink collector package on a workstation that can reach Microsoft Graph,
          then import the validated JSON export into CA Policy Analyzer. The collection uses
          delegated, read-only Microsoft Graph permissions and does not change Microsoft Entra
          objects.
        </p>
        <div className="mt-4 rounded-lg border border-cyan-900/60 bg-cyan-950/30 p-4 text-sm text-cyan-100">
          <strong>Recommended workflow:</strong> keep the launcher and exporter together, run
          <code className="mx-1 text-cyan-200">Start-SkaylinkCAAssessment.ps1</code>, review the
          completion summary, and transfer only the validated export through the agreed secure
          method.
        </div>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 space-y-4">
        <h3 className="text-lg font-semibold text-white">1) Prepare the supplied scripts</h3>
        <p className="text-sm text-gray-400">
          Save both files from the Skaylink assessment package in the same dedicated working
          directory. Do not rename, separate, or modify them before execution.
        </p>
        <div className="overflow-x-auto rounded-lg border border-gray-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-950 text-gray-300">
              <tr>
                <th className="px-4 py-3 font-medium">File</th>
                <th className="px-4 py-3 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800 text-gray-400">
              <tr>
                <td className="px-4 py-3 align-top">
                  <code className="text-gray-200">Start-SkaylinkCAAssessment.ps1</code>
                </td>
                <td className="px-4 py-3">
                  Recommended customer-friendly launcher. It obtains an optional sign-in name,
                  starts the exporter, and keeps the shell open so the result can be reviewed.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 align-top">
                  <code className="text-gray-200">Export-SkaylinkCAAssessment.ps1</code>
                </td>
                <td className="px-4 py-3">
                  Collector and advanced entry point. It prepares the required Graph modules,
                  authenticates, collects the data, validates the JSON contract, writes the
                  export and log, and disconnects the Graph session.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <pre className={codeClass}>
{`C:\\Temp\\Skaylink-CA-Assessment\\
├── Start-SkaylinkCAAssessment.ps1
├── Export-SkaylinkCAAssessment.ps1
└── Output\\                         # Created automatically`}
        </pre>
        <div className="grid gap-3 text-sm text-gray-400 sm:grid-cols-2">
          <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-4">
            <p className="font-medium text-gray-200">Workstation requirements</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Windows PowerShell 5.1 or PowerShell 7</li>
              <li>Internet access to Microsoft Graph</li>
              <li>PowerShell Gallery access for the initial module installation</li>
              <li>An approved Microsoft Entra account and delegated consent</li>
            </ul>
          </div>
          <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-4">
            <p className="font-medium text-gray-200">Module handling</p>
            <p className="mt-2">
              The exporter pins the required Microsoft Graph PowerShell modules to version
              <code className="mx-1 text-gray-200">2.41.2</code> and installs missing modules for
              the current user. Local administrator rights are normally not required.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 space-y-4">
        <h3 className="text-lg font-semibold text-white">2) Run the customer launcher</h3>
        <p className="text-sm text-gray-400">
          Open PowerShell, change to the directory that contains both scripts, and run the
          launcher. If Windows blocks a downloaded script, use the process-scoped execution
          policy only when your organization permits it.
        </p>
        <pre className={codeClass}>
{`cd 'C:\\Temp\\Skaylink-CA-Assessment'

# Only if required and permitted by your security policy:
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope Process

.\\Start-SkaylinkCAAssessment.ps1`}
        </pre>
        <div className="space-y-3 text-sm text-gray-300">
          <p className="font-medium text-white">During the run:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Enter the Microsoft Entra sign-in name when prompted, or press <strong>Enter</strong>
              to use normal Microsoft account selection.
            </li>
            <li>
              Choose whether to include optional sign-in analysis. Press <strong>Enter</strong> or
              enter <strong>Y</strong> to include it; enter <strong>N</strong> to continue without
              <code className="mx-1 text-gray-200">AuditLog.Read.All</code>.
            </li>
            <li>Authenticate to Microsoft Graph and complete any required consent process.</li>
            <li>Wait while the exporter collects, validates, and writes the output.</li>
          </ol>
        </div>
        <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-4 text-sm text-gray-400">
          <p className="font-medium text-gray-200">Optional login hint</p>
          <p className="mt-1">
            A login hint only assists account selection. It is not a password, does not bypass
            MFA or Conditional Access, and does not grant consent.
          </p>
          <pre className="mt-3 overflow-x-auto text-xs text-gray-300">
{`.\\Start-SkaylinkCAAssessment.ps1 -LoginHint 'admin@customer.example'

# Explicitly use normal Microsoft account selection:
.\\Start-SkaylinkCAAssessment.ps1 -LoginHint ''`}
          </pre>
        </div>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 space-y-4">
        <h3 className="text-lg font-semibold text-white">3) Review permissions and data scope</h3>
        <p className="text-sm text-gray-400">
          The exporter requests delegated read permissions for the signed-in user. It does not
          request write permissions, use application secrets or certificates, or create an app
          registration.
        </p>
        <div className="overflow-x-auto rounded-lg border border-gray-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-950 text-gray-300">
              <tr>
                <th className="px-4 py-3 font-medium">Permission</th>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800 text-gray-400">
              <tr>
                <td className="px-4 py-3"><code className="text-gray-200">Policy.Read.All</code></td>
                <td className="px-4 py-3">Always</td>
                <td className="px-4 py-3">Conditional Access, Named Locations, and Authentication Strengths</td>
              </tr>
              <tr>
                <td className="px-4 py-3"><code className="text-gray-200">Application.Read.All</code></td>
                <td className="px-4 py-3">Always</td>
                <td className="px-4 py-3">Service principals and referenced applications</td>
              </tr>
              <tr>
                <td className="px-4 py-3"><code className="text-gray-200">Directory.Read.All</code></td>
                <td className="px-4 py-3">Always</td>
                <td className="px-4 py-3">Targeted resolution of referenced users and groups</td>
              </tr>
              <tr>
                <td className="px-4 py-3"><code className="text-gray-200">Organization.Read.All</code></td>
                <td className="px-4 py-3">Always</td>
                <td className="px-4 py-3">Tenant organization and licensing information</td>
              </tr>
              <tr>
                <td className="px-4 py-3"><code className="text-gray-200">AuditLog.Read.All</code></td>
                <td className="px-4 py-3">Optional</td>
                <td className="px-4 py-3">Sign-in summaries and bounded application evidence</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="rounded-lg border border-amber-900/60 bg-amber-950/20 p-4 text-sm text-amber-100">
          By default, personal sign-in fields such as request ID, user principal name, and IP
          address remain null. Enable them only through advanced direct execution after the
          appropriate privacy and security approval.
        </div>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 space-y-4">
        <h3 className="text-lg font-semibold text-white">4) Verify the generated files</h3>
        <p className="text-sm text-gray-400">
          A successful run creates the following files below the automatically created
          <code className="mx-1 text-gray-200">Output</code> directory:
        </p>
        <ul className="space-y-3 text-sm text-gray-300">
          <li className="rounded-lg border border-gray-800 bg-gray-950/50 p-4">
            <code className="text-white">Output\ca-offline-export.json</code>
            <p className="mt-1 text-gray-400">
              Current validated CA Policy Analyzer input. Do not edit the JSON manually; its
              schema is a fixed compatibility contract.
            </p>
          </li>
          <li className="rounded-lg border border-gray-800 bg-gray-950/50 p-4">
            <code className="text-white">Output\ca-assessment-export_yyyyMMdd_HHmmss.log</code>
            <p className="mt-1 text-gray-400">
              Operational log with UTC timestamps, warnings, retries, summary values, and Graph
              error details. Protect it with the same controls as the JSON export.
            </p>
          </li>
        </ul>
        <p className="text-sm text-gray-400">
          The exporter writes to a temporary file, validates the JSON contract, and only then
          promotes the current export. When an existing export is replaced, a timestamped backup
          is retained. Review the final summary and all warnings before transfer.
        </p>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 space-y-4">
        <h3 className="text-lg font-semibold text-white">5) Import into CA Policy Analyzer</h3>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-300">
          <li>Open CA Policy Analyzer on the assessment workstation.</li>
          <li>On the landing screen, click <strong>Import Offline Export</strong>.</li>
          <li>Select <code>Output\ca-offline-export.json</code>.</li>
          <li>Run the analysis as usual.</li>
        </ol>
      </div>

      <details className="rounded-xl border border-gray-800 bg-gray-900 p-6">
        <summary className="cursor-pointer text-lg font-semibold text-white">
          Advanced: run the exporter directly
        </summary>
        <div className="mt-4 space-y-4">
          <p className="text-sm text-gray-400">
            Use the exporter directly only when you need non-default paths or advanced controls.
          </p>
          <pre className={codeClass}>
{`# Skip optional sign-in analysis and avoid AuditLog.Read.All
.\\Export-SkaylinkCAAssessment.ps1 -OutputPath 'C:\\Temp\\Skaylink-CA-Assessment\\Output' -SkipSignInAnalysis

# Use a dedicated relative log path below OutputPath
.\\Export-SkaylinkCAAssessment.ps1 -OutputPath 'C:\\Temp\\Skaylink-CA-Assessment\\Output' -LogPath '.\\Logs\\assessment.log'

# Fail instead of installing missing Graph modules
.\\Export-SkaylinkCAAssessment.ps1 -SkipModuleInstallation`}
          </pre>
          <p className="text-xs text-gray-500">
            Additional controls include the pinned Graph module version, Graph request timeout,
            retry limit, sign-in evidence application limit, and sign-in analysis time budget.
          </p>
        </div>
      </details>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 space-y-3">
        <h3 className="text-lg font-semibold text-white">Secure transfer and cleanup</h3>
        <p className="text-sm text-gray-400">
          The export contains security-sensitive Microsoft Entra configuration. Transfer it only
          through the mechanism agreed with Skaylink, such as a specifically provided secure
          upload or SharePoint location. Do not send an unencrypted export by regular email,
          upload it to a public file-sharing service, or commit it to a source-code repository.
        </p>
        <p className="text-sm text-gray-400">
          Normally transfer only the latest validated JSON file. Provide the operational log only
          when requested for troubleshooting. After receipt is confirmed, retain or delete the
          JSON, backups, and logs according to your organization&apos;s security and retention
          requirements.
        </p>
      </div>
    </div>
  );
}
