import { useState } from 'react';
import { Mic, MicOff, Send, Volume2 } from 'lucide-react';
import { generateLocalBrainReply } from '../engines/localAiBrain';
import type { LocalAiMemoryState } from '../engines/localAiMemory';
import type { ChatMessage, EngineMode, ProjectKind } from '../types/studio';
import { getSpeechRecognitionCtor, speakText } from '../utils/speech';

const ROLES = [
  { id: 'architect', label: 'Web Architect', prompt: 'You are a concise web architect helping design minimalist, fast, mobile-first websites.' },
  { id: 'copywriter', label: 'Copywriter', prompt: 'You write sharp, natural, clutter-free headlines and product copy.' },
  { id: 'game', label: 'Game Designer', prompt: 'You help design tight 2D and 3D game loops, levels, and mobile controls.' },
];

interface ChatViewProps {
  engine: EngineMode;
  online: boolean;
  memory?: LocalAiMemoryState;
  onTeachNote?: (note: string) => void;
  onGenerateFromChat: (prompt: string, kind: ProjectKind) => void;
}

export function ChatView({ engine, online, memory, onTeachNote, onGenerateFromChat }: ChatViewProps) {
  const [roleId, setRoleId] = useState(ROLES[0].id);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Describe what you want to build or refine, or ask for a prompt idea.',
      timestamp: Date.now(),
    },
  ]);

  const role = ROLES.find((r) => r.id === roleId) || ROLES[0];

  const speak = (text: string) => {
    speakText(text);
  };

  const handleVoice = () => {
    const SR = getSpeechRecognitionCtor();
    if (!SR) return;
    const recog = new SR();
    recog.lang = 'en-US';
    recog.onresult = (event: any) => {
      const text = event.results?.[0]?.[0]?.transcript;
      if (text) setInput((prev) => (prev ? `${prev} ${text}` : text));
    };
    recog.onend = () => setListening(false);
    recog.onerror = () => setListening(false);
    setListening(true);
    recog.start();
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);

    try {
      if (engine === 'gemini' && online) {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: nextHistory.slice(-10).map((m) => ({ role: m.role, text: m.text })),
            systemInstruction: role.prompt,
            model: 'gemini-3.5-flash-lite',
          }),
        });
        const data = (await res.json()) as { reply?: string; error?: string; model?: string };
        if (res.ok && data.reply) {
          setMessages((prev) => [
            ...prev,
            { id: `a_${Date.now()}`, role: 'assistant', text: data.reply || '', timestamp: Date.now(), model: data.model },
          ]);
          setBusy(false);
          return;
        }
        setMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, role: 'assistant', text: data.error || 'Cloud unavailable. Using local assistant reply.', timestamp: Date.now() },
        ]);
      } else {
        const localReply = generateLocalBrainReply(trimmed, nextHistory, roleId, memory);
        if (localReply.taughtNote && onTeachNote) {
          onTeachNote(localReply.taughtNote);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: localReply.text,
            timestamp: Date.now(),
            model: localReply.model,
          },
        ]);
        if (localReply.shouldAutoCreate) {
          onGenerateFromChat(trimmed, localReply.suggestedKind);
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: 'Offline right now. Switch to Local engine to continue smoothly.', timestamp: Date.now() },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-190px)] min-h-[440px] max-w-3xl flex-col rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#161B20]">
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
        <h2 className="text-sm font-semibold">Studio Assistant</h2>
        <select
          aria-label="Assistant role"
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
          className="min-h-[36px] rounded-lg border border-neutral-200 bg-transparent px-2.5 text-xs dark:border-neutral-700"
        >
          {ROLES.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>
      </div>

      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto p-4">
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-blue-700 text-white dark:bg-blue-600'
                  : 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100'
              }`}
            >
              {m.text}
            </div>
            {m.role === 'assistant' && (
              <button
                type="button"
                aria-label="Read reply aloud"
                onClick={() => speak(m.text)}
                className="mt-1 inline-flex items-center gap-1 px-1 text-xs text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              >
                <Volume2 className="h-3 w-3" /> Listen
              </button>
            )}
          </div>
        ))}
        {busy && <p className="text-xs text-neutral-400">Thinking...</p>}
      </div>

      <form
        className="flex items-center gap-2 border-t border-neutral-100 p-3 dark:border-neutral-800"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
      >
        <button
          type="button"
          aria-label="Voice input"
          onClick={handleVoice}
          className={`min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center ${
            listening ? 'bg-red-600 text-white' : 'border border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <input
          type="text"
          aria-label="Chat message"
          placeholder="Ask or refine an idea..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="min-h-[44px] flex-1 rounded-lg border border-neutral-200 bg-transparent px-3 text-sm dark:border-neutral-700"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send message"
          className="min-h-[44px] min-w-[44px] rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 flex items-center justify-center"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
