import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  FileSpreadsheet,
  FolderOpen,
  ClipboardList,
  Video,
  Globe,
  MapPin,
  BrainCircuit,
  ExternalLink,
  RefreshCw,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { sanitizeLaunchUrl } from '../utils/garudaLogic';

type HubTab = 'workspace' | 'search' | 'maps' | 'think';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

interface SearchSource {
  url: string;
  title?: string;
}

interface MapPlace {
  name?: string;
  url: string;
  reviewSnippets?: string[];
}

export function StudioHub() {
  const { workspaceToken, isSigningIn, signInGoogle, projects, pushToast } = useApp();
  const [hubTab, setHubTab] = useState<HubTab>('workspace');

  // Workspace real API states (zero fake/seeded Workspace data)
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveLoadedOnce, setDriveLoadedOnce] = useState(false);

  const [spreadsheetId, setSpreadsheetId] = useState('');
  const [sheetMetaTitle, setSheetMetaTitle] = useState<string | null>(null);
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const [createdMeetUri, setCreatedMeetUri] = useState<string | null>(null);
  const [createdFormUrl, setCreatedFormUrl] = useState<string | null>(null);
  const [formTitleInput, setFormTitleInput] = useState('Garuda Dynamics SWE Screening');
  const [workspaceBusy, setWorkspaceBusy] = useState(false);

  // Confirmation dialog before mutating Workspace data
  const [confirmAction, setConfirmAction] = useState<
    null | { type: 'sheet' | 'form' | 'meet'; title: string; detail: string }
  >(null);

  // AI Engineering Desk states
  const [searchPrompt, setSearchPrompt] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<{ text: string; sources: SearchSource[] } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [mapsPrompt, setMapsPrompt] = useState('');
  const [mapsCoords, setMapsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsResult, setMapsResult] = useState<{ text: string; places: MapPlace[] } | null>(null);
  const [mapsError, setMapsError] = useState<string | null>(null);

  const [thinkPrompt, setThinkPrompt] = useState('');
  const [thinkLoading, setThinkLoading] = useState(false);
  const [thinkResult, setThinkResult] = useState<{ text: string; thoughtSummary: string } | null>(null);
  const [thinkError, setThinkError] = useState<string | null>(null);

  const loadDriveFiles = async () => {
    if (!workspaceToken) return;
    setDriveLoading(true);
    setDriveError(null);
    try {
      const res = await fetch(
        'https://www.googleapis.com/drive/v3/files?pageSize=12&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)',
        { headers: { Authorization: `Bearer ${workspaceToken}` } },
      );
      if (!res.ok) {
        throw new Error(`Drive API returned HTTP ${res.status}. Please re-authenticate if expired.`);
      }
      const data = await res.json();
      setDriveFiles(Array.isArray(data.files) ? data.files : []);
      setDriveLoadedOnce(true);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Unable to fetch Google Drive files.');
    } finally {
      setDriveLoading(false);
    }
  };

  const inspectSpreadsheet = async (overrideId?: string) => {
    const id = (overrideId ?? spreadsheetId).trim();
    if (!workspaceToken || !id) return;
    setSheetLoading(true);
    setSheetError(null);
    try {
      const safeId = encodeURIComponent(id);
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=properties.title,sheets.properties.title`,
        { headers: { Authorization: `Bearer ${workspaceToken}` } },
      );
      if (!metaRes.ok) {
        throw new Error(`Sheets API returned HTTP ${metaRes.status}. Verify the spreadsheet ID and permissions.`);
      }
      const meta = await metaRes.json();
      const tabNames: string[] = (meta.sheets ?? [])
        .map((s: { properties?: { title?: string } }) => s.properties?.title)
        .filter(Boolean);
      setSheetMetaTitle(meta.properties?.title || 'Spreadsheet');
      setSheetTabs(tabNames);

      if (tabNames.length > 0) {
        const range = encodeURIComponent(`${tabNames[0]}!A1:F15`);
        const valsRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`,
          { headers: { Authorization: `Bearer ${workspaceToken}` } },
        );
        if (valsRes.ok) {
          const vals = await valsRes.json();
          setSheetRows(Array.isArray(vals.values) ? vals.values : []);
        } else {
          setSheetRows([]);
        }
      }
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Failed to inspect spreadsheet.');
    } finally {
      setSheetLoading(false);
    }
  };

  const executeConfirmedWorkspaceAction = async () => {
    if (!confirmAction || !workspaceToken) return;
    const actionType = confirmAction.type;
    setConfirmAction(null);
    setWorkspaceBusy(true);
    try {
      if (actionType === 'sheet') {
        const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${workspaceToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            properties: { title: 'Garuda_Dynamics_DB_Export' },
            sheets: [{ properties: { title: 'Projects' } }],
          }),
        });
        if (!createRes.ok) throw new Error(`Create Sheet failed (HTTP ${createRes.status}).`);
        const created = await createRes.json();
        const newId = created.spreadsheetId as string;

        const rows = [
          ['project_id', 'title', 'domain', 'status', 'point_bounty', 'total_slots'],
          ...projects.map((p) => [
            p.projectId,
            p.title,
            p.domain,
            p.status,
            String(p.pointBounty),
            String(p.totalSlots),
          ]),
        ];

        await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(newId)}/values/Projects!A1:F${rows.length}?valueInputOption=USER_ENTERED`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${workspaceToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ values: rows }),
          },
        );

        setSpreadsheetId(newId);
        pushToast('Exported Projects table to new Google Sheet.', 'success');
        await inspectSpreadsheet(newId);
      } else if (actionType === 'form') {
        const res = await fetch('https://forms.googleapis.com/v1/forms', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${workspaceToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            info: {
              title: formTitleInput.trim() || 'Garuda Dynamics Assessment',
              documentTitle: formTitleInput.trim() || 'Garuda Dynamics Assessment',
            },
          }),
        });
        if (!res.ok) throw new Error(`Create Form failed (HTTP ${res.status}).`);
        const form = await res.json();
        setCreatedFormUrl(form.responderUri || `https://docs.google.com/forms/d/${form.formId}/edit`);
        pushToast('Created new Google Form in your Drive.', 'success');
      } else if (actionType === 'meet') {
        const res = await fetch('https://meet.googleapis.com/v2/spaces', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${workspaceToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        });
        if (!res.ok) throw new Error(`Create Meet failed (HTTP ${res.status}).`);
        const space = await res.json();
        setCreatedMeetUri(space.meetingUri || null);
        pushToast('Created new Google Meet space.', 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Workspace operation failed.', 'error');
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchPrompt.trim().length < 3) return;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: searchPrompt }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Search failed.');
      setSearchResult({ text: json.text || '', sources: json.sources || [] });
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Web search failed.');
    } finally {
      setSearchLoading(false);
    }
  };

  const runMaps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mapsPrompt.trim().length < 3) return;
    setMapsLoading(true);
    setMapsError(null);
    try {
      const res = await fetch('/api/ai/maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: mapsPrompt,
          ...(mapsCoords ? { latitude: mapsCoords.lat, longitude: mapsCoords.lng } : {}),
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Maps search failed.');
      setMapsResult({ text: json.text || '', places: json.places || [] });
    } catch (err) {
      setMapsError(err instanceof Error ? err.message : 'Maps discovery failed.');
    } finally {
      setMapsLoading(false);
    }
  };

  const attachGeolocation = () => {
    if (!navigator.geolocation) {
      pushToast('Geolocation is unavailable in this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        pushToast('Current coordinates attached to location query.', 'success');
      },
      () => pushToast('Location permission denied.', 'error'),
    );
  };

  const runThink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (thinkPrompt.trim().length < 3) return;
    setThinkLoading(true);
    setThinkError(null);
    try {
      const res = await fetch('/api/ai/think', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: thinkPrompt }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Architecture analysis failed.');
      setThinkResult({ text: json.text || '', thoughtSummary: json.thoughtSummary || '' });
    } catch (err) {
      setThinkError(err instanceof Error ? err.message : 'Deep reasoning request failed.');
    } finally {
      setThinkLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gd-text tracking-tight">AI & Google Workspace</h1>
        <p className="text-sm text-gd-text-muted mt-1">
          Sync live Google Sheets, Drive, Forms, and Meet resources, or run grounded web research,
          hub discovery, and deep architectural reviews.
        </p>
      </div>

      {/* Tabs */}
      <div
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-gd-surface border border-gd-border"
        role="tablist"
        aria-label="Studio Hub sections"
      >
        {[
          { id: 'workspace' as HubTab, label: 'Google Workspace', icon: FileSpreadsheet },
          { id: 'search' as HubTab, label: 'Web Research', icon: Globe },
          { id: 'maps' as HubTab, label: 'Local Tech Hubs', icon: MapPin },
          { id: 'think' as HubTab, label: 'Architecture Review', icon: BrainCircuit },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={hubTab === id}
            onClick={() => setHubTab(id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              hubTab === id ? 'bg-gd-accent text-gd-accent-contrast' : 'text-gd-text-muted hover:text-gd-text'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Tab 1: Real Google Workspace Integration */}
      {hubTab === 'workspace' && (
        <div className="space-y-6">
          {!workspaceToken ? (
            <div className="rounded-xl bg-gd-surface border border-gd-border p-8 sm:p-10 text-center space-y-5">
              <div className="flex items-center justify-center gap-3 text-gd-accent-text">
                <FileSpreadsheet className="w-6 h-6" />
                <FolderOpen className="w-6 h-6" />
                <ClipboardList className="w-6 h-6" />
                <Video className="w-6 h-6" />
              </div>
              <div className="space-y-2 max-w-lg mx-auto">
                <h2 className="text-xl font-semibold text-gd-text">Connect Google Workspace</h2>
                <p className="text-sm text-gd-text-muted leading-relaxed">
                  Sign in with Google to browse your real Drive files, inspect or export project
                  tables to Google Sheets, create assessment Google Forms, and spin up Google Meet
                  rooms with your permission.
                </p>
              </div>
              <div className="flex justify-center">
                <GoogleSignInButton
                  onClick={() => void signInGoogle()}
                  disabled={isSigningIn}
                  label="Sign in with Google"
                />
              </div>
            </div>
          ) : (
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Google Drive Panel */}
              <section className="rounded-xl bg-gd-surface border border-gd-border p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <FolderOpen className="w-5 h-5 text-gd-accent-text" />
                    <h2 className="text-base font-semibold text-gd-text">Google Drive files</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDriveFiles()}
                    disabled={driveLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-gd-border-strong text-gd-text-secondary hover:bg-gd-surface-hover"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                    <span>{driveLoadedOnce ? 'Refresh' : 'Load files'}</span>
                  </button>
                </div>

                {driveError && (
                  <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg p-3">
                    {driveError}
                  </p>
                )}

                {driveLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-10 rounded-md bg-zinc-800/60 animate-pulse" />
                    ))}
                  </div>
                ) : driveFiles.length === 0 ? (
                  <p className="text-sm text-gd-text-muted py-4">
                    {driveLoadedOnce
                      ? 'No Drive files returned for this account.'
                      : 'Click "Load files" to list your recent Google Drive documents and spreadsheets.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-gd-border max-h-72 overflow-y-auto">
                    {driveFiles.map((file) => {
                      const isSheet = file.mimeType === 'application/vnd.google-apps.spreadsheet';
                      const safeLink = file.webViewLink ? sanitizeLaunchUrl(file.webViewLink) : null;
                      return (
                        <li
                          key={file.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-sm"
                        >
                          <span className="text-zinc-200 truncate">{file.name}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            {isSheet && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSpreadsheetId(file.id);
                                  void inspectSpreadsheet(file.id);
                                }}
                                className="text-xs text-gd-positive hover:opacity-80"
                              >
                                Inspect
                              </button>
                            )}
                            {safeLink && (
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-gd-accent-text hover:text-gd-accent-text"
                                aria-label={`Open ${file.name} in Drive`}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Google Sheets Panel */}
              <section className="rounded-xl bg-gd-surface border border-gd-border p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet className="w-5 h-5 text-gd-positive" />
                    <h2 className="text-base font-semibold text-gd-text">Google Sheets DB sync</h2>
                  </div>
                  <button
                    type="button"
                    disabled={workspaceBusy}
                    onClick={() =>
                      setConfirmAction({
                        type: 'sheet',
                        title: 'Create a new Google Sheet?',
                        detail: `This will create "Garuda_Dynamics_DB_Export" in your Google Drive and write ${projects.length} current project rows.`,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-semibold rounded-md bg-gd-positive-solid text-gd-positive-contrast hover:bg-gd-positive-hover disabled:opacity-50 whitespace-nowrap"
                  >
                    Export to Sheet
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    value={spreadsheetId}
                    onChange={(e) => setSpreadsheetId(e.target.value)}
                    placeholder="Paste Spreadsheet ID to inspect..."
                    aria-label="Google Spreadsheet ID"
                    className="flex-1 px-3 py-2 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-gd-text placeholder:text-gd-text-subtle focus:outline-none focus:border-gd-accent"
                  />
                  <button
                    type="button"
                    onClick={() => void inspectSpreadsheet()}
                    disabled={sheetLoading || !spreadsheetId.trim()}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-gd-border-strong text-gd-text-secondary hover:bg-gd-surface-hover disabled:opacity-50"
                  >
                    {sheetLoading ? 'Reading...' : 'Read'}
                  </button>
                </div>

                {sheetError && (
                  <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg p-3">
                    {sheetError}
                  </p>
                )}

                {sheetMetaTitle && (
                  <div className="space-y-2">
                    <p className="text-xs text-gd-text-muted">
                      <span className="text-gd-text font-medium">{sheetMetaTitle}</span> · Tabs:{' '}
                      {sheetTabs.join(', ') || 'None'}
                    </p>
                    {sheetRows.length > 0 && (
                      <div className="overflow-x-auto border border-gd-border rounded-lg max-h-48">
                        <table className="w-full text-xs text-left font-mono">
                          <tbody>
                            {sheetRows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className={rIdx === 0 ? 'bg-gd-bg text-gd-accent-text font-semibold' : 'border-t border-gd-border/70 text-gd-text-secondary'}
                              >
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-2.5 py-1.5 whitespace-nowrap">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Google Forms Panel */}
              <section className="rounded-xl bg-gd-surface border border-gd-border p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <ClipboardList className="w-5 h-5 text-white" />
                  <h2 className="text-base font-semibold text-gd-text">Google Forms</h2>
                </div>
                <p className="text-sm text-gd-text-muted">
                  Create a new role-screening assessment or feedback form directly inside your
                  Google Drive.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    value={formTitleInput}
                    onChange={(e) => setFormTitleInput(e.target.value)}
                    aria-label="New Google Form title"
                    className="flex-1 px-3 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-gd-text"
                  />
                  <button
                    type="button"
                    disabled={workspaceBusy}
                    onClick={() =>
                      setConfirmAction({
                        type: 'form',
                        title: 'Create a new Google Form?',
                        detail: `This will create a new form titled "${formTitleInput.trim() || 'Garuda Dynamics Assessment'}" in your Google account.`,
                      })
                    }
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-gd-accent text-gd-accent-contrast hover:bg-gd-accent-hover whitespace-nowrap"
                  >
                    Create form
                  </button>
                </div>
                {createdFormUrl && (
                  <a
                    href={sanitizeLaunchUrl(createdFormUrl) || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-gd-positive hover:opacity-80"
                  >
                    <span>Open created form</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </section>

              {/* Google Meet Panel */}
              <section className="rounded-xl bg-gd-surface border border-gd-border p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Video className="w-5 h-5 text-gd-accent-text" />
                  <h2 className="text-base font-semibold text-gd-text">Google Meet</h2>
                </div>
                <p className="text-sm text-gd-text-muted">
                  Create an instant Google Meet space for squad syncs, code reviews, or interviews.
                </p>
                <button
                  type="button"
                  disabled={workspaceBusy}
                  onClick={() =>
                    setConfirmAction({
                      type: 'meet',
                      title: 'Create a new Google Meet room?',
                      detail:
                        'This will provision a new Google Meet conference space under your signed-in Google account.',
                    })
                  }
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-gd-accent text-gd-accent-contrast hover:bg-gd-accent-hover whitespace-nowrap"
                >
                  Create Meet space
                </button>
                {createdMeetUri && (
                  <div className="p-3 rounded-lg bg-gd-bg border border-gd-border flex items-center justify-between gap-3">
                    <span className="text-xs font-mono text-gd-text-secondary truncate">
                      {createdMeetUri}
                    </span>
                    <a
                      href={sanitizeLaunchUrl(createdMeetUri) || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-gd-positive hover:opacity-80 whitespace-nowrap"
                    >
                      <span>Join</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Web Research (Google Search Grounding) */}
      {hubTab === 'search' && (
        <div className="space-y-5 max-w-4xl">
          <form onSubmit={(e) => void runSearch(e)} className="flex flex-col sm:flex-row gap-3">
            <input
              value={searchPrompt}
              onChange={(e) => setSearchPrompt(e.target.value)}
              placeholder="Ask about current engineering releases, CVEs, or docs..."
              aria-label="Web research query"
              className="flex-1 px-4 py-2.5 text-sm rounded-lg bg-gd-surface border border-gd-border-strong text-gd-text placeholder:text-gd-text-subtle focus:outline-none focus:border-gd-accent"
            />
            <button
              type="submit"
              disabled={searchLoading || searchPrompt.trim().length < 3}
              className="px-5 py-2.5 rounded-lg bg-gd-accent text-gd-accent-contrast text-sm font-semibold hover:bg-gd-accent-hover disabled:opacity-50 whitespace-nowrap"
            >
              {searchLoading ? 'Searching...' : 'Search web'}
            </button>
          </form>

          {searchError && (
            <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/10 text-sm text-rose-200">
              {searchError}
            </div>
          )}

          {searchResult && (
            <div className="rounded-xl bg-gd-surface border border-gd-border p-6 space-y-5">
              <div className="text-sm text-gd-text-secondary max-w-none leading-relaxed space-y-2">
                <ReactMarkdown>{searchResult.text}</ReactMarkdown>
              </div>
              {searchResult.sources.length > 0 && (
                <div className="pt-4 border-t border-gd-border space-y-2">
                  <p className="text-xs font-medium text-gd-text-muted">Sources</p>
                  <ul className="space-y-1.5">
                    {searchResult.sources.map((src, i) => {
                      const safe = sanitizeLaunchUrl(src.url);
                      if (!safe) return null;
                      return (
                        <li key={i}>
                          <a
                            href={safe}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-gd-accent-text hover:text-gd-accent-text"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span>{src.title || src.url}</span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Local Tech Hubs (Google Maps Grounding) */}
      {hubTab === 'maps' && (
        <div className="space-y-5 max-w-4xl">
          <form onSubmit={(e) => void runMaps(e)} className="flex flex-col sm:flex-row gap-3">
            <input
              value={mapsPrompt}
              onChange={(e) => setMapsPrompt(e.target.value)}
              placeholder="e.g. Coworking spaces for remote developers in Bengaluru"
              aria-label="Location search query"
              className="flex-1 px-4 py-2.5 text-sm rounded-lg bg-gd-surface border border-gd-border-strong text-gd-text placeholder:text-gd-text-subtle focus:outline-none focus:border-gd-accent"
            />
            <button
              type="button"
              onClick={attachGeolocation}
              className="px-4 py-2.5 rounded-lg border border-gd-border-strong text-zinc-200 text-xs font-medium hover:bg-gd-surface-hover whitespace-nowrap"
            >
              {mapsCoords ? 'Location attached' : 'Use my location'}
            </button>
            <button
              type="submit"
              disabled={mapsLoading || mapsPrompt.trim().length < 3}
              className="px-5 py-2.5 rounded-lg bg-gd-accent text-gd-accent-contrast text-sm font-semibold hover:bg-gd-accent-hover disabled:opacity-50 whitespace-nowrap"
            >
              {mapsLoading ? 'Finding...' : 'Find places'}
            </button>
          </form>

          {mapsError && (
            <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/10 text-sm text-rose-200">
              {mapsError}
            </div>
          )}

          {mapsResult && (
            <div className="rounded-xl bg-gd-surface border border-gd-border p-6 space-y-5">
              <div className="text-sm text-gd-text-secondary max-w-none leading-relaxed space-y-2">
                <ReactMarkdown>{mapsResult.text}</ReactMarkdown>
              </div>
              {mapsResult.places.length > 0 && (
                <div className="pt-4 border-t border-gd-border space-y-3">
                  <p className="text-xs font-medium text-gd-text-muted">Verified places on Google Maps</p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {mapsResult.places.map((place, i) => {
                      const safe = sanitizeLaunchUrl(place.url);
                      if (!safe) return null;
                      return (
                        <a
                          key={i}
                          href={safe}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-4 rounded-lg bg-gd-bg border border-gd-border hover:border-gd-accent transition-colors space-y-1.5 block"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-gd-text truncate">
                              {place.name || 'Open in Google Maps'}
                            </span>
                            <ExternalLink className="w-3.5 h-3.5 text-gd-accent-text shrink-0" />
                          </div>
                          {place.reviewSnippets && place.reviewSnippets.length > 0 && (
                            <p className="text-xs text-gd-text-muted line-clamp-2">
                              {place.reviewSnippets[0]}
                            </p>
                          )}
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Architecture Review (High Thinking) */}
      {hubTab === 'think' && (
        <div className="space-y-5 max-w-4xl">
          <form onSubmit={(e) => void runThink(e)} className="space-y-3">
            <textarea
              rows={4}
              value={thinkPrompt}
              onChange={(e) => setThinkPrompt(e.target.value)}
              placeholder="Describe a complex distributed systems problem, concurrency bug, or security architecture trade-off..."
              aria-label="Architecture problem description"
              className="w-full px-4 py-3 text-sm rounded-lg bg-gd-surface border border-gd-border-strong text-gd-text placeholder:text-gd-text-subtle focus:outline-none focus:border-gd-accent"
            />
            <button
              type="submit"
              disabled={thinkLoading || thinkPrompt.trim().length < 3}
              className="px-5 py-2.5 rounded-lg bg-gd-accent text-gd-accent-contrast text-sm font-semibold hover:bg-gd-accent-hover disabled:opacity-50"
            >
              {thinkLoading ? 'Analyzing deeply...' : 'Run architecture review'}
            </button>
          </form>

          {thinkError && (
            <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/10 text-sm text-rose-200">
              {thinkError}
            </div>
          )}

          {thinkResult && (
            <div className="rounded-xl bg-gd-surface border border-gd-border p-6 space-y-5">
              {thinkResult.thoughtSummary && (
                <details className="rounded-lg bg-gd-bg border border-gd-border p-4 text-xs text-gd-text-muted">
                  <summary className="cursor-pointer font-medium text-gd-accent-text">
                    View reasoning summary
                  </summary>
                  <p className="mt-2 whitespace-pre-line leading-relaxed">
                    {thinkResult.thoughtSummary}
                  </p>
                </details>
              )}
              <div className="text-sm text-gd-text-secondary max-w-none leading-relaxed space-y-2">
                <ReactMarkdown>{thinkResult.text}</ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Workspace Mutation Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-gd-overlay backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws-confirm-title"
        >
          <div className="w-full max-w-md bg-gd-surface border border-gd-border rounded-xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gd-border">
              <h2 id="ws-confirm-title" className="text-base font-semibold text-gd-text">
                {confirmAction.title}
              </h2>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                aria-label="Cancel action"
                className="p-1 text-gd-text-muted hover:text-gd-text"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="p-6 text-sm text-gd-text-secondary leading-relaxed">{confirmAction.detail}</p>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gd-border bg-gd-bg/50">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 text-sm text-gd-text-secondary hover:text-gd-text"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedWorkspaceAction()}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-gd-positive-solid text-gd-positive-contrast hover:bg-gd-positive-hover"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
