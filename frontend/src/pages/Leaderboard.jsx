import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trophy, Flame, Zap, ArrowLeft, Crown, Medal, Award } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";
import Sidebar from "../components/Sidebar";
import AuthImage from "../components/AuthImage";

function rankAccent(rank) {
  if (rank === 1) return { bg: "bg-[#FFE600]", icon: Crown };
  if (rank === 2) return { bg: "bg-zinc-200", icon: Medal };
  if (rank === 3) return { bg: "bg-orange-200", icon: Award };
  return { bg: "bg-white", icon: null };
}

export default function Leaderboard() {
  const { user } = useAuth();
  const [classes, setClasses] = useState([]);
  const [selected, setSelected] = useState("");
  const [period, setPeriod] = useState("weekly");
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get("/classes").then((r) => {
      setClasses(r.data);
      if (r.data.length) setSelected(r.data[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selected) return;
    setLoading(true);
    api
      .get(`/classes/${selected}/leaderboard`, { params: { period } })
      .then((r) => setEntries(r.data.entries || []))
      .catch((e) => toast.error(e.response?.data?.detail || "Yüklenemedi"))
      .finally(() => setLoading(false));
  }, [selected, period]);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="max-w-3xl mx-auto p-6 md:p-10">
        <div className="flex items-center gap-3 mb-6 md:hidden">
          <Link
            to={user?.role === "teacher" ? "/teacher" : "/student"}
            className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <h1 className="font-heading font-black text-2xl">Liderlik Tablosu</h1>
        </div>
        <h1 className="hidden md:flex items-center gap-3 font-heading text-4xl font-black mb-6">
          <Trophy className="w-8 h-8" /> Liderlik Tablosu
        </h1>

        {classes.length === 0 ? (
          <div className="bg-white border-2 border-black rounded-2xl p-6 text-center shadow-neo">
            <Trophy className="w-10 h-10 mx-auto mb-2 opacity-40" />
            <p className="text-sm text-zinc-600">
              Henüz bir sınıfa katılmamışsın. Öğretmenden bir davet kodu iste.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-3 mb-6">
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
                className="border-2 border-black rounded-lg px-3 py-2 bg-white font-bold focus:outline-none focus:shadow-neo-sm"
                data-testid="leaderboard-class-select"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <div
                className="flex border-2 border-black rounded-lg overflow-hidden bg-white shadow-neo-sm"
                data-testid="leaderboard-period-toggle"
              >
                {[
                  ["weekly", "Bu Hafta"],
                  ["all", "Tüm Zamanlar"],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setPeriod(k)}
                    className={`px-3 py-2 text-sm font-bold border-r-2 border-black last:border-r-0 ${
                      period === k ? "bg-[#FFE600]" : "bg-white hover:bg-zinc-50"
                    }`}
                    data-testid={`leaderboard-period-${k}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Podium for top 3 */}
            {entries.length >= 3 && (
              <div className="grid grid-cols-3 gap-3 mb-6" data-testid="leaderboard-podium">
                {[entries[1], entries[0], entries[2]].map((e, i) => {
                  const rank = e.rank;
                  const { bg, icon: Icon } = rankAccent(rank);
                  const height = rank === 1 ? "h-32" : rank === 2 ? "h-24" : "h-20";
                  return (
                    <div
                      key={e.user_id}
                      className="flex flex-col items-center justify-end"
                    >
                      <AuthImage
                        fileId={e.avatar_file_id}
                        alt=""
                        className="w-12 h-12 rounded-xl border-2 border-black object-cover mb-2"
                        fallback={
                          <div className="w-12 h-12 rounded-xl border-2 border-black bg-zinc-100 flex items-center justify-center font-bold mb-2">
                            {e.full_name?.[0] || "?"}
                          </div>
                        }
                      />
                      <p className="text-xs font-bold truncate max-w-full">{e.full_name}</p>
                      <p className="text-[10px] text-zinc-600">{e.score} XP</p>
                      <div
                        className={`mt-2 ${bg} border-2 border-black rounded-t-xl shadow-neo w-full ${height} flex items-start justify-center pt-1`}
                      >
                        {Icon && <Icon className="w-5 h-5" />}
                        <span className="ml-1 font-heading font-black text-xl">{rank}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Full table */}
            <div className="space-y-2" data-testid="leaderboard-list">
              {loading && <p className="text-sm text-zinc-500">Yükleniyor...</p>}
              {!loading && entries.length === 0 && (
                <p className="text-sm text-zinc-500">
                  Bu hafta henüz hareket yok. Hadi quiz çöz!
                </p>
              )}
              {entries.map((e) => {
                const isMe = e.user_id === user?.id;
                return (
                  <div
                    key={e.user_id}
                    className={`flex items-center gap-3 border-2 border-black rounded-xl p-3 shadow-neo-sm ${
                      isMe ? "bg-[#A7F3D0]" : "bg-white"
                    }`}
                    data-testid={`leaderboard-row-${e.user_id}`}
                  >
                    <span className="font-heading font-black text-xl w-8 text-center">
                      {e.rank}
                    </span>
                    <AuthImage
                      fileId={e.avatar_file_id}
                      alt=""
                      className="w-10 h-10 rounded-lg border-2 border-black object-cover"
                      fallback={
                        <div className="w-10 h-10 rounded-lg border-2 border-black bg-zinc-100 flex items-center justify-center font-bold">
                          {e.full_name?.[0] || "?"}
                        </div>
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold truncate">
                        {e.full_name} {isMe && <span className="text-xs">(sen)</span>}
                      </p>
                      <p className="text-xs text-zinc-700 flex items-center gap-2">
                        <Zap className="w-3 h-3" /> {e.xp} total
                        <Flame className="w-3 h-3" /> {e.streak_days} gün
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-heading font-black text-lg">{e.score}</p>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                        XP
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
        </div>
      </main>
    </div>
  );
}
