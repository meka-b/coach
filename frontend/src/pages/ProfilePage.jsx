import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Flame, Trophy, Zap, Award, GraduationCap } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

function StatCard({ icon: Icon, label, value, bg }) {
  return (
    <div className={`border-2 border-black rounded-2xl p-5 shadow-neo ${bg}`}>
      <Icon className="w-6 h-6 mb-2" />
      <p className="text-3xl font-black font-heading">{value}</p>
      <p className="text-xs font-bold uppercase tracking-wider text-zinc-700">{label}</p>
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/me/stats").then((r) => setData(r.data));
  }, []);

  if (!data) return null;
  const { stats, level, badges } = data;
  const earned = badges.filter((b) => b.earned);

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b-2 border-black px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to={user?.role === "teacher" ? "/teacher" : "/student"}
            className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm"
            data-testid="back-button"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-[#FFE600] border-2 border-black rounded-lg flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <h1 className="font-heading font-black text-lg">Profil</h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 md:p-10 space-y-8">
        {/* Header card */}
        <div className="bg-white border-2 border-black rounded-2xl p-6 shadow-neo-lg">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-[#FFE600] border-2 border-black rounded-2xl flex items-center justify-center font-heading text-2xl font-black">
              {user?.full_name?.[0] || "?"}
            </div>
            <div className="flex-1">
              <h2 className="font-heading text-2xl font-black">{user?.full_name}</h2>
              <p className="text-sm text-zinc-600">{user?.email}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-600">Seviye</p>
              <p className="font-heading text-4xl font-black" data-testid="profile-level">
                {level.level}
              </p>
            </div>
          </div>
          {/* XP progress */}
          <div className="mt-5">
            <div className="flex justify-between text-xs font-bold mb-1.5">
              <span>{level.xp_in_level} XP bu seviyede</span>
              <span>{level.xp_to_next} XP sonraki seviyeye</span>
            </div>
            <div className="h-4 border-2 border-black rounded-full bg-white overflow-hidden">
              <div
                className="h-full bg-[#FFE600] border-r-2 border-black transition-all"
                style={{ width: `${level.xp_in_level}%` }}
              />
            </div>
          </div>
        </div>

        {/* Stat grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" data-testid="profile-stats">
          <StatCard icon={Zap} label="Toplam XP" value={stats.xp} bg="bg-[#FFE600]" />
          <StatCard
            icon={Flame}
            label="Streak"
            value={`${stats.streak_days}🔥`}
            bg="bg-white"
          />
          <StatCard
            icon={Trophy}
            label="Quiz Doğru"
            value={stats.total_quiz_correct}
            bg="bg-[#A7F3D0]"
          />
          <StatCard
            icon={Award}
            label="Rozet"
            value={earned.length}
            bg="bg-[#7DD3FC]"
          />
        </div>

        {/* Badges */}
        <section>
          <h3 className="font-heading text-2xl font-black mb-4">Rozetler</h3>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3" data-testid="badge-grid">
            {badges.map((b) => (
              <div
                key={b.key}
                className={`border-2 border-black rounded-xl p-4 shadow-neo-sm transition-all ${
                  b.earned ? "bg-white" : "bg-zinc-100 opacity-50"
                }`}
                data-testid={`badge-${b.key}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 border-2 border-black rounded-lg flex items-center justify-center text-xl ${
                      b.earned ? "bg-[#FFE600]" : "bg-zinc-200"
                    }`}
                  >
                    <Award className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm">{b.label}</p>
                    <p className="text-xs text-zinc-700 mt-0.5">{b.description}</p>
                    {b.earned && (
                      <span className="inline-block mt-1.5 text-[10px] font-bold uppercase tracking-wider bg-[#A7F3D0] border border-black px-1.5 py-0.5 rounded">
                        Kazanıldı
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
