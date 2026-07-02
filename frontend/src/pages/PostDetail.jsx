import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Heart, MessageCircle, HelpCircle, Send, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";
import Sidebar from "../components/Sidebar";
import AuthImage from "../components/AuthImage";
import LexicalEditor from "../components/LexicalEditor";

export default function PostDetail() {
  const { postId } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [editorState, setEditorState] = useState({ json: null, text: "" });
  const [resetKey, setResetKey] = useState(0);
  const [posting, setPosting] = useState(false);

  const load = async () => {
    try {
      const r = await api.get(`/feed/posts/${postId}`);
      setData(r.data);
    } catch (err) {
      toast.error("Gönderi bulunamadı");
      nav("/feed");
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [postId]);

  if (!data) {
    return (
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin" />
        </main>
      </div>
    );
  }
  const { post, comments } = data;

  const like = async () => {
    const { data: res } = await api.post(`/feed/posts/${post.id}/like`);
    setData({
      ...data,
      post: {
        ...post,
        liked_by_me: res.action === "liked",
        like_count: res.like_count,
      },
    });
  };

  const submitComment = async () => {
    const text = editorState.text?.trim();
    if (!text) return;
    setPosting(true);
    try {
      const { data: c } = await api.post(`/feed/posts/${post.id}/comments`, {
        content_text: text,
        content_json: editorState.json || {},
      });
      setData({
        ...data,
        comments: [...comments, c],
        post: { ...post, comment_count: (post.comment_count || 0) + 1 },
      });
      setEditorState({ json: null, text: "" });
      setResetKey((k) => k + 1);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Yorum gönderilemedi");
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="max-w-2xl mx-auto p-4 md:p-8 space-y-6">
        <button
          onClick={() => nav(-1)}
          className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm font-bold text-sm inline-flex items-center gap-1"
          data-testid="back-button"
        >
          <ArrowLeft className="w-4 h-4" /> Geri
        </button>

        {/* Post */}
        <article className="bg-white border-2 border-black rounded-2xl p-5 shadow-neo space-y-3" data-testid="post-detail">
          <div className="flex items-center gap-3">
            <AuthImage
              fileId={post.author_avatar_file_id}
              alt=""
              className="w-12 h-12 rounded-xl border-2 border-black object-cover"
              fallback={
                <div className="w-12 h-12 rounded-xl border-2 border-black bg-[#FFE600] flex items-center justify-center font-bold text-lg">
                  {post.author_name?.[0] || "?"}
                </div>
              }
            />
            <div>
              <p className="font-bold">{post.author_name}</p>
              <p className="text-xs text-zinc-600">
                {new Date(post.created_at).toLocaleString("tr-TR")}
                {post.is_question && (
                  <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-[#7DD3FC] border border-black px-1.5 py-0.5 rounded">
                    <HelpCircle className="w-3 h-3" /> Soru
                  </span>
                )}
              </p>
            </div>
          </div>
          <p className="whitespace-pre-wrap text-zinc-900">{post.content_text}</p>
          <div className="flex items-center gap-4 pt-2 border-t-2 border-zinc-100">
            <button
              onClick={like}
              className={`inline-flex items-center gap-1 font-bold ${
                post.liked_by_me ? "text-red-600" : "text-zinc-700 hover:text-black"
              }`}
              data-testid="like-button"
            >
              <Heart className={`w-4 h-4 ${post.liked_by_me ? "fill-current" : ""}`} />
              {post.like_count}
            </button>
            <span className="inline-flex items-center gap-1 text-sm text-zinc-700">
              <MessageCircle className="w-4 h-4" /> {post.comment_count} yorum
            </span>
          </div>
        </article>

        {/* Comments */}
        <section>
          <h3 className="font-heading font-black text-xl mb-3">Yorumlar</h3>
          <div className="space-y-3" data-testid="comment-list">
            {comments.map((c) => (
              <div
                key={c.id}
                className="bg-white border-2 border-black rounded-xl p-3 shadow-neo-sm flex gap-3"
                data-testid={`comment-${c.id}`}
              >
                <AuthImage
                  fileId={c.author_avatar_file_id}
                  alt=""
                  className="w-9 h-9 rounded-lg border-2 border-black object-cover shrink-0"
                  fallback={
                    <div className="w-9 h-9 rounded-lg border-2 border-black bg-[#A7F3D0] flex items-center justify-center font-bold text-sm">
                      {c.author_name?.[0] || "?"}
                    </div>
                  }
                />
                <div className="min-w-0">
                  <p className="text-sm">
                    <span className="font-bold">{c.author_name}</span>
                    <span className="text-xs text-zinc-500 ml-2">
                      {new Date(c.created_at).toLocaleString("tr-TR")}
                    </span>
                  </p>
                  <p className="text-sm whitespace-pre-wrap mt-1">{c.content_text}</p>
                </div>
              </div>
            ))}
            {comments.length === 0 && (
              <p className="text-sm text-zinc-500">Henüz yorum yok — ilk sen yaz!</p>
            )}
          </div>

          <div className="mt-4 space-y-2">
            <LexicalEditor
              resetKey={resetKey}
              onChange={setEditorState}
              placeholder="Yorumunu yaz..."
            />
            <button
              onClick={submitComment}
              disabled={posting || !editorState.text?.trim()}
              className="bg-[#FFE600] border-2 border-black rounded-lg px-4 py-2 font-bold shadow-neo-sm hover-press disabled:opacity-60 flex items-center gap-1"
              data-testid="comment-submit"
            >
              {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Gönder
            </button>
          </div>
        </section>
        </div>
      </main>
    </div>
  );
}
