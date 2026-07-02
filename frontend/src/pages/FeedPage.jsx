import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Heart,
  MessageCircle,
  HelpCircle,
  Trash2,
  Send,
  Filter,
  Loader2,
  MessagesSquare,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";
import Sidebar from "../components/Sidebar";
import AuthImage from "../components/AuthImage";
import LexicalEditor from "../components/LexicalEditor";
import ConfirmButton from "../components/ConfirmButton";

function PostCard({ p, onLike, onDelete, currentUserId }) {
  const isMine = p.author_id === currentUserId;
  return (
    <div
      className="bg-white border-2 border-black rounded-2xl p-4 shadow-neo space-y-3"
      data-testid={`post-${p.id}`}
    >
      <div className="flex items-start gap-3">
        <AuthImage
          fileId={p.author_avatar_file_id}
          alt=""
          className="w-10 h-10 rounded-lg border-2 border-black object-cover shrink-0"
          fallback={
            <div className="w-10 h-10 rounded-lg border-2 border-black bg-[#FFE600] flex items-center justify-center font-bold">
              {p.author_name?.[0] || "?"}
            </div>
          }
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center flex-wrap gap-2">
            <p className="font-bold text-sm">{p.author_name}</p>
            <span
              className={`text-[10px] font-bold uppercase tracking-wider border border-black px-1.5 py-0.5 rounded ${
                p.author_role === "teacher" ? "bg-[#A7F3D0]" : "bg-zinc-100"
              }`}
            >
              {p.author_role === "teacher" ? "Öğretmen" : "Öğrenci"}
            </span>
            {p.is_question && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-[#7DD3FC] border border-black px-1.5 py-0.5 rounded">
                <HelpCircle className="w-3 h-3" /> Soru
              </span>
            )}
            <span className="text-xs text-zinc-500">
              · {new Date(p.created_at).toLocaleString("tr-TR")}
            </span>
          </div>
        </div>
        {isMine && (
          <ConfirmButton
            title="Gönderiyi sil?"
            description="Bu gönderi ve yorumları kalıcı olarak silinecek."
            confirmLabel="Sil"
            onConfirm={() => onDelete(p)}
            className="border-2 border-black rounded p-1.5 bg-white hover-press shadow-neo-sm"
            testId={`delete-post-${p.id}`}
            confirmTestId={`confirm-delete-post-${p.id}`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </ConfirmButton>
        )}
      </div>
      <Link to={`/feed/${p.id}`} className="block" data-testid={`post-link-${p.id}`}>
        <p className="text-sm whitespace-pre-wrap line-clamp-6">{p.content_text}</p>
      </Link>
      <div className="flex items-center gap-3 pt-2 border-t-2 border-zinc-100">
        <button
          onClick={() => onLike(p)}
          className={`inline-flex items-center gap-1 text-sm font-bold transition-all ${
            p.liked_by_me ? "text-red-600" : "text-zinc-700 hover:text-black"
          }`}
          data-testid={`like-${p.id}`}
        >
          <Heart className={`w-4 h-4 ${p.liked_by_me ? "fill-current" : ""}`} />
          {p.like_count}
        </button>
        <Link
          to={`/feed/${p.id}`}
          className="inline-flex items-center gap-1 text-sm font-bold text-zinc-700 hover:text-black"
          data-testid={`comments-link-${p.id}`}
        >
          <MessageCircle className="w-4 h-4" /> {p.comment_count}
        </Link>
      </div>
    </div>
  );
}

export default function FeedPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editorState, setEditorState] = useState({ json: null, text: "" });
  const [isQuestion, setIsQuestion] = useState(false);
  const [filterQuestion, setFilterQuestion] = useState(false);
  const [posting, setPosting] = useState(false);
  const [resetKey, setResetKey] = useState(0);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/feed/posts", {
        params: { only_questions: filterQuestion },
      });
      setPosts(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [filterQuestion]);

  const submit = async () => {
    const text = editorState.text?.trim();
    if (!text) {
      toast.error("Boş gönderi gönderilemez");
      return;
    }
    setPosting(true);
    try {
      const { data } = await api.post("/feed/posts", {
        content_json: editorState.json || {},
        content_text: text,
        is_question: isQuestion,
      });
      setPosts([{ ...data, liked_by_me: false, like_count: 0, comment_count: 0 }, ...posts]);
      setIsQuestion(false);
      setEditorState({ json: null, text: "" });
      setResetKey((k) => k + 1);
      toast.success(isQuestion ? "Sorun gönderildi" : "Gönderi paylaşıldı");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gönderim başarısız");
    } finally {
      setPosting(false);
    }
  };

  const like = async (p) => {
    try {
      const { data } = await api.post(`/feed/posts/${p.id}/like`);
      setPosts((prev) =>
        prev.map((x) =>
          x.id === p.id
            ? { ...x, liked_by_me: data.action === "liked", like_count: data.like_count }
            : x
        )
      );
    } catch {}
  };

  const remove = async (p) => {
    await api.delete(`/feed/posts/${p.id}`);
    setPosts((prev) => prev.filter((x) => x.id !== p.id));
    toast.success("Silindi");
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-6">
          <h1 className="font-heading text-3xl sm:text-4xl font-black flex items-center gap-3">
            <MessagesSquare className="w-8 h-8" /> Topluluk
          </h1>

        {/* Composer */}
        <div className="space-y-3 bg-zinc-50 border-2 border-black rounded-2xl p-4 shadow-neo">
          <LexicalEditor
            resetKey={resetKey}
            onChange={setEditorState}
            placeholder={isQuestion ? "Topluluğa bir soru sor..." : "Topluluğa bir şey paylaş..."}
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isQuestion}
                onChange={(e) => setIsQuestion(e.target.checked)}
                className="w-4 h-4 border-2 border-black"
                data-testid="post-is-question"
              />
              <span className="text-sm font-bold flex items-center gap-1">
                <HelpCircle className="w-4 h-4" /> Soru olarak işaretle
              </span>
            </label>
            <button
              onClick={submit}
              disabled={posting || !editorState.text?.trim()}
              className="bg-[#FFE600] border-2 border-black rounded-lg px-5 py-2.5 font-bold shadow-neo hover-press disabled:opacity-60 flex items-center gap-1"
              data-testid="post-submit"
            >
              {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Paylaş
            </button>
          </div>
        </div>

        {/* Filter */}
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4" />
          <button
            onClick={() => setFilterQuestion(false)}
            className={`px-3 py-1.5 border-2 border-black rounded-lg text-sm font-bold transition-all ${
              !filterQuestion ? "bg-[#FFE600] shadow-neo-sm" : "bg-white"
            }`}
            data-testid="filter-all"
          >
            Tümü
          </button>
          <button
            onClick={() => setFilterQuestion(true)}
            className={`px-3 py-1.5 border-2 border-black rounded-lg text-sm font-bold transition-all ${
              filterQuestion ? "bg-[#7DD3FC] shadow-neo-sm" : "bg-white"
            }`}
            data-testid="filter-questions"
          >
            Sorular
          </button>
        </div>

        {/* Feed */}
        <div className="space-y-3" data-testid="post-list">
          {loading && <Loader2 className="w-5 h-5 animate-spin mx-auto" />}
          {!loading && posts.length === 0 && (
            <p className="text-sm text-zinc-500 text-center py-8">
              Henüz gönderi yok. İlk paylaşımı sen yap!
            </p>
          )}
          {posts.map((p) => (
            <PostCard
              key={p.id}
              p={p}
              onLike={like}
              onDelete={remove}
              currentUserId={user?.id}
            />
          ))}
        </div>
        </div>
      </main>
    </div>
  );
}
