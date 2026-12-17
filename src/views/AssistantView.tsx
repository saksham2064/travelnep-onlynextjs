'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  History,
  Lock,
  Printer,
  Send,
  Square,
  FileText,
  Trash2,
  Paperclip,
  X,
  Plus,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Check,
  Copy,
  Compass,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { formatNepalDate } from '../data/nepalData.ts';
import {
  getAssistantChatStorageKey,
  loadScopedConversations,
  saveScopedConversations,
} from '../lib/accountCleanup.ts';
import { downloadMarkdownFile, exportTextAsPdf } from '../lib/exportUtils.ts';
import type { AssistantConversation, AssistantMessage } from '../types/index.ts';

function formatInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key++} className="px-1.5 py-0.5 text-[12px] font-mono bg-slate-100 text-slate-800 rounded">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

const MarkdownRenderer: React.FC<{ content: string; className?: string }> = ({ content, className = '' }) => {
  const rawLines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let key = 0;

  const flushList = () => {
    if (listType && listItems.length > 0) {
      if (listType === 'ul') {
        elements.push(
          <ul key={key++} className="list-disc pl-5 space-y-1.5 my-2 text-slate-700">
            {listItems.map((li, idx) => (
              <li key={idx} className="leading-relaxed">
                {formatInline(li)}
              </li>
            ))}
          </ul>
        );
      } else {
        elements.push(
          <ol key={key++} className="list-decimal pl-5 space-y-1.5 my-2 text-slate-700">
            {listItems.map((li, idx) => (
              <li key={idx} className="leading-relaxed">
                {formatInline(li)}
              </li>
            ))}
          </ol>
        );
      }
      listItems = [];
      listType = null;
    }
  };

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line === '---' || line === '***') {
      flushList();
      elements.push(<hr key={key++} className="my-3 border-slate-200" />);
      continue;
    }
    if (line.startsWith('### ')) {
      flushList();
      elements.push(
        <h4 key={key++} className="font-display text-sm font-semibold text-slate-900 mt-4 mb-1.5">
          {formatInline(line.slice(4))}
        </h4>
      );
      continue;
    }
    if (line.startsWith('## ')) {
      flushList();
      elements.push(
        <h3 key={key++} className="font-display text-base font-semibold text-slate-900 mt-4 mb-1.5">
          {formatInline(line.slice(3))}
        </h3>
      );
      continue;
    }
    if (line.startsWith('# ')) {
      flushList();
      elements.push(
        <h2 key={key++} className="font-display text-lg font-semibold text-slate-900 mt-3 mb-2">
          {formatInline(line.slice(2))}
        </h2>
      );
      continue;
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(line.slice(2));
      continue;
    }
    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(olMatch[1]);
      continue;
    }
    flushList();
    elements.push(
      <p key={key++} className="leading-relaxed text-slate-700 my-1.5">
        {formatInline(line)}
      </p>
    );
  }
  flushList();
  return <div className={`text-sm ${className}`}>{elements}</div>;
};

const SUGGESTED_QUESTIONS = [
  'Plan a realistic 5-day autumn route from Kathmandu to Pokhara and Bandipur with mid-range NPR estimates.',
  'Compare Mardi Himal vs Poon Hill in October for elevation gain, permits, and daily teahouse costs.',
  'What acclimatization days and buffer flights should I keep for Everest Base Camp via Lukla?',
  'Recommend two family-friendly destinations under 2,000 m with low physical difficulty.',
];

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const INITIAL_CONVERSATION: AssistantConversation = {
  id: 'chat_initial',
  title: 'New conversation',
  updatedAt: '',
  messages: [],
};

function createNewConversation(): AssistantConversation {
  return {
    id: makeId('chat'),
    title: 'New conversation',
    updatedAt: new Date().toISOString(),
    messages: [],
  };
}

export const AssistantView: React.FC<{ initialPrompt?: string }> = ({ initialPrompt }) => {
  const { user, authReady, destinations, navigate, profile, activePlannerTrip, showToast } = useApp();
  const {
    isPro,
    wallet,
    guestRemaining,
    customPrompts,
    createCustomPrompt,
    deleteCustomPrompt,
    fetchAiWithAuthRetry,
    handleAiBillingError,
    syncBillingMeta,
    requireProOrOpenModal,
  } = useWallet();

  const activeAccountUid = authReady ? (user?.uid ?? null) : null;
  const chatStorageKey = authReady ? getAssistantChatStorageKey(activeAccountUid) : null;

  const [chatState, setChatState] = useState<{
    scopeKey: string | null;
    items: AssistantConversation[];
  }>({
    scopeKey: null,
    items: [INITIAL_CONVERSATION],
  });
  const [activeChatId, setActiveChatId] = useState<string>(INITIAL_CONVERSATION.id);
  const currentScopeKeyRef = useRef<string | null>(null);
  const prevHydratedScopeRef = useRef<string | null>(null);

  const [inputPrompt, setInputPrompt] = useState('');
  const [priorityRouting, setPriorityRouting] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [expandedReasoning, setExpandedReasoning] = useState<Record<string, boolean>>({});
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [activePersonaId, setActivePersonaId] = useState<string | null>(null);

  // Persona creator
  const [isCreatingPersona, setIsCreatingPersona] = useState(false);
  const [newPersonaTitle, setNewPersonaTitle] = useState('');
  const [newPersonaNote, setNewPersonaNote] = useState('');
  const [newPersonaStarter, setNewPersonaStarter] = useState('');
  const [isSavingPersona, setIsSavingPersona] = useState(false);

  // File upload state
  const [isFileAnalyzing, setIsFileAnalyzing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortCtrlRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const initialPromptAppliedRef = useRef<string | null>(null);

  const conversations = useMemo(
    () => (chatStorageKey && chatState.scopeKey === chatStorageKey ? chatState.items : [INITIAL_CONVERSATION]),
    [chatState, chatStorageKey]
  );

  const destinationMap = useMemo(() => {
    const map = new Map<string, (typeof destinations)[number]>();
    for (const d of destinations) map.set(d.slug, d);
    return map;
  }, [destinations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeChatId) ?? conversations[0],
    [conversations, activeChatId]
  );

  const activePersona = useMemo(
    () => customPrompts.find((p) => p.id === activePersonaId) ?? null,
    [customPrompts, activePersonaId]
  );

  // Per-account local storage load & full UI isolation on auth/account transitions
  useEffect(() => {
    abortCtrlRef.current?.abort();
    abortCtrlRef.current = null;
    currentScopeKeyRef.current = chatStorageKey;

    setIsStreaming(false);
    setStreamStatus(null);
    setIsFileAnalyzing(false);
    setExpandedReasoning({});
    setCopiedMsgId(null);
    setActivePersonaId(null);
    setIsCreatingPersona(false);
    setNewPersonaTitle('');
    setNewPersonaNote('');
    setNewPersonaStarter('');
    setShowHistoryMobile(false);

    if (!authReady || !chatStorageKey) {
      setChatState({ scopeKey: null, items: [INITIAL_CONVERSATION] });
      setActiveChatId(INITIAL_CONVERSATION.id);
      return;
    }

    if (prevHydratedScopeRef.current !== null && prevHydratedScopeRef.current !== chatStorageKey) {
      setInputPrompt('');
    }
    prevHydratedScopeRef.current = chatStorageKey;

    const stored = loadScopedConversations<AssistantConversation>(
      typeof window !== 'undefined' ? window.localStorage : null,
      activeAccountUid
    );
    if (stored && stored.length > 0) {
      setChatState({ scopeKey: chatStorageKey, items: stored });
      setActiveChatId(stored[0].id);
      return;
    }

    const fresh = createNewConversation();
    setChatState({ scopeKey: chatStorageKey, items: [fresh] });
    setActiveChatId(fresh.id);
  }, [authReady, activeAccountUid, chatStorageKey]);

  // Scoped local storage save — only persists when state matches active auth scope
  useEffect(() => {
    if (!authReady || !chatStorageKey || chatState.scopeKey !== chatStorageKey) return;
    saveScopedConversations(
      typeof window !== 'undefined' ? window.localStorage : null,
      activeAccountUid,
      chatState.items
    );
  }, [authReady, activeAccountUid, chatStorageKey, chatState]);

  // Initial prompt autofill
  useEffect(() => {
    if (initialPrompt && initialPromptAppliedRef.current !== initialPrompt) {
      initialPromptAppliedRef.current = initialPrompt;
      setInputPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  // Scroll to bottom on updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConversation?.messages.length, streamStatus]);

  const updateConversationMessages = useCallback(
    (
      scopeKey: string,
      chatId: string,
      updater: (msgs: AssistantMessage[]) => AssistantMessage[],
      newTitle?: string
    ) => {
      if (currentScopeKeyRef.current !== scopeKey) return;
      setChatState((prev) => {
        if (prev.scopeKey !== scopeKey) return prev;
        return {
          scopeKey,
          items: prev.items
            .map((conv) => {
              if (conv.id !== chatId) return conv;
              const updatedMsgs = updater(conv.messages);
              return {
                ...conv,
                title: newTitle ?? conv.title,
                updatedAt: new Date().toISOString(),
                messages: updatedMsgs,
              };
            })
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt, 'en-US'))
            .slice(0, 20),
        };
      });
    },
    []
  );

  const executeStream = useCallback(
    async (
      scopeKey: string,
      chatId: string,
      contextMsgs: { role: 'user' | 'assistant'; content: string }[],
      botMsgId: string
    ) => {
      const abortCtrl = new AbortController();
      abortCtrlRef.current = abortCtrl;
      setIsStreaming(true);
      setStreamStatus('Checking Nepal catalog…');

      try {
        const res = await fetchAiWithAuthRetry('/api/v1/ai/assistant/stream', {
          method: 'POST',
          signal: abortCtrl.signal,
          body: JSON.stringify({
            messages: contextMsgs.slice(-24),
            priorityRouting: Boolean(isPro && priorityRouting),
            customPersonaNote: isPro && activePersona ? activePersona.system_note : undefined,
            profile: profile
              ? {
                  visitorType: profile.visitorType,
                  country: profile.country,
                  budgetTier: profile.budgetTier,
                  travelPace: profile.travelPace,
                  travelersCount: profile.travelersCount,
                  tripDurationDays: profile.tripDurationDays,
                  preferredDates: profile.preferredDates,
                  interests: profile.interests,
                  accessibilityNotes: profile.accessibilityNotes,
                }
              : undefined,
            activeTrip: activePlannerTrip
              ? {
                  title: activePlannerTrip.title,
                  startLocation: activePlannerTrip.startLocation,
                  destinationSlugs: activePlannerTrip.destinationSlugs,
                  startDate: activePlannerTrip.startDate,
                  endDate: activePlannerTrip.endDate,
                  travelers: activePlannerTrip.travelers,
                  budgetTier: activePlannerTrip.budgetTier,
                }
              : undefined,
          }),
        });

        if (!res.ok) {
          if (currentScopeKeyRef.current !== scopeKey) return;
          const errBody = (await res.json().catch(() => ({}))) as Record<string, unknown>;
          const handled = handleAiBillingError(res.status, errBody);
          const errorMsg =
            (typeof errBody.error === 'string' ? errBody.error : null) ||
            (res.status === 402
              ? 'Insufficient credits for Travel Assistance.'
              : `Request failed with HTTP ${res.status}.`);

          updateConversationMessages(scopeKey, chatId, (msgs) =>
            msgs.map((m) => (m.id === botMsgId ? { ...m, error: errorMsg } : m))
          );
          if (!handled) {
            showToast(errorMsg, 'error');
          }
          return;
        }

        if (!res.body) throw new Error('Server returned an empty stream.');

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        const processLine = (line: string) => {
          if (currentScopeKeyRef.current !== scopeKey) return;
          const trimmed = line.trim();
          if (!trimmed) return;
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(trimmed) as Record<string, unknown>;
          } catch {
            return;
          }

          if (parsed.type === 'meta') {
            const model = typeof parsed.model === 'string' ? parsed.model : undefined;
            updateConversationMessages(scopeKey, chatId, (msgs) =>
              msgs.map((m) => (m.id === botMsgId ? { ...m, modelUsed: model } : m))
            );
          } else if (parsed.type === 'status') {
            if (typeof parsed.message === 'string') setStreamStatus(parsed.message);
          } else if (parsed.type === 'token') {
            const text = typeof parsed.text === 'string' ? parsed.text : '';
            if (text) {
              setStreamStatus(null);
              updateConversationMessages(scopeKey, chatId, (msgs) =>
                msgs.map((m) => (m.id === botMsgId ? { ...m, content: m.content + text } : m))
              );
            }
          } else if (parsed.type === 'reasoning_summary') {
            const reasoning = {
              hasReasoning: Boolean(parsed.hasReasoning),
              durationMs: Number(parsed.durationMs) || 0,
              note: typeof parsed.note === 'string' ? parsed.note : 'Reasoning completed privately.',
            };
            updateConversationMessages(scopeKey, chatId, (msgs) =>
              msgs.map((m) => (m.id === botMsgId ? { ...m, reasoningSummary: reasoning } : m))
            );
          } else if (parsed.type === 'done') {
            const model = typeof parsed.model === 'string' ? parsed.model : undefined;
            const slugs = Array.isArray(parsed.referencedSlugs)
              ? parsed.referencedSlugs.filter((s): s is string => typeof s === 'string')
              : [];
            updateConversationMessages(scopeKey, chatId, (msgs) =>
              msgs.map((m) => (m.id === botMsgId ? { ...m, modelUsed: model, referencedSlugs: slugs } : m))
            );
          } else if (parsed.type === 'credits') {
            const cr = {
              deducted: typeof parsed.deducted === 'number' ? parsed.deducted : undefined,
              creditsRemaining: typeof parsed.creditsRemaining === 'number' ? parsed.creditsRemaining : undefined,
              freeRemaining: typeof parsed.freeRemaining === 'number' ? parsed.freeRemaining : undefined,
              paidRemaining: typeof parsed.paidRemaining === 'number' ? parsed.paidRemaining : undefined,
              guestRemaining: typeof parsed.guestRemaining === 'number' ? parsed.guestRemaining : undefined,
            };
            syncBillingMeta(cr);
            updateConversationMessages(scopeKey, chatId, (msgs) =>
              msgs.map((m) => (m.id === botMsgId ? { ...m, creditsDeducted: cr.deducted ?? 0 } : m))
            );
          } else if (parsed.type === 'error') {
            const err = typeof parsed.error === 'string' ? parsed.error : 'Travel assistance stream encountered an error.';
            updateConversationMessages(scopeKey, chatId, (msgs) =>
              msgs.map((m) => (m.id === botMsgId ? { ...m, error: err } : m))
            );
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done || currentScopeKeyRef.current !== scopeKey) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            processLine(line);
          }
        }
        if (buffer.trim() && currentScopeKeyRef.current === scopeKey) {
          processLine(buffer);
        }
      } catch (err: unknown) {
        if (currentScopeKeyRef.current !== scopeKey) return;
        if ((err as Error)?.name === 'AbortError') {
          updateConversationMessages(scopeKey, chatId, (msgs) =>
            msgs.map((m) =>
              m.id === botMsgId && !m.content
                ? { ...m, error: 'Generation stopped before any output was produced.' }
                : m
            )
          );
        } else {
          const message = err instanceof Error ? err.message : 'Network error during streaming.';
          updateConversationMessages(scopeKey, chatId, (msgs) =>
            msgs.map((m) => (m.id === botMsgId ? { ...m, error: message } : m))
          );
        }
      } finally {
        if (abortCtrlRef.current === abortCtrl) {
          abortCtrlRef.current = null;
        }
        if (currentScopeKeyRef.current === scopeKey) {
          setIsStreaming(false);
          setStreamStatus(null);
        }
      }
    },
    [
      activePersona,
      fetchAiWithAuthRetry,
      handleAiBillingError,
      isPro,
      priorityRouting,
      profile,
      activePlannerTrip,
      showToast,
      syncBillingMeta,
      updateConversationMessages,
    ]
  );

  const sendMessage = async (overridePrompt?: string) => {
    const promptToSend = (overridePrompt ?? inputPrompt).trim();
    if (
      !promptToSend ||
      isStreaming ||
      !activeConversation ||
      !authReady ||
      !chatStorageKey ||
      chatState.scopeKey !== chatStorageKey
    ) {
      return;
    }

    const scopeKey = chatStorageKey;
    const chatId = activeConversation.id;
    const userMsg: AssistantMessage = {
      id: makeId('msg'),
      role: 'user',
      content: promptToSend,
      createdAt: new Date().toISOString(),
    };
    const botMsg: AssistantMessage = {
      id: makeId('msg'),
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    };

    const newTitle =
      activeConversation.messages.length === 0
        ? promptToSend.length > 52
          ? `${promptToSend.slice(0, 52)}…`
          : promptToSend
        : activeConversation.title;

    const historyPayload = [
      ...activeConversation.messages
        .filter((m) => m.content.trim().length > 0 && !m.error)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: 'user' as const, content: promptToSend },
    ];

    updateConversationMessages(scopeKey, chatId, (msgs) => [...msgs, userMsg, botMsg], newTitle);
    if (overridePrompt === undefined) {
      setInputPrompt('');
    }

    await executeStream(scopeKey, chatId, historyPayload, botMsg.id);
  };

  const retryMessage = async (msgId: string) => {
    if (
      isStreaming ||
      !activeConversation ||
      !authReady ||
      !chatStorageKey ||
      chatState.scopeKey !== chatStorageKey
    ) {
      return;
    }
    const targetIdx = activeConversation.messages.findIndex((m) => m.id === msgId);
    if (targetIdx < 0) return;

    const contextMsgs = activeConversation.messages
      .slice(0, targetIdx)
      .filter((m) => m.content.trim().length > 0 && !m.error)
      .map((m) => ({ role: m.role, content: m.content }));

    if (contextMsgs.length === 0) return;

    const scopeKey = chatStorageKey;
    updateConversationMessages(scopeKey, activeConversation.id, (msgs) =>
      msgs.map((m) =>
        m.id === msgId
          ? {
              ...m,
              content: '',
              error: undefined,
              reasoningSummary: undefined,
              referencedSlugs: undefined,
              creditsDeducted: undefined,
            }
          : m
      )
    );

    await executeStream(scopeKey, activeConversation.id, contextMsgs, msgId);
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('Could not copy to clipboard.', 'warning');
    }
  };

  const handleExportMarkdown = (msg: AssistantMessage) => {
    if (!requireProOrOpenModal('Markdown Export')) return;
    const title = activeConversation?.title || 'nepal-companion-answer';
    const content = `# ${title}\n\n${msg.content}\n\n---\n*Travel assistance note — verify live weather, roads, flights, and official permit fees locally.*\n`;
    downloadMarkdownFile(title, content);
    showToast('Downloaded Markdown file.', 'success');
  };

  const handleExportPdf = (msg: AssistantMessage) => {
    if (!requireProOrOpenModal('Print / Save as PDF Export')) return;
    const title = activeConversation?.title || 'Nepal Companion Briefing';
    const meta = `Exported ${formatNepalDate(Date.now())} · Travel Assistance`;
    exportTextAsPdf(title, meta, msg.content);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (
      !file ||
      !activeConversation ||
      !authReady ||
      !chatStorageKey ||
      chatState.scopeKey !== chatStorageKey ||
      !requireProOrOpenModal('File & Bulk Notes Upload (5 cr)')
    ) {
      return;
    }
    if (!/\.(txt|md|csv|json)$/i.test(file.name)) {
      showToast('Supported formats: .txt, .md, .csv, or .json.', 'warning');
      return;
    }
    const textContent = (await file.text()).trim();
    if (textContent.length < 10) {
      showToast('File must contain at least 10 characters of travel notes.', 'warning');
      return;
    }
    if (textContent.length > 20000) {
      showToast(`File exceeds ${(20000).toLocaleString('en-US')} characters.`, 'warning');
      return;
    }

    const scopeKey = chatStorageKey;
    const currentPrompt = inputPrompt.trim();
    const chatId = activeConversation.id;
    const userMsg: AssistantMessage = {
      id: makeId('msg'),
      role: 'user',
      fileName: file.name,
      content: currentPrompt
        ? `Analyze uploaded notes **${file.name}** (${textContent.length.toLocaleString('en-US')} chars): ${currentPrompt}`
        : `Analyze uploaded travel notes **${file.name}** (${textContent.length.toLocaleString('en-US')} chars) for pacing, routes, permits, and budget.`,
      createdAt: new Date().toISOString(),
    };
    const botMsgId = makeId('msg');
    const botMsg: AssistantMessage = {
      id: botMsgId,
      role: 'assistant',
      content: '',
      fileName: file.name,
      createdAt: new Date().toISOString(),
    };

    updateConversationMessages(
      scopeKey,
      chatId,
      (msgs) => [...msgs, userMsg, botMsg],
      activeConversation.messages.length === 0 ? `Audit: ${file.name}` : activeConversation.title
    );
    setInputPrompt('');
    setIsFileAnalyzing(true);
    setStreamStatus(`Auditing ${file.name} against the Nepal catalog (5 credits)…`);

    try {
      const res = await fetchAiWithAuthRetry('/api/v1/ai/analyze-file', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          content: textContent,
          question: currentPrompt || undefined,
          priorityRouting: Boolean(isPro && priorityRouting),
        }),
      });
      if (currentScopeKeyRef.current !== scopeKey) return;
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        const handled = handleAiBillingError(res.status, data);
        const errMsg =
          (typeof data.error === 'string' ? data.error : null) ||
          `File analysis failed (HTTP ${res.status}).`;
        updateConversationMessages(scopeKey, chatId, (msgs) =>
          msgs.map((m) => (m.id === botMsgId ? { ...m, error: errMsg } : m))
        );
        if (!handled) showToast(errMsg, 'error');
        return;
      }

      if (data.credits && typeof data.credits === 'object') {
        syncBillingMeta(data.credits as Parameters<typeof syncBillingMeta>[0]);
      }

      const reportText = typeof data.report === 'string' ? data.report : 'Analysis completed with no text returned.';
      const slugs = Array.isArray(data.referencedSlugs)
        ? data.referencedSlugs.filter((s): s is string => typeof s === 'string')
        : [];
      const deducted =
        data.credits && typeof (data.credits as { deducted?: number }).deducted === 'number'
          ? (data.credits as { deducted: number }).deducted
          : 5;

      updateConversationMessages(scopeKey, chatId, (msgs) =>
        msgs.map((m) =>
          m.id === botMsgId
            ? {
                ...m,
                content: reportText,
                modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
                referencedSlugs: slugs,
                creditsDeducted: deducted,
              }
            : m
        )
      );
    } catch (err: unknown) {
      if (currentScopeKeyRef.current !== scopeKey) return;
      const errMsg = err instanceof Error ? err.message : 'File analysis request failed.';
      updateConversationMessages(scopeKey, chatId, (msgs) =>
        msgs.map((m) => (m.id === botMsgId ? { ...m, error: errMsg } : m))
      );
    } finally {
      if (currentScopeKeyRef.current === scopeKey) {
        setIsFileAnalyzing(false);
        setStreamStatus(null);
      }
    }
  };

  const handleCreatePersonaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPersonaTitle.trim() || !newPersonaNote.trim()) return;
    setIsSavingPersona(true);
    try {
      await createCustomPrompt({
        title: newPersonaTitle.trim(),
        system_note: newPersonaNote.trim(),
        starter_text: newPersonaStarter.trim(),
      });
      setNewPersonaTitle('');
      setNewPersonaNote('');
      setNewPersonaStarter('');
      setIsCreatingPersona(false);
    } finally {
      setIsSavingPersona(false);
    }
  };

  const balanceSubtext = wallet
    ? `1 credit / message · ${wallet.credits_balance.toLocaleString('en-US')} available`
    : `1 credit / message · ${guestRemaining} free guest actions left`;

  const renderHistoryList = () => (
    <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
      {conversations.map((conv) => {
        const isActive = conv.id === activeConversation?.id;
        return (
          <div
            key={conv.id}
            className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
              isActive ? 'bg-slate-900 text-white font-medium' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setActiveChatId(conv.id);
                setShowHistoryMobile(false);
              }}
              className="flex-1 text-left truncate"
            >
              {conv.title}
            </button>
              <button
                type="button"
                onClick={() => {
                  if (conv.id === activeChatId && isStreaming) {
                    abortCtrlRef.current?.abort();
                  }
                  if (!chatStorageKey) return;
                  const scopeKey = chatStorageKey;
                  setChatState((prev) => {
                    if (prev.scopeKey !== scopeKey) return prev;
                    const filtered = prev.items.filter((c) => c.id !== conv.id);
                    if (filtered.length === 0) {
                      const fresh = createNewConversation();
                      setActiveChatId(fresh.id);
                      return { scopeKey, items: [fresh] };
                    }
                    if (conv.id === activeChatId) {
                      setActiveChatId(filtered[0].id);
                    }
                    return { scopeKey, items: filtered };
                  });
                }}
                aria-label={`Delete ${conv.title}`}
                className={`p-1 rounded transition-colors ${
                  isActive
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
        {/* Main Chat Interface */}
        <section className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[680px] overflow-hidden">
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                Travel Assistance
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Grounded in the 12-destination Nepal catalog · active road reports · live transit ratios
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHistoryMobile((prev) => !prev)}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                <History className="w-3.5 h-3.5" />
                History ({conversations.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isStreaming) abortCtrlRef.current?.abort();
                  if (!chatStorageKey) return;
                  const scopeKey = chatStorageKey;
                  const fresh = createNewConversation();
                  setChatState((prev) =>
                    prev.scopeKey === scopeKey
                      ? { scopeKey, items: [fresh, ...prev.items].slice(0, 20) }
                      : { scopeKey, items: [fresh] }
                  );
                  setActiveChatId(fresh.id);
                  setShowHistoryMobile(false);
                  setStreamStatus(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New chat
              </button>
            </div>
          </div>

          {/* Mobile History Drawer */}
          {showHistoryMobile && (
            <div className="lg:hidden px-5 py-3 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">Recent chats</span>
                <button
                  type="button"
                  onClick={() => setShowHistoryMobile(false)}
                  aria-label="Close history"
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {renderHistoryList()}
            </div>
          )}

          {/* Subheader / Status Bar */}
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
              <span className="px-2.5 py-1 rounded-md bg-slate-900 text-white">
                Travel Assistance (1 cr)
              </span>
              <span className="text-slate-500 font-normal">Grounded streaming responses</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  if (isPro) {
                    setPriorityRouting((prev) => !prev);
                  } else {
                    requireProOrOpenModal('Priority Reasoning Routing');
                  }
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
            </div>
          </div>

          {/* Active Persona Banner */}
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

          {/* Message List */}
          <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
            {(!activeConversation || activeConversation.messages.length === 0) && (
              <div className="max-w-xl mx-auto py-10 text-center space-y-6">
                <div className="space-y-2">
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Ask anything about traveling across Nepal
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Compare trekking routes, check permit requirements, review live road conditions, and estimate
                    daily budgets in NPR with Travel Assistance.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="p-3.5 text-xs text-slate-700 leading-relaxed bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors text-left"
                    >
                      {q}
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

              const isReasoningExpanded = Boolean(expandedReasoning[msg.id]);
              const isWaitingForFirstToken = isStreaming && !msg.content && !msg.error;

              return (
                <div key={msg.id} className="space-y-2">
                  {/* Attribution Header */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-800">Nepal Companion</span>
                    <span>·</span>
                    <span>Travel Assistance</span>
                    {typeof msg.creditsDeducted === 'number' && (
                      <>
                        <span>·</span>
                        <span className="font-mono-num">
                          {msg.creditsDeducted === 0 ? '0 cr' : `-${msg.creditsDeducted} cr`}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Private Reasoning Summary */}
                  {msg.reasoningSummary && (
                    <div className="border border-slate-200 rounded-lg bg-slate-50">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReasoning((prev) => ({
                            ...prev,
                            [msg.id]: !prev[msg.id],
                          }))
                        }
                        className="w-full px-3 py-2 flex items-center justify-between text-xs text-slate-600 hover:text-slate-900"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          {isReasoningExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          Reasoning status
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-500">
                          {(msg.reasoningSummary.durationMs / 1000).toFixed(1)}s
                        </span>
                      </button>
                      {isReasoningExpanded && (
                        <div className="px-3 pb-2.5 text-xs text-slate-600 border-t border-slate-200 pt-2">
                          {msg.reasoningSummary.note} Raw internal thinking tokens are stripped on the server for clarity.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Message Body or Error */}
                  {msg.error ? (
                    <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-950 space-y-3">
                      <p className="text-sm leading-relaxed">{msg.error}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() => void retryMessage(msg.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Retry
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
                      {msg.content ? (
                        <MarkdownRenderer content={msg.content} />
                      ) : isWaitingForFirstToken ? (
                        <p className="text-sm text-slate-500">{streamStatus || 'Drafting response…'}</p>
                      ) : null}

                      {/* Referenced Destinations */}
                      {msg.referencedSlugs && msg.referencedSlugs.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-medium text-slate-500">Catalog references:</span>
                          {msg.referencedSlugs.map((slug) => {
                            const dest = destinationMap.get(slug);
                            if (!dest) return null;
                            return (
                              <button
                                key={slug}
                                type="button"
                                onClick={() => navigate({ page: 'destination', slug })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors"
                              >
                                <Compass className="w-3 h-3" />
                                {dest.name}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Footer Actions */}
                      {msg.content && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>AI-powered travel assistance suggestion — verify live weather, roads, and official fees locally.</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyText(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              {copiedMsgId === msg.id ? (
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
                              disabled={isStreaming}
                              onClick={() => void retryMessage(msg.id)}
                              className="inline-flex items-center gap-1 hover:text-slate-900 disabled:opacity-40"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Regenerate
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportMarkdown(msg)}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                              <FileText className="w-3 h-3" />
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

            {streamStatus && <p className="text-xs text-slate-500 font-medium">{streamStatus}</p>}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={inputPrompt}
                onChange={(e) => setInputPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Ask about routes, permits, altitude, weather windows, or NPR budgets… (Enter sends, Shift+Enter newline)"
                className="flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-600"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => {
                    abortCtrlRef.current?.abort();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 h-[42px] text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!inputPrompt.trim() || isFileAnalyzing}
                  onClick={() => void sendMessage()}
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
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isStreaming || isFileAnalyzing}
                  onClick={() => {
                    if (requireProOrOpenModal('File & Bulk Notes Upload (5 cr)')) {
                      fileInputRef.current?.click();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded-md transition-colors disabled:opacity-50"
                >
                  {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                  <Paperclip className="w-3 h-3" />
                  {isFileAnalyzing ? 'Auditing notes…' : 'Upload notes (.txt/.md/.csv/.json · 5 cr)'}
                </button>
              </div>
              <span className="font-mono-num text-[11px]">{balanceSubtext}</span>
            </div>
          </div>
        </section>

        {/* Sidebar */}
        <aside className="space-y-5">
          {/* Desktop Conversation History */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">Conversations</h2>
              <span className="text-[11px] font-mono-num text-slate-500">{conversations.length}/20</span>
            </div>
            {renderHistoryList()}
          </div>

          {/* Saved Personas */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">Saved personas</h2>
                <p className="text-[11px] text-slate-500">Pro · custom system briefs</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (requireProOrOpenModal('Saved Custom Personas')) {
                    setIsCreatingPersona((prev) => !prev);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md"
              >
                {!isPro && <Lock className="w-3 h-3 text-slate-400" />}
                {isCreatingPersona ? 'Close' : 'New'}
              </button>
            </div>

            {isCreatingPersona && isPro && (
              <form onSubmit={(e) => void handleCreatePersonaSubmit(e)} className="space-y-2 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={newPersonaTitle}
                  onChange={(e) => setNewPersonaTitle(e.target.value)}
                  placeholder="Title (e.g. Solo Monsoon Trekker)"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <textarea
                  rows={2}
                  required
                  maxLength={600}
                  value={newPersonaNote}
                  onChange={(e) => setNewPersonaNote(e.target.value)}
                  placeholder="Guidance (e.g. Prioritize rain-shadow routes like Mustang, vegetarian dal bhat, budget NPR)"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md resize-none"
                />
                <input
                  type="text"
                  maxLength={400}
                  value={newPersonaStarter}
                  onChange={(e) => setNewPersonaStarter(e.target.value)}
                  placeholder="Optional starter question"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <button
                  type="submit"
                  disabled={isSavingPersona}
                  className="w-full py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-50"
                >
                  {isSavingPersona ? 'Saving…' : 'Save persona'}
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
                {customPrompts.map((persona) => {
                  const isCurrent = persona.id === activePersonaId;
                  return (
                    <div
                      key={persona.id}
                      className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                        isCurrent ? 'border-teal-300 bg-teal-50' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-slate-900">{persona.title}</p>
                        <button
                          type="button"
                          onClick={() => void deleteCustomPrompt(persona.id)}
                          aria-label={`Delete persona ${persona.title}`}
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2">{persona.system_note}</p>
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setActivePersonaId(isCurrent ? null : persona.id)}
                          className="text-[11px] font-medium text-teal-800 hover:underline"
                        >
                          {isCurrent ? 'Active' : 'Activate'}
                        </button>
                        {persona.starter_text && (
                          <>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setActivePersonaId(persona.id);
                                setInputPrompt(persona.starter_text ?? '');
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

          {/* Quick Questions */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">Quick questions</h2>
            <div className="space-y-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setInputPrompt(q)}
                  className="w-full text-left text-xs text-slate-600 hover:text-slate-900 py-1.5 border-b border-slate-100 last:border-0 leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Active Context */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs text-slate-600">
            <h2 className="font-display text-sm font-semibold text-slate-900">Active travel context</h2>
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