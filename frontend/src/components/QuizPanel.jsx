import { useState } from "react";
import { Loader2, Sparkles, Check, X, CircleCheck, CircleAlert } from "lucide-react";
import { api } from "../lib/api";
import { toast } from "sonner";

function McqQuestion({ q, idx, onAnswered }) {
  const [picked, setPicked] = useState(null);
  const [graded, setGraded] = useState(null);

  const submit = async () => {
    if (!picked) return;
    const a = String(q.answer || "").trim().toLowerCase();
    const p = String(picked).trim().toLowerCase();
    const correct = p === a || p.includes(a) || a.includes(p);
    setGraded({ correct, score: correct ? 100 : 0, feedback: correct ? "Doğru!" : `Doğru cevap: ${q.answer}` });
    onAnswered(correct);
    try {
      const r = await api.post("/me/xp", {
        kind: correct ? "quiz_correct" : "quiz_wrong",
      });
      (r.data.new_badges || []).forEach((b) =>
        toast.success(`🏆 Yeni rozet: ${b.label}`)
      );
    } catch {}
  };

  return (
    <div className="bg-white border-2 border-black rounded-2xl p-5 shadow-neo space-y-3" data-testid={`mcq-${idx}`}>
      <div className="flex items-start gap-2">
        <span className="bg-[#FFE600] border-2 border-black rounded px-2 py-0.5 text-xs font-bold">
          {idx + 1}
        </span>
        <p className="font-bold flex-1">{q.question}</p>
      </div>
      <div className="space-y-2">
        {(q.options || []).map((opt, i) => {
          const isPicked = picked === opt;
          const a = String(q.answer || "").trim().toLowerCase();
          const o = String(opt).trim().toLowerCase();
          const isCorrect = graded && (o === a || o.includes(a) || a.includes(o));
          const wrong = graded && isPicked && !isCorrect;
          return (
            <button
              key={i}
              type="button"
              onClick={() => !graded && setPicked(opt)}
              disabled={!!graded}
              className={`w-full text-left border-2 border-black rounded-lg px-3 py-2 font-medium transition-all ${
                graded
                  ? isCorrect
                    ? "bg-[#A7F3D0]"
                    : wrong
                    ? "bg-red-200"
                    : "bg-white opacity-70"
                  : isPicked
                  ? "bg-[#FFE600] shadow-neo-sm"
                  : "bg-white hover:bg-zinc-50"
              }`}
              data-testid={`mcq-${idx}-option-${i}`}
            >
              {opt}
              {graded && isCorrect && <Check className="w-4 h-4 inline ml-2" />}
              {graded && wrong && <X className="w-4 h-4 inline ml-2" />}
            </button>
          );
        })}
      </div>
      {!graded ? (
        <button
          onClick={submit}
          disabled={!picked}
          className="bg-black text-white border-2 border-black rounded-lg px-4 py-2 font-bold shadow-neo-sm hover-press disabled:opacity-60"
          data-testid={`mcq-${idx}-submit`}
        >
          Cevapla
        </button>
      ) : (
        <p className={`text-sm font-bold ${graded.correct ? "text-emerald-700" : "text-red-700"}`}>
          {graded.feedback}
        </p>
      )}
    </div>
  );
}

function OpenQuestion({ q, idx, onAnswered }) {
  const [text, setText] = useState("");
  const [grading, setGrading] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async () => {
    if (!text.trim()) return;
    setGrading(true);
    try {
      const { data } = await api.post("/quiz/grade", {
        question: q,
        student_answer: text,
      });
      setResult(data);
      onAnswered(data.correct);
      try {
        const r = await api.post("/me/xp", {
          kind: data.correct ? "quiz_correct" : "quiz_wrong",
        });
        (r.data.new_badges || []).forEach((b) =>
          toast.success(`🏆 Yeni rozet: ${b.label}`)
        );
      } catch {}
    } catch (err) {
      toast.error("Değerlendirme başarısız");
    } finally {
      setGrading(false);
    }
  };

  return (
    <div className="bg-white border-2 border-black rounded-2xl p-5 shadow-neo space-y-3" data-testid={`open-${idx}`}>
      <div className="flex items-start gap-2">
        <span className="bg-[#7DD3FC] border-2 border-black rounded px-2 py-0.5 text-xs font-bold">
          {idx + 1}
        </span>
        <p className="font-bold flex-1">{q.question}</p>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={!!result}
        rows={3}
        placeholder="Cevabını buraya yaz..."
        className="w-full border-2 border-black rounded-lg p-3 focus:outline-none focus:shadow-neo-sm resize-none"
        data-testid={`open-${idx}-input`}
      />
      {!result ? (
        <button
          onClick={submit}
          disabled={grading || !text.trim()}
          className="bg-black text-white border-2 border-black rounded-lg px-4 py-2 font-bold shadow-neo-sm hover-press disabled:opacity-60 flex items-center gap-1"
          data-testid={`open-${idx}-submit`}
        >
          {grading ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Değerlendir
        </button>
      ) : (
        <div
          className={`border-2 border-black rounded-lg p-3 ${
            result.correct ? "bg-[#A7F3D0]" : "bg-yellow-100"
          }`}
        >
          <p className="font-bold flex items-center gap-1">
            {result.correct ? (
              <CircleCheck className="w-4 h-4" />
            ) : (
              <CircleAlert className="w-4 h-4" />
            )}
            Puan: {result.score} / 100
          </p>
          <p className="text-sm mt-1">{result.feedback}</p>
          <p className="text-xs mt-2 font-bold uppercase tracking-wider text-zinc-700">
            Beklenen cevap:
          </p>
          <p className="text-xs text-zinc-800">{q.answer}</p>
        </div>
      )}
    </div>
  );
}

export default function QuizPanel({ libraryId }) {
  const [topic, setTopic] = useState("");
  const [loading, setLoading] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const [correctCount, setCorrectCount] = useState(0);

  const generate = async (e) => {
    e?.preventDefault();
    if (!topic.trim()) return;
    setLoading(true);
    setQuiz(null);
    setCorrectCount(0);
    try {
      const { data } = await api.post("/quiz", {
        topic: topic.trim(),
        library_id: libraryId,
      });
      if (data.empty || !data.questions?.length) {
        toast.error("Kütüphanede bu konuyla ilgili bilgi bulunamadı");
      } else {
        setQuiz(data);
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Hata");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto pb-12 overflow-y-auto h-[calc(100vh-145px)]">
      <form onSubmit={generate} className="flex gap-2 mb-6" data-testid="quiz-form">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Konu (ör. hücre zarı)"
          className="flex-1 border-2 border-black rounded-lg px-4 py-3 focus:outline-none focus:shadow-neo-sm"
          data-testid="quiz-topic-input"
        />
        <button
          type="submit"
          disabled={loading || !topic.trim()}
          className="bg-[#FFE600] border-2 border-black rounded-lg px-4 py-3 font-bold shadow-neo hover-press disabled:opacity-60 flex items-center gap-1"
          data-testid="quiz-generate-button"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Quiz Üret
        </button>
      </form>

      {quiz && (
        <div className="space-y-4">
          <div className="bg-[#A7F3D0] border-2 border-black rounded-xl px-4 py-2 font-bold text-sm" data-testid="quiz-score">
            Doğru: {correctCount} / {quiz.questions.length}
          </div>
          {quiz.questions.map((q, i) =>
            q.type === "mcq" ? (
              <McqQuestion key={i} q={q} idx={i} onAnswered={(ok) => ok && setCorrectCount((c) => c + 1)} />
            ) : (
              <OpenQuestion key={i} q={q} idx={i} onAnswered={(ok) => ok && setCorrectCount((c) => c + 1)} />
            )
          )}
        </div>
      )}
    </div>
  );
}
