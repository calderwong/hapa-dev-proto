import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {
  HermesHarnessAttachmentInput,
  HermesHarnessBootContext,
  HermesHarnessChatResult,
  HermesHarnessStatus,
  HermesProfileSummary,
} from '../types';

type HarnessMessage = {
  id: string;
  role: 'human' | 'hermes';
  profileId?: string;
  content: string;
  attachments?: Array<HermesHarnessAttachmentInput & { previewUrl?: string }>;
  durationMs?: number;
  error?: boolean;
};

const HERMES_MESSAGES_STORAGE_KEY = 'hapaHermesWorkSurfaceMessages';
const HERMES_PROFILE_STORAGE_KEY = 'hapaHermesWorkSurfaceProfile';

const fileToAttachment = (file: File): Promise<HermesHarnessAttachmentInput & { previewUrl?: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',').pop() || '' : dataUrl;
      resolve({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: base64,
        previewUrl: file.type.startsWith('image/') ? dataUrl : undefined,
      });
    };
    reader.readAsDataURL(file);
  });

const formatBytes = (value?: number) => {
  if (!value || !Number.isFinite(value)) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

const HermesWorkSurface: React.FC = () => {
  const [profiles, setProfiles] = useState<HermesProfileSummary[]>([]);
  const [status, setStatus] = useState<HermesHarnessStatus | null>(null);
  const [bootContext, setBootContext] = useState<HermesHarnessBootContext | null>(null);
  const [selectedProfile, setSelectedProfile] = useState('conviction');
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Array<HermesHarnessAttachmentInput & { previewUrl?: string }>>([]);
  const [messages, setMessages] = useState<HarnessMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const selectedProfileInfo = useMemo(
    () => profiles.find((profile) => profile.id === selectedProfile) || profiles.find((profile) => profile.active) || profiles[0],
    [profiles, selectedProfile],
  );

  const refreshHarness = useCallback(async () => {
    if (!window.electronAPI?.hermesStatus) return;
    const nextStatus = await window.electronAPI.hermesStatus();
    setStatus(nextStatus);
    setProfiles(nextStatus.profiles || []);
    setBootContext(nextStatus.bootContext);
    const stored = window.localStorage.getItem(HERMES_PROFILE_STORAGE_KEY);
    const preferred =
      stored && nextStatus.profiles.some((profile) => profile.id === stored)
        ? stored
        : nextStatus.profiles.find((profile) => profile.active)?.id || nextStatus.profiles[0]?.id || 'default';
    setSelectedProfile(preferred);
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(HERMES_MESSAGES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setMessages(parsed.slice(-40));
      }
    } catch {
      // ignore stale local transcript state
    }
    refreshHarness().catch((err) => {
      setStatus({
        ok: false,
        version: '',
        stderr: err instanceof Error ? err.message : String(err),
        hermesCli: '',
        hermesRoot: '',
        runtimeRoot: '',
        profiles: [],
        bootContext: {} as HermesHarnessBootContext,
      });
    });
  }, [refreshHarness]);

  useEffect(() => {
    window.localStorage.setItem(HERMES_MESSAGES_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    scrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const next = await Promise.all(Array.from(files).slice(0, 8).map(fileToAttachment));
    setAttachments((prev) => [...prev, ...next].slice(-8));
  }, []);

  const sendMessage = async () => {
    const text = input.trim();
    if (isLoading || (!text && attachments.length === 0)) return;
    if (!window.electronAPI?.hermesChat) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'hermes',
          content: 'Hermes harness IPC is unavailable. Run Hapa Dev Proto in Electron mode.',
          error: true,
        },
      ]);
      return;
    }

    const profileId = selectedProfileInfo?.id || selectedProfile || 'default';
    const humanMessage: HarnessMessage = {
      id: `human-${Date.now()}`,
      role: 'human',
      profileId,
      content: text || '[media handoff]',
      attachments,
    };
    setMessages((prev) => [...prev, humanMessage]);
    setInput('');
    setAttachments([]);
    setIsLoading(true);

    try {
      const result: HermesHarnessChatResult = await window.electronAPI.hermesChat({
        profileId,
        message: text,
        history: messages.map((message) => ({
          role: message.role === 'hermes' ? 'model' : 'user',
          content: message.content,
        })),
        attachments,
        includeBootContext: true,
        maxTurns: 120,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `hermes-${Date.now()}`,
          role: 'hermes',
          profileId: result.profileId,
          content: result.content || '[Hermes returned no text]',
          durationMs: result.durationMs,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'hermes',
          profileId,
          content: err instanceof Error ? err.message : String(err),
          error: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files?.length) {
      await addFiles(event.dataTransfer.files);
    }
  };

  const profileRows = profiles.length > 0 ? profiles : status?.profiles || [];

  return (
    <div className="h-full min-h-screen bg-[#05070d] text-slate-100 overflow-hidden">
      <div className="h-full grid grid-cols-[320px_minmax(0,1fr)]">
        <aside className="border-r border-slate-800/80 bg-slate-950/80 p-4 flex flex-col gap-4 overflow-y-auto">
          <div>
            <div className="text-sm text-cyan-200 font-semibold">Hermes Work Surface</div>
            <div className="text-xs text-slate-400 mt-1 break-words">{status?.version || 'Hermes runtime not checked yet'}</div>
          </div>

          <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
            <label className="block text-xs text-slate-400 mb-1" htmlFor="hermes-profile-select">
              Profile
            </label>
            <select
              id="hermes-profile-select"
              value={selectedProfileInfo?.id || selectedProfile}
              onChange={(event) => {
                setSelectedProfile(event.target.value);
                window.localStorage.setItem(HERMES_PROFILE_STORAGE_KEY, event.target.value);
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
            >
              {profileRows.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.active ? '* ' : ''}
                  {profile.label} :: {profile.model}
                </option>
              ))}
            </select>
            {selectedProfileInfo ? (
              <div className="mt-3 text-xs text-slate-400 space-y-1">
                <div>Provider: {selectedProfileInfo.provider}</div>
                <div>Home: {selectedProfileInfo.home}</div>
                <div>Boot skill: {selectedProfileInfo.hasHapaDevProtoSkill ? 'installed' : 'missing'}</div>
              </div>
            ) : null}
          </div>

          <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
            <div className="text-xs text-slate-400 mb-2">Boot Context</div>
            <div className="space-y-2 text-xs text-slate-300">
              <div className="break-words">App: {bootContext?.appRoot || '/Users/calderwong/Desktop/hapa-dev-proto'}</div>
              <div className="break-words">Runtime: {bootContext?.hermesRuntime || status?.runtimeRoot || ''}</div>
              <div className="break-words">Board: {bootContext?.overwatchProjectId || 'hapa-app-hapa-dev-proto'}</div>
              <div className="break-words">Avatar Builder: {bootContext?.avatarBuilderRoot || ''}</div>
            </div>
          </div>

          <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
            <div className="text-xs text-slate-400 mb-2">Profiles</div>
            <div className="space-y-2">
              {profileRows.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => setSelectedProfile(profile.id)}
                  className={`w-full text-left rounded border px-2 py-2 transition-colors ${
                    profile.id === selectedProfileInfo?.id
                      ? 'border-cyan-400/60 bg-cyan-500/10'
                      : 'border-slate-800 bg-slate-950/40 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-slate-100">{profile.label}</span>
                    <span className="text-[11px] text-slate-400">{profile.model}</span>
                  </div>
                  {profile.soulPreview ? <div className="mt-1 text-[11px] text-slate-500 line-clamp-2">{profile.soulPreview}</div> : null}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => refreshHarness()}
            className="mt-auto inline-flex items-center justify-center gap-2 rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 hover:border-cyan-400/60"
          >
            <rux-icon icon="refresh" size="extra-small"></rux-icon>
            Refresh
          </button>
        </aside>

        <main className="flex min-w-0 flex-col">
          <header className="border-b border-slate-800/80 bg-slate-950/60 px-5 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold text-white">Hermes Human Chat</h1>
              <div className="text-sm text-slate-400 truncate">
                {selectedProfileInfo ? `${selectedProfileInfo.label} in ${bootContext?.launchCwd || '/Users/calderwong/Desktop/hapa-dev-proto'}` : 'No profile selected'}
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className={`rounded-full px-2 py-1 border ${status?.ok ? 'border-emerald-400/40 text-emerald-200 bg-emerald-500/10' : 'border-amber-400/40 text-amber-200 bg-amber-500/10'}`}>
                {status?.ok ? 'runtime ready' : 'runtime check needed'}
              </span>
              <span className="rounded-full px-2 py-1 border border-fuchsia-400/30 text-fuchsia-100 bg-fuchsia-500/10">
                images enabled
              </span>
            </div>
          </header>

          <section className="flex-1 overflow-y-auto px-5 py-4">
            <div className="mx-auto max-w-5xl space-y-4">
              {messages.length === 0 ? (
                <div className="rounded-md border border-slate-800 bg-slate-900/50 p-5">
                  <div className="text-sm text-slate-300">Ready for a Hermes profile handoff.</div>
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-400">
                    <div className="rounded border border-slate-800 bg-slate-950/60 p-3">Hapa-dev-proto AGENTS.md loads from the work cwd.</div>
                    <div className="rounded border border-slate-800 bg-slate-950/60 p-3">Hapa avatar library skill is available to every profile.</div>
                    <div className="rounded border border-slate-800 bg-slate-950/60 p-3">Image files are persisted before the profile receives them.</div>
                  </div>
                </div>
              ) : null}

              {messages.map((message) => (
                <article
                  key={message.id}
                  className={`rounded-md border p-4 ${
                    message.role === 'human'
                      ? 'border-cyan-500/30 bg-cyan-500/10'
                      : message.error
                        ? 'border-rose-500/40 bg-rose-500/10'
                        : 'border-slate-800 bg-slate-900/60'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-3 text-xs text-slate-400">
                    <span>{message.role === 'human' ? 'Human' : `Hermes :: ${message.profileId || selectedProfileInfo?.id || 'profile'}`}</span>
                    {message.durationMs ? <span>{(message.durationMs / 1000).toFixed(1)}s</span> : null}
                  </div>
                  <div className="prose prose-invert prose-sm max-w-none prose-img:max-h-96 prose-img:rounded-md prose-img:border prose-img:border-slate-700">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
                  </div>
                  {message.attachments?.length ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {message.attachments.map((att, index) => (
                        <div key={`${message.id}-att-${index}`} className="flex items-center gap-2 rounded border border-slate-700 bg-slate-950/70 px-2 py-1 text-xs text-slate-300">
                          {att.previewUrl ? <img src={att.previewUrl} alt={att.fileName || 'attachment'} className="h-8 w-8 rounded object-cover" /> : <rux-icon icon="attach-file" size="extra-small"></rux-icon>}
                          <span className="max-w-48 truncate">{att.fileName || att.mimeType || 'attachment'}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
              {isLoading ? (
                <div className="rounded-md border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
                  Hermes is working through the selected profile...
                </div>
              ) : null}
              <div ref={scrollRef}></div>
            </div>
          </section>

          <footer className="border-t border-slate-800 bg-slate-950/80 p-4">
            <div className="mx-auto max-w-5xl">
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`mb-3 rounded-md border border-dashed p-3 transition-colors ${
                  isDragging ? 'border-cyan-300 bg-cyan-500/10' : 'border-slate-700 bg-slate-900/40'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 hover:border-cyan-400/60"
                  >
                    <rux-icon icon="attach-file" size="extra-small"></rux-icon>
                    Attach
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    multiple
                    accept="image/*,audio/*,video/*,text/plain,application/json"
                    onChange={(event) => {
                      if (event.target.files) addFiles(event.target.files);
                      event.currentTarget.value = '';
                    }}
                  />
                  {attachments.map((att, index) => (
                    <div key={`${att.fileName}-${index}`} className="flex items-center gap-2 rounded border border-slate-700 bg-slate-950/70 px-2 py-1 text-xs text-slate-300">
                      {att.previewUrl ? <img src={att.previewUrl} alt={att.fileName || 'attachment'} className="h-8 w-8 rounded object-cover" /> : <rux-icon icon="insert-drive-file" size="extra-small"></rux-icon>}
                      <span className="max-w-56 truncate">{att.fileName || att.mimeType}</span>
                      <span className="text-slate-500">{formatBytes(att.data ? Math.round((att.data.length * 3) / 4) : 0)}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== index))}
                        className="text-slate-500 hover:text-white"
                        title="Remove attachment"
                      >
                        <rux-icon icon="close" size="extra-small"></rux-icon>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-3">
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault();
                      sendMessage();
                    }
                  }}
                  rows={3}
                  className="min-h-24 flex-1 resize-none rounded-md border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  placeholder="Talk to the selected Hermes profile..."
                />
                <button
                  type="button"
                  onClick={sendMessage}
                  disabled={isLoading || (!input.trim() && attachments.length === 0)}
                  className="w-28 rounded-md border border-cyan-400/50 bg-cyan-500/15 px-4 py-3 text-sm font-semibold text-cyan-50 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-900 disabled:text-slate-500"
                >
                  Send
                </button>
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
};

export default HermesWorkSurface;
