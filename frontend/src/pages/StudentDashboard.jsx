import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  LogOut,
  Plus,
  MessageSquare,
  GraduationCap,
  Trash2,
  BookOpen,
  Flame,
  Zap,
  Users,
  User,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";
import ConfirmButton from "../components/ConfirmButton";
import ThemeToggle from "../components/ThemeToggle";

export default function StudentDashboard() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [libraries, setLibraries] = useState([]);
  const [threads, setThreads] = useState([]);
  const [stats, setStats] = useState(null);
  const [activeLib, setActiveLib] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);

  const loadAll = async () => {
    const [libs, ths, st] = await Promise.all([
      api.get("/libraries"),
      api.get("/threads"),
      api.get("/me/stats"),
    ]);
    setLibraries(libs.data);
    if (libs.data.length && !activeLib) setActiveLib(libs.data[0].id);
    setThreads(ths.data);
    setStats(st.data);
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line
  }, []);

  const createThread = async (e) => {
    e.preventDefault();
    if (!newTitle.trim() || !activeLib) return;
    setCreating(true);
    try {
      const { data } = await api.post("/threads", {
        title: newTitle.trim(),
        library_id: activeLib,
      });
      setThreads([data, ...threads]);
      setNewTitle("");
      nav(`/chat/${data.id}`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Sohbet oluşturulamadı");
    } finally {
      setCreating(false);
    }
  };

  const deleteThread = async (t) => {
    await api.delete(`/threads/${t.id}`);
    setThreads((prev) => prev.filter((x) => x.id !== t.id));
    toast.success("Sohbet silindi");
  };

  const joinClass = async (e) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoining(true);
    try {
      const { data } = await api.post("/classes/join", {
        invite_code: joinCode.trim().toUpperCase(),
      });
      if (data.already_member) {
        toast.info(`Zaten "${data.class.name}" sınıfındasın`);
      } else {
        toast.success(`"${data.class.name}" sınıfına katıldın!`);
      }
      setJoinCode("");
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Katılım başarısız");
    } finally {
      setJoining(false);
    }
  };

  const libById = (id) => libraries.find((l) => l.id === id);

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b-2 border-black px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-[#FFE600] border-2 border-black rounded-lg flex items-center justify-center">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-heading font-black text-lg leading-none">Eğitim Koçu</h1>
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-600">Öğrenci Paneli</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {stats && (
            <Link
              to="/profile"
              className="hidden md:flex items-center gap-2 border-2 border-black rounded-lg px-3 py-2 bg-[#FFE600] hover-press shadow-neo-sm font-bold text-sm"
              data-testid="profile-chip"
            >
              <Zap className="w-4 h-4" /> {stats.stats.xp} XP
              <span className="text-zinc-700">·</span>
              <Flame className="w-4 h-4" /> {stats.stats.streak_days}
              <span className="text-zinc-700">·</span>
              Lv {stats.level.level}
            </Link>
          )}
          <Link
            to="/profile"
            className="border-2 border-black rounded-lg px-3 py-2 bg-white hover-press shadow-neo-sm font-bold text-sm flex items-center gap-1 md:hidden"
            data-testid="profile-link"
          >
            <User className="w-4 h-4" />
          </Link>
          <ThemeToggle />
          <button
            onClick={logout}
            className="border-2 border-black rounded-lg px-3 py-2 bg-white hover-press shadow-neo-sm font-bold text-sm flex items-center gap-1"
            data-testid="logout-button"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 md:p-10">
        <div className="mb-8">
          <h2 className="font-heading text-3xl sm:text-4xl font-black mb-2">
            Merhaba, {user?.full_name?.split(" ")[0]} 👋
          </h2>
          <p className="text-zinc-700">Yeni bir sohbet başlat veya geçmiş sohbetlerine devam et.</p>
        </div>

        {/* Join class */}
        <form
          onSubmit={joinClass}
          className="bg-[#7DD3FC] border-2 border-black rounded-2xl p-4 shadow-neo mb-6 flex items-center gap-2 flex-wrap"
          data-testid="join-class-form"
        >
          <Users className="w-5 h-5 shrink-0" />
          <span className="font-bold text-sm">Sınıf kodu:</span>
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="ABC123"
            maxLength={6}
            className="border-2 border-black rounded-lg px-3 py-1.5 bg-white font-mono uppercase tracking-wider focus:outline-none focus:shadow-neo-sm flex-1 min-w-[120px]"
            data-testid="join-code-input"
          />
          <button
            disabled={joining || !joinCode.trim()}
            className="bg-black text-white border-2 border-black rounded-lg px-4 py-1.5 font-bold text-sm shadow-neo-sm hover-press disabled:opacity-60"
            data-testid="join-class-button"
          >
            Katıl
          </button>
        </form>

        {/* Create new */}
        <div className="bg-white border-2 border-black rounded-2xl p-6 shadow-neo mb-8">
          <h3 className="font-heading text-xl font-bold mb-4 flex items-center gap-2">
            <Plus className="w-5 h-5" /> Yeni Sohbet
          </h3>
          {libraries.length === 0 ? (
            <div className="text-center py-6">
              <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm text-zinc-600">
                Henüz sana açık bir kütüphane yok. Öğretmeninden bir sınıf kodu iste veya bekle.
              </p>
            </div>
          ) : (
            <form onSubmit={createThread} className="space-y-3" data-testid="new-thread-form">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                  Kütüphane
                </label>
                <select
                  value={activeLib}
                  onChange={(e) => setActiveLib(e.target.value)}
                  className="w-full border-2 border-black rounded-lg px-3 py-2.5 bg-white font-medium focus:outline-none focus:shadow-neo-sm"
                  data-testid="library-selector"
                >
                  {libraries.map((l) => (
                    <option key={l.id} value={l.id}>{`${l.name} (${l.doc_count} doküman)`}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                  Konu / Sohbet Başlığı
                </label>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="ör. Fotosentez nasıl çalışır?"
                  className="w-full border-2 border-black rounded-lg px-3 py-2.5 focus:outline-none focus:shadow-neo-sm"
                  data-testid="new-thread-title-input"
                />
              </div>
              <button
                disabled={creating || !newTitle.trim()}
                className="w-full bg-[#FFE600] border-2 border-black rounded-lg py-2.5 font-bold shadow-neo hover-press disabled:opacity-60"
                data-testid="create-thread-button"
              >
                Sohbeti Başlat
              </button>
            </form>
          )}
        </div>

        {/* Existing threads */}
        <h3 className="font-heading text-xl font-bold mb-3 flex items-center gap-2">
          <MessageSquare className="w-5 h-5" /> Sohbetlerim ({threads.length})
        </h3>
        <div className="space-y-2" data-testid="thread-list">
          {threads.length === 0 ? (
            <p className="text-sm text-zinc-500">Henüz sohbet yok.</p>
          ) : (
            threads.map((t) => (
              <div
                key={t.id}
                className="border-2 border-black rounded-lg p-4 bg-white flex items-center justify-between shadow-neo-sm hover:shadow-neo hover:-translate-y-0.5 cursor-pointer transition-all"
                onClick={() => nav(`/chat/${t.id}`)}
                data-testid={`thread-item-${t.id}`}
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">{t.title}</p>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    {libById(t.library_id)?.name || "Kütüphane"} ·{" "}
                    {new Date(t.updated_at).toLocaleString("tr-TR")}
                  </p>
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <ConfirmButton
                    title="Sohbeti sil?"
                    description={`"${t.title}" sohbeti ve tüm mesajları silinecek.`}
                    confirmLabel="Evet, sil"
                    onConfirm={() => deleteThread(t)}
                    className="border-2 border-black rounded p-1.5 bg-white hover-press shadow-neo-sm"
                    testId={`delete-thread-${t.id}`}
                    confirmTestId={`confirm-delete-thread-${t.id}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </ConfirmButton>
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
