import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  Copy,
  Trash2,
  Users,
  GraduationCap,
  BookOpen,
  Loader2,
} from "lucide-react";
import { api } from "../lib/api";
import { toast } from "sonner";
import ConfirmButton from "../components/ConfirmButton";

export default function TeacherClasses() {
  const [classes, setClasses] = useState([]);
  const [libraries, setLibraries] = useState([]);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const load = async () => {
    const [c, l] = await Promise.all([api.get("/classes"), api.get("/libraries")]);
    setClasses(c.data);
    setLibraries(l.data);
  };

  useEffect(() => {
    load();
  }, []);

  const createClass = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const { data } = await api.post("/classes", { name });
      setClasses([data, ...classes]);
      setName("");
      toast.success("Sınıf oluşturuldu");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Hata");
    } finally {
      setCreating(false);
    }
  };

  const deleteClass = async (c) => {
    await api.delete(`/classes/${c.id}`);
    setClasses(classes.filter((x) => x.id !== c.id));
    toast.success("Sınıf silindi");
  };

  const assignLib = async (classId, libId) => {
    if (!libId) return;
    await api.post(`/classes/${classId}/assign-library`, { library_id: libId });
    await load();
    toast.success("Kütüphane atandı");
  };

  const unassignLib = async (classId, libId) => {
    await api.delete(`/classes/${classId}/assign-library/${libId}`);
    await load();
  };

  const copy = (code) => {
    navigator.clipboard.writeText(code);
    toast.success(`Kod kopyalandı: ${code}`);
  };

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
            <h1 className="font-heading font-black text-lg">Sınıflarım</h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 md:p-10 space-y-6">
        {/* Create class */}
        <form
          onSubmit={createClass}
          className="bg-white border-2 border-black rounded-2xl p-5 shadow-neo flex gap-2"
          data-testid="create-class-form"
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Yeni sınıf adı (ör. 9-A)"
            className="flex-1 border-2 border-black rounded-lg px-4 py-2.5 focus:outline-none focus:shadow-neo-sm"
            data-testid="class-name-input"
          />
          <button
            disabled={creating || !name.trim()}
            className="bg-[#FFE600] border-2 border-black rounded-lg px-4 py-2.5 font-bold shadow-neo-sm hover-press disabled:opacity-60 flex items-center gap-1"
            data-testid="create-class-button"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Sınıf Aç
          </button>
        </form>

        {classes.length === 0 ? (
          <div className="text-center py-12">
            <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
            <p className="text-zinc-600">Henüz sınıfın yok</p>
          </div>
        ) : (
          <div className="space-y-4" data-testid="class-list">
            {classes.map((c) => {
              const assigned = libraries.filter((l) => c.library_ids.includes(l.id));
              const available = libraries.filter((l) => !c.library_ids.includes(l.id));
              return (
                <div
                  key={c.id}
                  className="bg-white border-2 border-black rounded-2xl p-5 shadow-neo space-y-4"
                  data-testid={`class-item-${c.id}`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <h3 className="font-heading text-xl font-black">{c.name}</h3>
                      <p className="text-xs text-zinc-600 mt-0.5">
                        {c.student_ids.length} öğrenci · {assigned.length} kütüphane
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => copy(c.invite_code)}
                        className="bg-[#7DD3FC] border-2 border-black rounded-lg px-3 py-2 text-sm font-bold shadow-neo-sm hover-press flex items-center gap-1"
                        data-testid={`class-code-${c.id}`}
                      >
                        <Copy className="w-4 h-4" /> {c.invite_code}
                      </button>
                      <ConfirmButton
                        title="Sınıfı sil?"
                        description={`"${c.name}" sınıfı silinecek. Öğrenciler artık atanan kütüphanelere erişemeyecek.`}
                        confirmLabel="Evet, sil"
                        onConfirm={() => deleteClass(c)}
                        className="border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm"
                        testId={`delete-class-${c.id}`}
                        confirmTestId={`confirm-delete-class-${c.id}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </ConfirmButton>
                    </div>
                  </div>

                  {/* Assigned libraries */}
                  {assigned.length > 0 && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-2">
                        Atanan Kütüphaneler
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {assigned.map((l) => (
                          <span
                            key={l.id}
                            className="inline-flex items-center gap-1.5 bg-[#A7F3D0] border-2 border-black rounded-lg px-2.5 py-1 text-sm font-bold shadow-neo-sm"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            {l.name}
                            <button
                              onClick={() => unassignLib(c.id, l.id)}
                              className="hover:text-red-700"
                              data-testid={`unassign-${c.id}-${l.id}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Assign more */}
                  {available.length > 0 && (
                    <div className="flex items-center gap-2">
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          assignLib(c.id, e.target.value);
                          e.target.value = "";
                        }}
                        className="border-2 border-black rounded-lg px-3 py-2 text-sm bg-white"
                        data-testid={`assign-select-${c.id}`}
                      >
                        <option value="" disabled>
                          + Kütüphane ata
                        </option>
                        {available.map((l) => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
