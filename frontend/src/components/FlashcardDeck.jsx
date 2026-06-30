import { useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Loader2, Sparkles, RotateCw } from "lucide-react";
import { api } from "../lib/api";
import { toast } from "sonner";

function Card({ card, flipped, onFlip }) {
  return (
    <div className="w-full max-w-md aspect-[4/3] mx-auto perspective-1000">
      <motion.div
        className="relative w-full h-full transform-style-3d cursor-pointer"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 24 }}
        onClick={onFlip}
        data-testid="flashcard"
      >
        {/* Front */}
        <div className="absolute inset-0 backface-hidden bg-white border-2 border-black rounded-2xl shadow-neo flex flex-col justify-center items-center p-8 text-center">
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500 mb-3">
            Soru
          </span>
          <p className="font-heading text-2xl font-bold leading-tight">{card.front}</p>
          <span className="mt-6 text-xs text-zinc-500 flex items-center gap-1">
            <RotateCw className="w-3 h-3" /> Tıkla, çevir
          </span>
        </div>
        {/* Back */}
        <div
          className="absolute inset-0 backface-hidden bg-[#FFE600] border-2 border-black rounded-2xl shadow-neo flex flex-col justify-center items-center p-8 text-center"
          style={{ transform: "rotateY(180deg)" }}
        >
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] mb-3">Cevap</span>
          <p className="font-medium text-lg leading-snug">{card.back}</p>
        </div>
      </motion.div>
    </div>
  );
}

export default function FlashcardDeck({ libraryId }) {
  const [topic, setTopic] = useState("");
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(false);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [empty, setEmpty] = useState(false);

  const generate = async (e) => {
    e?.preventDefault();
    if (!topic.trim()) return;
    setLoading(true);
    setCards([]);
    setEmpty(false);
    try {
      const { data } = await api.post("/flashcards", {
        topic: topic.trim(),
        library_id: libraryId,
      });
      if (data.empty || !data.flashcards?.length) {
        setEmpty(true);
        toast.error("Kütüphanede bu konuyla ilgili bilgi bulunamadı");
      } else {
        setCards(data.flashcards);
        setIdx(0);
        setFlipped(false);
        // award XP for generating flashcards
        try {
          const r = await api.post("/me/xp", { kind: "flashcard_viewed" });
          (r.data.new_badges || []).forEach((b) =>
            toast.success(`🏆 Yeni rozet: ${b.label}`)
          );
        } catch {}
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Hata");
    } finally {
      setLoading(false);
    }
  };

  const card = cards[idx];

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <form onSubmit={generate} className="flex gap-2 mb-6" data-testid="flash-form">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Konu yaz (ör. fotosentez)"
          className="flex-1 border-2 border-black rounded-lg px-4 py-3 focus:outline-none focus:shadow-neo-sm"
          data-testid="flash-topic-input"
        />
        <button
          type="submit"
          disabled={loading || !topic.trim()}
          className="bg-[#FFE600] border-2 border-black rounded-lg px-4 py-3 font-bold shadow-neo hover-press disabled:opacity-60 flex items-center gap-1"
          data-testid="flash-generate-button"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Üret
        </button>
      </form>

      {empty && (
        <div className="bg-white border-2 border-black rounded-2xl p-6 text-center shadow-neo-sm">
          <p className="font-bold">Bu konuda kütüphanede bilgi bulamadım.</p>
          <p className="text-sm text-zinc-600 mt-1">Başka bir konu dene veya öğretmeninle iletişime geç.</p>
        </div>
      )}

      {card && (
        <div className="space-y-4">
          <Card card={card} flipped={flipped} onFlip={() => setFlipped(!flipped)} />
          <div className="flex items-center justify-between max-w-md mx-auto">
            <button
              onClick={() => {
                setFlipped(false);
                setIdx(Math.max(0, idx - 1));
              }}
              disabled={idx === 0}
              className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm disabled:opacity-40"
              data-testid="flash-prev"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-sm" data-testid="flash-counter">
              {idx + 1} / {cards.length}
            </span>
            <button
              onClick={() => {
                setFlipped(false);
                setIdx(Math.min(cards.length - 1, idx + 1));
              }}
              disabled={idx === cards.length - 1}
              className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm disabled:opacity-40"
              data-testid="flash-next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
