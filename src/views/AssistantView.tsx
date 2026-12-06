'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  FileDown,
  FileText,
  History,
  Lock,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { MessageContent } from '../components/MessageContent.tsx';
import { downloadMarkdownFile, exportTextAsPdf } from '../lib/exportUtils.ts';
import type {
  AiProviderMode,
  AssistantConversation,
  AssistantMessage,
  BillingErrorPayload,
  CreditSyncMeta,
} from '../types/index.ts';

interface OllamaProbe {
  reachable: boolean;
  modelInstalled: boolean;
  model: string;
  baseUrl?: string;
  availableModels?: string[];
  error?: string;
}

const STORAGE_KEY = 'nepal-companion-chats-v1';
const MAX_STORED_CHATS = 20;
const MAX_UPLOAD_CHARS = 20_000;

const STARTER_PROMPTS = [
  'Plan a realistic 5-day autumn route from Kathmandu to Pokhara and Bandipur with mid-range NPR estimates.',
  'Compare Mardi Himal vs Poon Hill in October for elevation gain, permits, and daily teahouse costs.',
  'What acclimatization days and buffer flights should I keep for Everest Base Camp via Lukla?',
  'Recommend two family-friendly destinations under 2,000 m with low physical difficulty.',
];

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadStoredConversations(): AssistantConversation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_STORED_CHATS) as AssistantConversation[];
  } catch {
    return [];
  }
}

function makeEmptyConversation(): AssistantConversation {
  return {
    id: createId('chat'),
    title: 'New conversation',
    updatedAt: new Date().toISOString(),
    messages: [],
  };
}

export const AssistantView: React.FC<{ initialPrompt?: string }> = ({ initialPrompt }) => {
  const { destinations, navigate, profile, activePlannerTrip, showToast } = useApp();
  const {
    isPro,
    wallet,
    guestRemaining,
    customPrompts,
    createCustomPrompt,
    deleteCustomPrompt,
    getAuthHeaders,
    handleAiBillingError,
    syncBillingMeta,
    requireProOrOpenModal,
  } = useWallet();

  const [conversations, setConversations] = useState<AssistantConversation[]>(() => {
    const stored = loadStoredConversations();
    return stored.length > 0 ? stored : [makeEmptyConversation()];
  });
  const [activeId, setActiveId] = useState<string>(() => conversations[0]?.id ?? '');
  const [input, setInput] = useState('');
  const [providerMode, setProviderMode] = useState<AiProviderMode>('gemini');
  const [priorityRouting, setPriorityRouting] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaProbe | null>(null);
  const [checkingOllama, setCheckingOllama] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedReasoning, setExpandedReasoning] = useState<Record<string, boolean>>({});
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  // Saved persona state (Pro)
  const [activePersonaId, setActivePersonaId] = useState<string | null>(null);
  const [showPersonaForm, setShowPersonaForm] = useState(false);
  const [personaTitle, setPersonaTitle] = useState('');
  const [personaNote, setPersonaNote] = useState('');
  const [personaStarter, setPersonaStarter] = useState('');
  const [savingPersona, setSavingPersona] = useState(false);

  // Pro file upload state
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const consumedPromptRef = useRef<string | null>(null);

  const destinationMap = useMemo(() => {
    const m = new Map<string, (typeof destinations)[number]>();
    for (const d of destinations) m.set(d.slug, d);
    return m;
  }, [destinations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? conversations[0],
    [conversations, activeId]
  );

  const activePersona = useMemo(
    () => customPrompts.find((p) => p.id === activePersonaId) ?? null,
    [customPrompts, activePersonaId]
  );

  // Persist conversations in localStorage (up to 20 chats)
  useEffect(() => {
    try {
      const trimmed = conversations.slice(0, MAX_STORED_CHATS);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage quota errors
    }
  }, [conversations]);

  const probeOllama = useCallback(async () => {
    setCheckingOllama(true);
    try {
      const res = await fetch('/api/v1/ollama/status');
      if (res.ok) {
        const data = (await res.json()) as OllamaProbe;
        setOllamaStatus(data);
      }
    } catch {
      setOllamaStatus({
        reachable: false,
        modelInstalled: false,
        model: 'qwen3:4b',
        error: 'Could not reach server probe.',
      });
    } finally {
      setCheckingOllama(false);
    }
  }, []);

  useEffect(() => {
    void probeOllama();
  }, [probeOllama]);

  useEffect(() => {
    if (initialPrompt && consumedPromptRef.current !== initialPrompt) {
      consumedPromptRef.current = initialPrompt;
      setInput(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConversation?.messages.length, statusLine]);

  const updateConversationMessages = useCallback(
    (
      chatId: string,
      updater: (prev: AssistantMessage[]) => AssistantMessage[],
      nextTitle?: string
    ) => {
      setConversations((prev) =>
        prev
          .map((chat) => {
            if (chat.id !== chatId) return chat;
            const nextMessages = updater(chat.messages);
            return {
              ...chat,
              title: nextTitle ?? chat.title,
              updatedAt: new Date().toISOString(),
              messages: nextMessages,
            };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, MAX_STORED_CHATS)
      );
    },
    []
  );

  const handleNewChat = () => {
    if (streaming) abortRef.current?.abort();
    const fresh = makeEmptyConversation();
    setConversations((prev) => [fresh, ...prev].slice(0, MAX_STORED_CHATS));
    setActiveId(fresh.id);
    setMobileHistoryOpen(false);
    setStatusLine(null);
  };

  const handleDeleteChat = (chatId: string) => {
    if (chatId === activeId && streaming) abortRef.current?.abort();
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== chatId);
      if (remaining.length === 0) {
        const fresh = makeEmptyConversation();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (chatId === activeId) {
        setActiveId(remaining[0].id);
      }
      return remaining;
    });
  };

  const buildProfileSnapshot = () => {
    if (!profile) return undefined;
    return {
      visitorType: profile.visitorType,
      country: profile.country,
      budgetTier: profile.budgetTier,
      travelPace: profile.travelPace,
      travelersCount: profile.travelersCount,
      tripDurationDays: profile.tripDurationDays,
      preferredDates: profile.preferredDates,
      interests: profile.interests,
      accessibilityNotes: profile.accessibilityNotes,
    };
  };

  const buildTripSnapshot = () => {
    if (!activePlannerTrip) return undefined;
    return {
      title: activePlannerTrip.title,
      startLocation: activePlannerTrip.startLocation,
      destinationSlugs: activePlannerTrip.destinationSlugs,
      startDate: activePlannerTrip.startDate,
      endDate: activePlannerTrip.endDate,
      travelers: activePlannerTrip.travelers,
      budgetTier: activePlannerTrip.budgetTier,
    };
  };

  const runStream = useCallback(
    async (
      chatId: string,
      historyForApi: Array<{ role: 'user' | 'assistant'; content: string }>,
      assistantMsgId: string,
      overrideProvider?: AiProviderMode
    ) => {
      const modeToUse = overrideProvider ?? providerMode;
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setStatusLine(
        modeToUse === 'ollama'
          ? `Connecting to local Ollama (${ollamaStatus?.model || 'qwen3:4b'})…`
          : 'Checking Nepal catalog…'
      );

      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/v1/ai/assistant/stream', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForApi.slice(-24),
            providerMode: modeToUse,
            priorityRouting: Boolean(isPro && priorityRouting && modeToUse !== 'ollama'),
            customPersonaNote: isPro && activePersona ? activePersona.system_note : undefined,
            profile: buildProfileSnapshot(),
            activeTrip: buildTripSnapshot(),
          }),
        });

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as Partial<BillingErrorPayload>;
          const handled = handleAiBillingError(res.status, errBody);
          const message =
            errBody.error ||
            (res.status === 402
              ? 'Insufficient AI credits for Cloud AI.'
              : `Request failed with HTTP ${res.status}.`);
          updateConversationMessages(chatId, (msgs) =>
            msgs.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    error: message,
                    canFallbackToCloud: false,
                  }
                : m
            )
          );
          if (!handled) showToast(message, 'error');
          return;
        }

        if (!res.body) {
          throw new Error('Server returned an empty stream.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        const processLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line) return;
          let ev: Record<string, unknown>;
          try {
            ev = JSON.parse(line) as Record<string, unknown>;
          } catch {
            return;
          }

          if (ev.type === 'meta') {
            const p = ev.provider === 'ollama' ? 'ollama' : 'gemini';
            const model = typeof ev.model === 'string' ? ev.model : undefined;
            updateConversationMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantMsgId ? { ...m, providerUsed: p, modelUsed: model } : m
              )
            );
          } else if (ev.type === 'status') {
            if (typeof ev.message === 'string') setStatusLine(ev.message);
          } else if (ev.type === 'token') {
            const text = typeof ev.text === 'string' ? ev.text : '';
            if (text) {
              setStatusLine(null);
              updateConversationMessages(chatId, (msgs) =>
                msgs.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + text } : m
                )
              );
            }
          } else if (ev.type === 'reasoning_summary') {
            const summary = {
              hasReasoning: Boolean(ev.hasReasoning),
              durationMs: Number(ev.durationMs) || 0,
              note: typeof ev.note === 'string' ? ev.note : 'Reasoning completed privately.',
            };
            updateConversationMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantMsgId ? { ...m, reasoningSummary: summary } : m
              )
            );
          } else if (ev.type === 'done') {
            const p = ev.provider === 'ollama' ? 'ollama' : 'gemini';
            const model = typeof ev.model === 'string' ? ev.model : undefined;
            const slugs = Array.isArray(ev.referencedSlugs)
              ? ev.referencedSlugs.filter((s): s is string => typeof s === 'string')
              : [];
            updateConversationMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, providerUsed: p, modelUsed: model, referencedSlugs: slugs }
                  : m
              )
            );
          } else if (ev.type === 'credits') {
            const meta: CreditSyncMeta = {
              deducted: typeof ev.deducted === 'number' ? ev.deducted : undefined,
              creditsRemaining:
                typeof ev.creditsRemaining === 'number' ? ev.creditsRemaining : undefined,
              freeRemaining: typeof ev.freeRemaining === 'number' ? ev.freeRemaining : undefined,
              paidRemaining: typeof ev.paidRemaining === 'number' ? ev.paidRemaining : undefined,
              guestRemaining:
                typeof ev.guestRemaining === 'number' ? ev.guestRemaining : undefined,
            };
            syncBillingMeta(meta);
            updateConversationMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantMsgId ? { ...m, creditsDeducted: meta.deducted ?? 0 } : m
              )
            );
          } else if (ev.type === 'error') {
            const errText =
              typeof ev.error === 'string' ? ev.error : 'Assistant stream encountered an error.';
            const canFallback = Boolean(ev.canFallbackToCloud);
            updateConversationMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, error: errText, canFallbackToCloud: canFallback }
                  : m
              )
            );
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const l of lines) processLine(l);
        }
        if (buffer.trim()) processLine(buffer);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          updateConversationMessages(chatId, (msgs) =>
            msgs.map((m) =>
              m.id === assistantMsgId && !m.content
                ? { ...m, error: 'Generation stopped before any output was produced.' }
                : m
            )
          );
        } else {
          const msg = err instanceof Error ? err.message : 'Network error during streaming.';
          updateConversationMessages(chatId, (msgs) =>
            msgs.map((m) =>
              m.id === assistantMsgId
                ? { ...m, error: msg, canFallbackToCloud: modeToUse === 'ollama' }
                : m
            )
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        setStatusLine(null);
      }
    },
    [
      activePersona,
      getAuthHeaders,
      handleAiBillingError,
      isPro,
      ollamaStatus?.model,
      priorityRouting,
      profile,
      activePlannerTrip,
      providerMode,
      showToast,
      syncBillingMeta,
      updateConversationMessages,
    ]
  );

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || streaming || !activeConversation) return;

    const chatId = activeConversation.id;
    const userMsg: AssistantMessage = {
      id: createId('msg'),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const assistantMsg: AssistantMessage = {
      id: createId('msg'),
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      providerUsed: providerMode === 'ollama' ? 'ollama' : 'gemini',
    };

    const nextTitle =
      activeConversation.messages.length === 0
        ? text.length > 52
          ? `${text.slice(0, 52)}…`
          : text
        : activeConversation.title;

    const historyForApi = [
      ...activeConversation.messages
        .filter((m) => m.content.trim().length > 0 && !m.error)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: 'user' as const, content: text },
    ];

    updateConversationMessages(chatId, (msgs) => [...msgs, userMsg, assistantMsg], nextTitle);
    if (customText === undefined) setInput('');
    await runStream(chatId, historyForApi, assistantMsg.id);
  };

  const handleRetryMessage = async (
    assistantMsgId: string,
    overrideProvider?: AiProviderMode
  ) => {
    if (streaming || !activeConversation) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx < 0) return;

    const prior = activeConversation.messages
      .slice(0, idx)
      .filter((m) => m.content.trim().length > 0 && !m.error)
      .map((m) => ({ role: m.role, content: m.content }));
    if (prior.length === 0) return;

    if (overrideProvider) setProviderMode(overrideProvider);

    updateConversationMessages(activeConversation.id, (msgs) =>
      msgs.map((m) =>
        m.id === assistantMsgId
          ? {
              ...m,
              content: '',
              error: undefined,
              canFallbackToCloud: false,
              reasoningSummary: undefined,
              referencedSlugs: undefined,
              creditsDeducted: undefined,
            }
          : m
      )
    );

    await runStream(activeConversation.id, prior, assistantMsgId, overrideProvider);
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('Could not copy to clipboard.', 'warning');
    }
  };

  const handleExportMd = (msg: AssistantMessage) => {
    if (!requireProOrOpenModal('Markdown Export')) return;
    const title = activeConversation?.title || 'nepal-companion-answer';
    const md = `# ${title}\n\n${msg.content}\n\n---\n*AI planning note — verify live weather, roads, flights, and official permit fees locally.*\n`;
    downloadMarkdownFile(title, md);
    showToast('Downloaded Markdown file.', 'success');
  };

  const handleExportPdf = (msg: AssistantMessage) => {
    if (!requireProOrOpenModal('Print / Save as PDF Export')) return;
    const title = activeConversation?.title || 'Nepal Companion Briefing';
    const meta = `Exported ${new Date().toLocaleDateString()} · ${msg.providerUsed === 'ollama' ? 'Local Ollama' : 'Cloud AI'} (${msg.modelUsed || 'grounded'})`;
    exportTextAsPdf(title, meta, msg.content);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConversation) return;

    if (!requireProOrOpenModal('File & Bulk Notes Upload (5 cr)')) return;

    if (!/\.(txt|md|csv|json)$/i.test(file.name)) {
      showToast('Supported formats: .txt, .md, .csv, or .json.', 'warning');
      return;
    }

    const rawText = await file.text();
    const content = rawText.trim();
    if (content.length < 10) {
      showToast('File must contain at least 10 characters of travel notes.', 'warning');
      return;
    }
    if (content.length > MAX_UPLOAD_CHARS) {
      showToast(`File exceeds ${MAX_UPLOAD_CHARS.toLocaleString()} characters.`, 'warning');
      return;
    }

    const question = input.trim();
    const chatId = activeConversation.id;
    const userMsg: AssistantMessage = {
      id: createId('msg'),
      role: 'user',
      fileName: file.name,
      content: question
        ? `Analyze uploaded notes **${file.name}** (${content.length.toLocaleString()} chars): ${question}`
        : `Analyze uploaded travel notes **${file.name}** (${content.length.toLocaleString()} chars) for pacing, routes, permits, and budget.`,
      createdAt: new Date().toISOString(),
    };
    const pendingId = createId('msg');
    const pendingMsg: AssistantMessage = {
      id: pendingId,
      role: 'assistant',
      content: '',
      fileName: file.name,
      providerUsed: 'gemini',
      createdAt: new Date().toISOString(),
    };

    const nextTitle =
      activeConversation.messages.length === 0
        ? `Audit: ${file.name}`
        : activeConversation.title;

    updateConversationMessages(chatId, (msgs) => [...msgs, userMsg, pendingMsg], nextTitle);
    setInput('');
    setUploadingFile(true);
    setStatusLine(`Auditing ${file.name} against the Nepal catalog (5 credits)…`);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/v1/ai/analyze-file', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fileName: file.name,
          content,
          question: question || undefined,
          priorityRouting: Boolean(isPro && priorityRouting),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        report?: string;
        referencedSlugs?: string[];
        modelUsed?: string;
        credits?: CreditSyncMeta;
      } & Partial<BillingErrorPayload>;

      if (!res.ok) {
        const handled = handleAiBillingError(res.status, json);
        const msg = json.error || `File analysis failed (HTTP ${res.status}).`;
        updateConversationMessages(chatId, (msgs) =>
          msgs.map((m) => (m.id === pendingId ? { ...m, error: msg } : m))
        );
        if (!handled) showToast(msg, 'error');
        return;
      }

      if (json.credits) syncBillingMeta(json.credits);
      updateConversationMessages(chatId, (msgs) =>
        msgs.map((m) =>
          m.id === pendingId
            ? {
                ...m,
                content: json.report || 'Analysis completed with no text returned.',
                modelUsed: json.modelUsed,
                referencedSlugs: json.referencedSlugs || [],
                creditsDeducted: json.credits?.deducted ?? 5,
              }
            : m
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'File analysis request failed.';
      updateConversationMessages(chatId, (msgs) =>
        msgs.map((m) => (m.id === pendingId ? { ...m, error: msg } : m))
      );
    } finally {
      setUploadingFile(false);
      setStatusLine(null);
    }
  };

  const handleSavePersona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personaTitle.trim() || !personaNote.trim()) return;
    setSavingPersona(true);
    try {
      await createCustomPrompt({
        title: personaTitle.trim(),
        system_note: personaNote.trim(),
        starter_text: personaStarter.trim(),
      });
      setPersonaTitle('');
      setPersonaNote('');
      setPersonaStarter('');
      setShowPersonaForm(false);
    } finally {
      setSavingPersona(false);
    }
  };

  const costLabel =
    providerMode === 'ollama'
      ? 'Free · Local Ollama (0 cr)'
      : wallet
        ? `1 credit / message · ${wallet.credits_balance.toLocaleString()} available`
        : `1 credit / message · ${guestRemaining} free guest actions left`;

  const renderHistoryList = () => (
    <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
      {conversations.map((chat) => {
        const active = chat.id === activeConversation?.id;
        return (
          <div
            key={chat.id}
            className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
              active
                ? 'bg-slate-900 text-white font-medium'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setActiveId(chat.id);
                setMobileHistoryOpen(false);
              }}
              className="flex-1 text-left truncate"
            >
              {chat.title}
            </button>
            <button
              type="button"
              onClick={() => handleDeleteChat(chat.id)}
              aria-label={`Delete ${chat.title}`}
              className={`p-1 rounded transition-colors ${
                active
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-400 hover:text-red-700 opacity-0 group-hover:opacity-100 focus:opacity-100'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
        {/* Main Chat Column */}
        <section className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[680px] overflow-hidden">
          {/* Top Bar */}
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                AI Travel Assistant
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Grounded in the 12-destination Nepal catalog · active road reports · live transit ratios
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileHistoryOpen((o) => !o)}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                <History className="w-3.5 h-3.5" />
                History ({conversations.length})
              </button>
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New chat
              </button>
            </div>
          </div>

          {/* Mobile History Drawer */}
          {mobileHistoryOpen && (
            <div className="lg:hidden px-5 py-3 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">Recent chats</span>
                <button
                  type="button"
                  onClick={() => setMobileHistoryOpen(false)}
                  aria-label="Close history"
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {renderHistoryList()}
            </div>
          )}

          {/* Provider Switcher Bar */}
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setProviderMode('gemini')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  providerMode === 'gemini' || providerMode === 'auto'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cloud AI (1 cr)
              </button>
              <button
                type="button"
                onClick={() => setProviderMode('ollama')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  providerMode === 'ollama'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Local Ollama ({ollamaStatus?.model || 'qwen3:4b'} · 0 cr)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {providerMode !== 'ollama' && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isPro) {
                      requireProOrOpenModal('Priority Reasoning Routing');
                      return;
                    }
                    setPriorityRouting((p) => !p);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium transition-colors whitespace-nowrap ${
                    priorityRouting && isPro
                      ? 'bg-teal-50 border-teal-300 text-teal-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                  }`}
                >
                  {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                  Priority {priorityRouting && isPro ? 'On' : 'Off'}
                </button>
              )}

              <div className="flex items-center gap-2 text-slate-600">
                <span>
                  Ollama:{' '}
                  <strong
                    className={
                      ollamaStatus?.reachable && ollamaStatus.modelInstalled
                        ? 'text-teal-700 font-medium'
                        : 'text-slate-600 font-medium'
                    }
                  >
                    {checkingOllama
                      ? 'Checking…'
                      : ollamaStatus?.reachable
                        ? ollamaStatus.modelInstalled
                          ? 'Ready'
                          : 'Model missing'
                        : 'Offline'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void probeOllama()}
                  disabled={checkingOllama}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 underline underline-offset-2 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${checkingOllama ? 'animate-spin' : ''}`} />
                  Recheck
                </button>
              </div>
            </div>
          </div>

          {activePersona && (
            <div className="px-5 py-2 bg-teal-50 border-b border-teal-200 flex items-center justify-between gap-2 text-xs text-teal-900">
              <span>
                Active persona: <strong>{activePersona.title}</strong>
              </span>
              <button
                type="button"
                onClick={() => setActivePersonaId(null)}
                className="text-teal-700 hover:text-teal-950 font-medium"
              >
                Clear
              </button>
            </div>
          )}

          {/* Message Stream */}
          <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
            {(!activeConversation || activeConversation.messages.length === 0) && (
              <div className="max-w-xl mx-auto py-10 text-center space-y-6">
                <div className="space-y-2">
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Ask anything about traveling across Nepal
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Compare trekking routes, check permit requirements, estimate daily budgets in NPR,
                    or switch to Local Ollama for unlimited zero-credit private chat when running on
                    your own machine.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSend(prompt)}
                      className="p-3.5 text-xs text-slate-700 leading-relaxed bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors text-left"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeConversation?.messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] bg-slate-900 text-white rounded-xl px-4 py-3 text-sm leading-relaxed">
                      {msg.fileName && (
                        <p className="text-[11px] font-mono text-slate-300 mb-1 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5" />
                          {msg.fileName}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  </div>
                );
              }

              const showReason = Boolean(expandedReasoning[msg.id]);
              const isEmptyStreaming = streaming && !msg.content && !msg.error;

              return (
                <div key={msg.id} className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-800">Nepal Companion</span>
                    <span>·</span>
                    <span>
                      {msg.providerUsed === 'ollama' ? 'Local Ollama' : 'Cloud AI'}
                      {msg.modelUsed ? ` (${msg.modelUsed})` : ''}
                    </span>
                    {typeof msg.creditsDeducted === 'number' && (
                      <>
                        <span>·</span>
                        <span className="font-mono-num">
                          {msg.creditsDeducted === 0
                            ? '0 cr'
                            : `-${msg.creditsDeducted} cr`}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Collapsible Reasoning Status (private chain-of-thought never shown) */}
                  {msg.reasoningSummary && (
                    <div className="border border-slate-200 rounded-lg bg-slate-50">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReasoning((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="w-full px-3 py-2 flex items-center justify-between text-xs text-slate-600 hover:text-slate-900"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          {showReason ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          Reasoning status
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-500">
                          {(msg.reasoningSummary.durationMs / 1000).toFixed(1)}s
                        </span>
                      </button>
                      {showReason && (
                        <div className="px-3 pb-2.5 text-xs text-slate-600 border-t border-slate-200 pt-2">
                          {msg.reasoningSummary.note} Raw internal thinking tokens are stripped on the
                          server for clarity.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Content or Error */}
                  {msg.error ? (
                    <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-950 space-y-3">
                      <p className="text-sm leading-relaxed">{msg.error}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={streaming}
                          onClick={() => void handleRetryMessage(msg.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Retry
                        </button>
                        {msg.canFallbackToCloud && (
                          <button
                            type="button"
                            disabled={streaming}
                            onClick={() => void handleRetryMessage(msg.id, 'gemini')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                          >
                            Retry with Cloud AI (1 cr)
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
                      {msg.content ? (
                        <MessageContent content={msg.content} />
                      ) : isEmptyStreaming ? (
                        <p className="text-sm text-slate-500">{statusLine || 'Drafting response…'}</p>
                      ) : null}

                      {/* Referenced Destination Links */}
                      {msg.referencedSlugs && msg.referencedSlugs.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-medium text-slate-500">
                            Catalog references:
                          </span>
                          {msg.referencedSlugs.map((slug) => {
                            const d = destinationMap.get(slug);
                            if (!d) return null;
                            return (
                              <button
                                key={slug}
                                type="button"
                                onClick={() => navigate({ page: 'destination', slug })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors"
                              >
                                <MapPin className="w-3 h-3" />
                                {d.name}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Honest disclaimer & actions */}
                      {msg.content && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>AI suggestion — verify live weather, roads, and official fees locally.</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-teal-700" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={streaming}
                              onClick={() => void handleRetryMessage(msg.id)}
                              className="inline-flex items-center gap-1 hover:text-slate-900 disabled:opacity-40"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Regenerate
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportMd(msg)}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                              <FileDown className="w-3 h-3" />
                              .md
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportPdf(msg)}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                              <Printer className="w-3 h-3" />
                              PDF
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {statusLine && (
              <p className="text-xs text-slate-500 font-medium">{statusLine}</p>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Ask about routes, permits, altitude, weather windows, or NPR budgets… (Enter sends, Shift+Enter newline)"
                className="flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-600"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 h-[42px] text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!input.trim() || uploadingFile}
                  onClick={() => void handleSend()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 h-[42px] text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.csv,.json"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={streaming || uploadingFile}
                  onClick={() => {
                    if (!requireProOrOpenModal('File & Bulk Notes Upload (5 cr)')) return;
                    fileInputRef.current?.click();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded-md transition-colors disabled:opacity-50"
                >
                  {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                  <Upload className="w-3 h-3" />
                  {uploadingFile ? 'Auditing notes…' : 'Upload notes (.txt/.md/.csv/.json · 5 cr)'}
                </button>
              </div>
              <span className="font-mono-num text-[11px]">{costLabel}</span>
            </div>
          </div>
        </section>

        {/* Right Sidebar */}
        <aside className="space-y-5">
          {/* Desktop Conversation History */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Conversations
              </h2>
              <span className="text-[11px] font-mono-num text-slate-500">
                {conversations.length}/{MAX_STORED_CHATS}
              </span>
            </div>
            {renderHistoryList()}
          </div>

          {/* Pro Saved Personas */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Saved personas
                </h2>
                <p className="text-[11px] text-slate-500">Pro · custom system briefs</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!requireProOrOpenModal('Saved Custom Personas')) return;
                  setShowPersonaForm((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md"
              >
                {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                {showPersonaForm ? 'Close' : 'New'}
              </button>
            </div>

            {showPersonaForm && isPro && (
              <form onSubmit={(e) => void handleSavePersona(e)} className="space-y-2 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={personaTitle}
                  onChange={(e) => setPersonaTitle(e.target.value)}
                  placeholder="Title (e.g. Solo Monsoon Trekker)"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <textarea
                  rows={2}
                  required
                  maxLength={600}
                  value={personaNote}
                  onChange={(e) => setPersonaNote(e.target.value)}
                  placeholder="Guidance (e.g. Prioritize rain-shadow routes like Mustang, vegetarian dal bhat, budget NPR)"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md resize-none"
                />
                <input
                  type="text"
                  maxLength={400}
                  value={personaStarter}
                  onChange={(e) => setPersonaStarter(e.target.value)}
                  placeholder="Optional starter question"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <button
                  type="submit"
                  disabled={savingPersona}
                  className="w-full py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-50"
                >
                  {savingPersona ? 'Saving…' : 'Save persona'}
                </button>
              </form>
            )}

            {customPrompts.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                {isPro
                  ? 'No saved personas yet. Create reusable briefs for photography, family travel, or altitude pacing.'
                  : 'Upgrade to Pro to save reusable Nepal travel personas and one-click starter prompts.'}
              </p>
            ) : (
              <div className="space-y-2">
                {customPrompts.map((p) => {
                  const selected = p.id === activePersonaId;
                  return (
                    <div
                      key={p.id}
                      className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                        selected
                          ? 'border-teal-300 bg-teal-50'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-slate-900">{p.title}</p>
                        <button
                          type="button"
                          onClick={() => void deleteCustomPrompt(p.id)}
                          aria-label={`Delete persona ${p.title}`}
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2">{p.system_note}</p>
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setActivePersonaId(selected ? null : p.id)}
                          className="text-[11px] font-medium text-teal-800 hover:underline"
                        >
                          {selected ? 'Active' : 'Activate'}
                        </button>
                        {p.starter_text && (
                          <>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setActivePersonaId(p.id);
                                setInput(p.starter_text);
                              }}
                              className="text-[11px] font-medium text-slate-700 hover:underline"
                            >
                              Prefill starter
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Starter Prompts */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">Quick questions</h2>
            <div className="space-y-1.5">
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setInput(q)}
                  className="w-full text-left text-xs text-slate-600 hover:text-slate-900 py-1.5 border-b border-slate-100 last:border-0 leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Active Travel Context */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs text-slate-600">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Active travel context
            </h2>
            {profile ? (
              <p className="leading-relaxed">
                {profile.visitorType || 'Visitor'} · {profile.budgetTier || 'mid-range'} ·{' '}
                {profile.travelPace || 'balanced'} pace ·{' '}
                <span className="font-mono-num">{profile.travelersCount || 2}</span> travelers
                {profile.interests.length > 0 ? ` · ${profile.interests.slice(0, 4).join(', ')}` : ''}
              </p>
            ) : (
              <p>No saved profile yet — answers use balanced mid-range assumptions.</p>
            )}
            {activePlannerTrip?.title && (
              <p className="pt-2 border-t border-slate-100 text-slate-700">
                Draft trip: <strong>{activePlannerTrip.title}</strong>
                {activePlannerTrip.destinationSlugs && activePlannerTrip.destinationSlugs.length > 0
                  ? ` (${activePlannerTrip.destinationSlugs.length} stops)`
                  : ''}
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
