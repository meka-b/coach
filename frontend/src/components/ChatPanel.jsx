import { useState } from "react";
import { Send, Loader2, Bot, User } from "lucide-react";
import MarkdownText from "./MarkdownText";
import VoiceRecorder from "./VoiceRecorder";
import TTSButton from "./TTSButton";

function CitationChip({ source }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1 bg-[#7DD3FC] border-2 border-black px-2 py-0.5 ml-1 rounded text-xs font-bold cursor-pointer hover:bg-white shadow-neo-sm hover-press transition-all"
        data-testid="citation-chip"
      >
        {source.document_name} · parça {source.chunk_index + 1}
      </button>
      {open && (
        <span className="absolute z-30 top-full left-0 mt-1 w-72 bg-white border-2 border-black rounded-lg p-3 shadow-neo text-xs font-normal text-zinc-800 normal-case">
          <span className="block font-bold mb-1">
            {source.document_name} · parça {source.chunk_index + 1}
          </span>
          <span className="block whitespace-pre-wrap line-clamp-6">
            {source.snippet}...
          </span>
        </span>
      )}
    </span>
  );
}

function MessageBubble({ msg }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div className="w-9 h-9 shrink-0 bg-[#A7F3D0] border-2 border-black rounded-lg flex items-center justify-center">
          <Bot className="w-4 h-4" />
        </div>
      )}
      <div className="max-w-[78%]">
        <div
          className={`border-2 border-black p-4 shadow-neo ${
            isUser
              ? "bg-white rounded-2xl rounded-tr-sm whitespace-pre-wrap"
              : "bg-[#A7F3D0] rounded-2xl rounded-tl-sm"
          }`}
          data-testid={isUser ? "user-message" : "assistant-message"}
        >
          {isUser ? msg.content : <MarkdownText>{msg.content}</MarkdownText>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {msg.sources && msg.sources.length > 0 && (
            <>
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600">
                Kaynaklar:
              </span>
              {msg.sources.map((s, i) => (
                <CitationChip key={i} source={s} />
              ))}
            </>
          )}
          {!isUser && msg.content && <TTSButton text={msg.content} />}
        </div>
      </div>
      {isUser && (
        <div className="w-9 h-9 shrink-0 bg-[#FFE600] border-2 border-black rounded-lg flex items-center justify-center">
          <User className="w-4 h-4" />
        </div>
      )}
    </div>
  );
}

export default function ChatPanel({
  messages,
  scrollRef,
  input,
  setInput,
  sending,
  sendMessage,
}) {
  const onTranscript = (text) => setInput((prev) => (prev ? `${prev} ${text}` : text));

  return (
    <div className="h-[calc(100vh-145px)] flex flex-col">
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-4"
        data-testid="chat-messages"
      >
        {messages.length === 0 && (
          <div className="text-center py-16 text-zinc-500">
            <Bot className="w-10 h-10 mx-auto mb-2 opacity-50" />
            <p className="text-sm">Sohbete başlamak için bir soru yaz veya mikrofona bas</p>
          </div>
        )}
        {messages.map((m) => (
          <MessageBubble key={m.id} msg={m} />
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-sm text-zinc-600 px-12">
            <Loader2 className="w-4 h-4 animate-spin" /> Düşünüyor...
          </div>
        )}
      </div>

      <form
        onSubmit={sendMessage}
        className="border-t-2 border-black bg-white p-3 sm:p-4 pr-3 sm:pr-44 flex gap-2"
        data-testid="chat-form"
      >
        <VoiceRecorder onTranscript={onTranscript} disabled={sending} />
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Sorunu yaz veya mikrofona bas..."
          className="flex-1 border-2 border-black rounded-lg px-4 py-3 focus:outline-none focus:shadow-neo-sm"
          data-testid="chat-input"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="bg-[#FFE600] border-2 border-black rounded-lg px-4 sm:px-5 py-3 font-bold shadow-neo hover-press disabled:opacity-60 flex items-center gap-1"
          data-testid="chat-send-button"
        >
          {sending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">Gönder</span>
        </button>
      </form>
    </div>
  );
}
