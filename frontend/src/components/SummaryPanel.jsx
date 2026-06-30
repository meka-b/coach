import { useState } from "react";
import { Loader2, Sparkles, BookOpen, ListOrdered } from "lucide-react";
import { api } from "../lib/api";
import { toast } from "sonner";

export default function SummaryPanel({ libraryId }) {
  const [topic, setTopic] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);

  const generate = async (e) => {
    e?.preventDefault();
    if (!topic.trim()) return;
    setLoading(true);
    setData(null);
    try {
      const { data: res } = await api.post("/summary", {
        topic: topic.trim(),
        library_id: libraryId,
      });
      if (res.empty) {
        toast.error("Kütüphanede bu konuyla ilgili bilgi bulunamadı");
      } else {
        setData(res);
        if (res.xp?.new_badges?.length) {
          res.xp.new_badges.forEach((b) =>
            toast.success(`🏆 Yeni rozet: ${b.label}`)
          );
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Hata");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto pb-12 overflow-y-auto h-[calc(100vh-145px)]">
      <form onSubmit={generate} className="flex gap-2 mb-6" data-testid="summary-form">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Konu (ör. fotosentezin evreleri)"
          className="flex-1 border-2 border-black rounded-lg px-4 py-3 focus:outline-none focus:shadow-neo-sm"
          data-testid="summary-topic-input"
        />
        <button
          type="submit"
          disabled={loading || !topic.trim()}
          className="bg-[#FFE600] border-2 border-black rounded-lg px-4 py-3 font-bold shadow-neo hover-press disabled:opacity-60 flex items-center gap-1"
          data-testid="summary-generate-button"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Özet Üret
        </button>
      </form>

      {data && (
        <div className="space-y-6">
          <section className="bg-white border-2 border-black rounded-2xl p-5 shadow-neo">
            <h3 className="font-heading font-black text-xl flex items-center gap-2 mb-4">
              <ListOrdered className="w-5 h-5" /> Madde Madde Özet
            </h3>
            <ul className="space-y-2.5" data-testid="summary-points">
              {data.summary_points.map((pt, i) => (
                <li key={i} className="flex gap-3 items-start">
                  <span className="shrink-0 bg-[#FFE600] border-2 border-black rounded-md w-6 h-6 flex items-center justify-center text-xs font-bold">
                    {i + 1}
                  </span>
                  <span className="text-zinc-900">{pt}</span>
                </li>
              ))}
            </ul>
          </section>

          {data.key_concepts?.length > 0 && (
            <section className="bg-[#A7F3D0] border-2 border-black rounded-2xl p-5 shadow-neo">
              <h3 className="font-heading font-black text-xl flex items-center gap-2 mb-4">
                <BookOpen className="w-5 h-5" /> Ana Kavramlar
              </h3>
              <div className="grid sm:grid-cols-2 gap-3" data-testid="key-concepts">
                {data.key_concepts.map((kc, i) => (
                  <div key={i} className="bg-white border-2 border-black rounded-lg p-3 shadow-neo-sm">
                    <p className="font-bold text-sm">{kc.term}</p>
                    <p className="text-xs text-zinc-700 mt-1">{kc.definition}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
