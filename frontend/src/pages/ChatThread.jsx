import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { ArrowLeft, Send, MessageSquare, Layers, ClipboardList, FileText, Loader2, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { toast } from "sonner";
import ChatPanel from "../components/ChatPanel";
import FlashcardDeck from "../components/FlashcardDeck";
import QuizPanel from "../components/QuizPanel";
import SummaryPanel from "../components/SummaryPanel";
import ThemeToggle from "../components/ThemeToggle";

const MODES = [
  { key: "chat", label: "Sohbet", icon: MessageSquare },
  { key: "flash", label: "Bilgi Kartı", icon: Layers },
  { key: "quiz", label: "Quiz", icon: ClipboardList },
  { key: "summary", label: "Özet", icon: FileText },
];

export default function ChatThread() {
  const { threadId } = useParams();
  const nav = useNavigate();
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState("chat");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    api
      .get(`/threads/${threadId}`)
      .then((r) => {
        setThread(r.data.thread);
        setMessages(r.data.messages);
      })
      .catch(() => {
        toast.error("Sohbet bulunamadı");
        nav("/student");
      });
  }, [threadId, nav]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  const sendMessage = async (e) => {
    e?.preventDefault();
    if (!input.trim() || sending) return;
    const q = input.trim();
    setInput("");
    setSending(true);
    // optimistic
    setMessages((m) => [
      ...m,
      {
        id: `tmp-${Date.now()}`,
        role: "user",
        content: q,
        sources: [],
        created_at: new Date().toISOString(),
      },
    ]);
    try {
      const { data } = await api.post(`/threads/${threadId}/messages`, {
        question: q,
      });
      setMessages((m) => {
        // replace optimistic tmp with real, then add assistant
        const filtered = m.filter((x) => !String(x.id).startsWith("tmp-"));
        return [...filtered, data.user_message, data.assistant_message];
      });
      // award XP for asking a question
      try {
        const xpRes = await api.post("/me/xp", { kind: "chat_question" });
        (xpRes.data.new_badges || []).forEach((b) =>
          toast.success(`🏆 Yeni rozet: ${b.label}`)
        );
      } catch {}
    } catch (err) {
      toast.error(err.response?.data?.detail || "Mesaj gönderilemedi");
      setMessages((m) => m.filter((x) => !String(x.id).startsWith("tmp-")));
      setInput(q);
    } finally {
      setSending(false);
    }
  };

  if (!thread) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
      {/* Top bar */}
      <header className="bg-white border-b-2 border-black px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/student"
            className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm"
            data-testid="back-button"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-heading font-black text-base sm:text-lg truncate">{thread.title}</h1>
            <p className="text-xs text-zinc-600 truncate">
              <Sparkles className="w-3 h-3 inline" /> RAG aktif · kaynaklı cevap
            </p>
          </div>
        </div>
        <ThemeToggle />
      </header>

      {/* Mode tabs */}
      <div className="border-b-2 border-black bg-white px-4 sm:px-6 py-3">
        <div
          className="flex gap-2 bg-zinc-100 border-2 border-black rounded-xl p-1.5 overflow-x-auto shadow-neo-sm"
          data-testid="mode-tabs"
        >
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.key;
            return (
              <button
                key={m.key}
                onClick={() => setMode(m.key)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold whitespace-nowrap transition-all ${
                  active
                    ? "bg-[#FFE600] border-2 border-black shadow-neo-sm"
                    : "text-zinc-700 hover:text-black border-2 border-transparent"
                }`}
                data-testid={`mode-tab-${m.key}`}
              >
                <Icon className="w-4 h-4" /> {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <main className="flex-1 overflow-hidden">
        {mode === "chat" && (
          <ChatPanel
            messages={messages}
            scrollRef={scrollRef}
            input={input}
            setInput={setInput}
            sending={sending}
            sendMessage={sendMessage}
          />
        )}
        {mode === "flash" && <FlashcardDeck libraryId={thread.library_id} />}
        {mode === "quiz" && <QuizPanel libraryId={thread.library_id} />}
        {mode === "summary" && <SummaryPanel libraryId={thread.library_id} />}
      </main>
    </div>
  );
}
