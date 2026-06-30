import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BarChart3, MessageSquare, BookOpen, Users, GraduationCap } from "lucide-react";
import { api } from "../lib/api";

export default function TeacherAnalytics() {
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/analytics/overview").then((r) => setData(r.data));
  }, []);

  if (!data) return null;

  const maxQ = Math.max(1, ...data.libraries.map((l) => l.question_count));

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b-2 border-black px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/teacher"
            className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm"
            data-testid="back-button"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-[#FFE600] border-2 border-black rounded-lg flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <h1 className="font-heading font-black text-lg">Analitik</h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 md:p-10 space-y-8">
        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" data-testid="analytics-kpis">
          <div className="bg-[#FFE600] border-2 border-black rounded-2xl p-5 shadow-neo">
            <BookOpen className="w-5 h-5 mb-1" />
            <p className="text-3xl font-black font-heading">{data.libraries.length}</p>
            <p className="text-xs font-bold uppercase tracking-wider">Kütüphane</p>
          </div>
          <div className="bg-white border-2 border-black rounded-2xl p-5 shadow-neo">
            <MessageSquare className="w-5 h-5 mb-1" />
            <p className="text-3xl font-black font-heading">{data.total_threads}</p>
            <p className="text-xs font-bold uppercase tracking-wider">Sohbet</p>
          </div>
          <div className="bg-[#A7F3D0] border-2 border-black rounded-2xl p-5 shadow-neo">
            <BarChart3 className="w-5 h-5 mb-1" />
            <p className="text-3xl font-black font-heading">{data.total_questions}</p>
            <p className="text-xs font-bold uppercase tracking-wider">Soru</p>
          </div>
        </div>

        {/* Library breakdown */}
        <section>
          <h3 className="font-heading text-2xl font-black mb-4">Kütüphane Kullanımı</h3>
          <div className="space-y-3" data-testid="library-usage">
            {data.libraries.length === 0 ? (
              <p className="text-sm text-zinc-500">Henüz kütüphane yok.</p>
            ) : (
              data.libraries.map((l) => (
                <div
                  key={l.id}
                  className="bg-white border-2 border-black rounded-xl p-4 shadow-neo-sm"
                  data-testid={`lib-row-${l.id}`}
                >
                  <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                    <p className="font-bold">{l.name}</p>
                    <div className="flex items-center gap-3 text-xs text-zinc-700">
                      <span>{l.doc_count} doküman</span>
                      <span>{l.thread_count} sohbet</span>
                      <span className="font-bold">{l.question_count} soru</span>
                    </div>
                  </div>
                  <div className="h-3 border-2 border-black rounded-full bg-zinc-100 overflow-hidden">
                    <div
                      className="h-full bg-[#FFE600] border-r-2 border-black"
                      style={{ width: `${(l.question_count / maxQ) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Recent threads */}
        <section>
          <h3 className="font-heading text-2xl font-black mb-4">Son Sohbetler</h3>
          {data.popular_threads.length === 0 ? (
            <p className="text-sm text-zinc-500">Henüz sohbet yok.</p>
          ) : (
            <div className="space-y-2" data-testid="popular-threads">
              {data.popular_threads.map((t) => (
                <div
                  key={t.id}
                  className="bg-white border-2 border-black rounded-lg p-3 shadow-neo-sm flex justify-between items-center"
                >
                  <p className="font-bold text-sm">{t.title}</p>
                  <p className="text-xs text-zinc-600">
                    {new Date(t.updated_at).toLocaleString("tr-TR")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
