import { useEffect, useRef, useState } from "react";
import {
  Upload,
  Trash2,
  FileText,
  FileJson,
  Plus,
  Eye,
  EyeOff,
  Loader2,
  Library as LibraryIcon,
  Paperclip,
  Image as ImageIcon,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";
import ConfirmButton from "../components/ConfirmButton";
import Sidebar from "../components/Sidebar";
import AuthImage from "../components/AuthImage";

export default function TeacherDashboard() {
  const { user, logout } = useAuth();
  const [libraries, setLibraries] = useState([]);
  const [selected, setSelected] = useState(null);
  const [docs, setDocs] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newLib, setNewLib] = useState({ name: "", description: "" });
  const fileRef = useRef(null);
  const attRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const loadLibraries = async () => {
    const { data } = await api.get("/libraries");
    setLibraries(data);
    if (data.length && !selected) setSelected(data[0]);
  };

  useEffect(() => {
    loadLibraries();
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (!selected) {
      setDocs([]);
      setAttachments([]);
      return;
    }
    api.get(`/libraries/${selected.id}/documents`).then((r) => setDocs(r.data));
    api
      .get(`/libraries/${selected.id}/attachments`)
      .then((r) => setAttachments(r.data))
      .catch(() => setAttachments([]));
  }, [selected]);

  const uploadCover = async (file) => {
    if (!file || !selected) return;
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post(`/libraries/${selected.id}/cover`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setSelected({ ...selected, cover_file_id: data.file_id });
      setLibraries((libs) =>
        libs.map((l) =>
          l.id === selected.id ? { ...l, cover_file_id: data.file_id } : l
        )
      );
      toast.success("Kapak güncellendi");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Yükleme başarısız");
    }
  };

  const uploadAttachments = async (files) => {
    if (!files || !selected) return;
    setUploadingAtt(true);
    try {
      for (const f of files) {
        const fd = new FormData();
        fd.append("file", f);
        const { data } = await api.post(
          `/libraries/${selected.id}/attachments`,
          fd,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
        setAttachments((a) => [...a, data]);
      }
      toast.success(`${files.length} ek yüklendi`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Yükleme başarısız");
    } finally {
      setUploadingAtt(false);
    }
  };

  const deleteAttachment = async (att) => {
    await api.delete(`/attachments/${att.id}`);
    setAttachments((prev) => prev.filter((x) => x.id !== att.id));
    toast.success("Ek silindi");
  };

  const createLibrary = async (e) => {
    e.preventDefault();
    if (!newLib.name.trim()) return;
    setCreating(true);
    try {
      const { data } = await api.post("/libraries", newLib);
      setLibraries([data, ...libraries]);
      setSelected(data);
      setNewLib({ name: "", description: "" });
      toast.success("Kütüphane oluşturuldu");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Hata");
    } finally {
      setCreating(false);
    }
  };

  const togglePublic = async (lib) => {
    try {
      const { data } = await api.patch(`/libraries/${lib.id}`, {
        is_public: !lib.is_public,
      });
      setLibraries(libraries.map((l) => (l.id === lib.id ? data : l)));
      if (selected?.id === lib.id) setSelected(data);
      toast.success(data.is_public ? "Öğrencilere açıldı" : "Öğrencilere kapatıldı");
    } catch (err) {
      toast.error("İşlem başarısız");
    }
  };

  const deleteLibrary = async (lib) => {
    await api.delete(`/libraries/${lib.id}`);
    const remaining = libraries.filter((l) => l.id !== lib.id);
    setLibraries(remaining);
    setSelected(remaining[0] || null);
    toast.success("Silindi");
  };

  const uploadFiles = async (files) => {
    if (!selected) return toast.error("Önce kütüphane seç");
    setUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const { data } = await api.post(
          `/libraries/${selected.id}/documents`,
          fd,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
        setDocs((d) => [...d, data]);
      }
      // refresh library counts
      await loadLibraries();
      toast.success(`${files.length} dosya yüklendi & embeddings üretildi`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Yükleme başarısız");
    } finally {
      setUploading(false);
    }
  };

  const deleteDoc = async (doc) => {
    try {
      await api.delete(`/documents/${doc.id}`);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      await loadLibraries();
      toast.success("Doküman silindi");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Silme başarısız");
    }
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex-1 min-w-0 min-h-screen flex flex-col">
      {/* Top bar */}
      <header className="bg-white border-b-2 border-black px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="font-heading font-black text-lg leading-none">Öğretmen Paneli</h1>
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-600">Kütüphaneler</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-right">
            <p className="text-sm font-bold leading-none">{user?.full_name}</p>
            <p className="text-xs text-zinc-600">{user?.email}</p>
          </div>
        </div>
      </header>

      <div className="flex-1 grid md:grid-cols-[320px_1fr]">
        {/* Library sidebar */}
        <aside className="border-r-2 border-black bg-white p-5 space-y-5">
          <div>
            <h2 className="font-heading font-black text-lg flex items-center gap-2">
              <LibraryIcon className="w-5 h-5" /> Kütüphaneler
            </h2>
          </div>

          <form onSubmit={createLibrary} className="space-y-2" data-testid="create-library-form">
            <input
              value={newLib.name}
              onChange={(e) => setNewLib({ ...newLib, name: e.target.value })}
              placeholder="Kütüphane adı (ör. 9. Sınıf Biyoloji)"
              className="w-full border-2 border-black rounded-lg px-3 py-2 text-sm focus:outline-none focus:shadow-neo-sm"
              data-testid="library-name-input"
            />
            <input
              value={newLib.description}
              onChange={(e) =>
                setNewLib({ ...newLib, description: e.target.value })
              }
              placeholder="Açıklama (isteğe bağlı)"
              className="w-full border-2 border-black rounded-lg px-3 py-2 text-sm focus:outline-none focus:shadow-neo-sm"
              data-testid="library-desc-input"
            />
            <button
              disabled={creating || !newLib.name.trim()}
              className="w-full bg-[#FFE600] border-2 border-black rounded-lg py-2 font-bold text-sm shadow-neo-sm hover-press flex items-center justify-center gap-1 disabled:opacity-60"
              data-testid="create-library-button"
            >
              <Plus className="w-4 h-4" /> Yeni Kütüphane
            </button>
          </form>

          <div className="space-y-2" data-testid="library-list">
            {libraries.length === 0 && (
              <p className="text-xs text-zinc-500 text-center py-8">
                Henüz kütüphane yok
              </p>
            )}
            {libraries.map((lib) => (
              <div
                key={lib.id}
                className={`border-2 border-black rounded-lg p-3 cursor-pointer transition-all ${
                  selected?.id === lib.id
                    ? "bg-[#FFE600] shadow-neo"
                    : "bg-white hover:bg-zinc-50"
                }`}
                onClick={() => setSelected(lib)}
                data-testid={`library-item-${lib.id}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{lib.name}</p>
                    <p className="text-xs text-zinc-700 truncate">
                      {lib.doc_count} doküman · {lib.chunk_count} parça
                    </p>
                  </div>
                  {lib.is_public ? (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-[#A7F3D0] border border-black px-1.5 py-0.5 rounded">
                      Açık
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-zinc-200 border border-black px-1.5 py-0.5 rounded">
                      Kapalı
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Main content */}
        <main className="p-6 md:p-8 max-w-5xl">
          {!selected ? (
            <div className="text-center py-24">
              <LibraryIcon className="w-12 h-12 mx-auto mb-4 opacity-40" />
              <p className="text-zinc-600">
                Soldan bir kütüphane seç veya yeni oluştur
              </p>
            </div>
          ) : (
            <>
              {/* Library hero with cover */}
              <div className="relative mb-6 border-2 border-black rounded-2xl overflow-hidden shadow-neo bg-white">
                <div className="h-32 sm:h-40 bg-gradient-to-r from-[#FFE600] via-[#A7F3D0] to-[#7DD3FC] relative">
                  {selected.cover_file_id && (
                    <AuthImage
                      key={selected.cover_file_id}
                      fileId={selected.cover_file_id}
                      alt="cover"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <label className="absolute top-3 right-3 border-2 border-black rounded-lg px-2.5 py-1.5 bg-white hover-press shadow-neo-sm font-bold text-xs flex items-center gap-1 cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5" />
                    Kapak
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => uploadCover(e.target.files?.[0])}
                      data-testid="cover-upload-input"
                    />
                  </label>
                </div>
                <div className="p-4 sm:p-5 flex items-start justify-between gap-4 flex-wrap">
                  <div className="min-w-0">
                    <h2 className="font-heading text-3xl font-black truncate">{selected.name}</h2>
                    {selected.description && (
                      <p className="text-zinc-700 mt-1">{selected.description}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => togglePublic(selected)}
                      className={`border-2 border-black rounded-lg px-4 py-2 font-bold text-sm shadow-neo-sm hover-press flex items-center gap-2 ${
                        selected.is_public ? "bg-[#A7F3D0]" : "bg-white"
                      }`}
                      data-testid="toggle-public-button"
                    >
                      {selected.is_public ? (
                        <>
                          <Eye className="w-4 h-4" /> Öğrencilere Açık
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-4 h-4" /> Öğrencilere Kapalı
                        </>
                      )}
                    </button>
                    <ConfirmButton
                      title="Kütüphaneyi sil?"
                      description={`"${selected.name}" kütüphanesi ve içindeki tüm dokümanlar silinecek. Bu işlem geri alınamaz.`}
                      confirmLabel="Evet, sil"
                      onConfirm={() => deleteLibrary(selected)}
                      className="border-2 border-black rounded-lg px-3 py-2 bg-white hover-press shadow-neo-sm font-bold text-sm flex items-center"
                      testId="delete-library-button"
                      confirmTestId="confirm-delete-library"
                    >
                      <Trash2 className="w-4 h-4" />
                    </ConfirmButton>
                  </div>
                </div>
              </div>

              {/* Upload zone */}
              <div
                className={`border-4 border-dashed rounded-2xl p-10 mb-6 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                  dragging
                    ? "border-black bg-[#A7F3D0]"
                    : "border-zinc-300 bg-white hover:bg-zinc-50 hover:border-black"
                }`}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const files = Array.from(e.dataTransfer.files);
                  uploadFiles(files);
                }}
                data-testid="upload-zone"
              >
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept=".md,.json"
                  className="hidden"
                  onChange={(e) => uploadFiles(Array.from(e.target.files))}
                  data-testid="upload-input"
                />
                {uploading ? (
                  <Loader2 className="w-8 h-8 animate-spin mb-2" />
                ) : (
                  <Upload className="w-8 h-8 mb-2" />
                )}
                <p className="font-bold">
                  {uploading
                    ? "Yükleniyor & embedding üretiliyor..."
                    : "Dosyaları sürükle bırak veya tıkla"}
                </p>
                <p className="text-xs text-zinc-600 mt-1">Sadece .md ve .json dosyaları</p>
              </div>

              {/* Document list */}
              <h3 className="font-heading text-xl font-bold mb-3">Dokümanlar ({docs.length})</h3>
              <div className="space-y-2" data-testid="document-list">
                {docs.length === 0 ? (
                  <p className="text-zinc-500 text-sm">Henüz doküman yok</p>
                ) : (
                  docs.map((doc) => (
                    <div
                      key={doc.id}
                      className="border-2 border-black rounded-lg p-3 bg-white flex items-center justify-between shadow-neo-sm"
                      data-testid={`document-item-${doc.id}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {doc.kind === "json" ? (
                          <FileJson className="w-5 h-5 shrink-0" />
                        ) : (
                          <FileText className="w-5 h-5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{doc.name}</p>
                          <p className="text-xs text-zinc-600">
                            {doc.chunk_count} parça · {(doc.size_bytes / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>
                      <ConfirmButton
                        title="Dokümanı sil?"
                        description={`"${doc.name}" ve tüm parçaları (embeddings dahil) silinecek.`}
                        confirmLabel="Evet, sil"
                        onConfirm={() => deleteDoc(doc)}
                        className="border-2 border-black rounded p-1.5 bg-white hover-press shadow-neo-sm"
                        testId={`delete-doc-${doc.id}`}
                        confirmTestId={`confirm-delete-doc-${doc.id}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </ConfirmButton>
                    </div>
                  ))
                )}
              </div>

              {/* Attachments */}
              <h3 className="font-heading text-xl font-bold mt-8 mb-3 flex items-center gap-2">
                <Paperclip className="w-5 h-5" /> Ekler ({attachments.length})
              </h3>
              <p className="text-xs text-zinc-600 mb-3">
                PDF, resim ve diğer dosyaları öğrencilerle paylaş. RAG'a dahil edilmez,
                sadece görüntülenir/indirilir.
              </p>
              <button
                type="button"
                onClick={() => attRef.current?.click()}
                disabled={uploadingAtt}
                className="bg-white border-2 border-black rounded-lg px-4 py-2 font-bold text-sm shadow-neo-sm hover-press mb-3 inline-flex items-center gap-1 disabled:opacity-60"
                data-testid="upload-attachment-button"
              >
                {uploadingAtt ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Ek Yükle
              </button>
              <input
                ref={attRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => uploadAttachments(Array.from(e.target.files))}
                data-testid="attachment-input"
              />
              <div className="space-y-2" data-testid="attachment-list">
                {attachments.length === 0 ? (
                  <p className="text-zinc-500 text-sm">Henüz ek yok</p>
                ) : (
                  attachments.map((a) => (
                    <div
                      key={a.id}
                      className="border-2 border-black rounded-lg p-3 bg-white flex items-center justify-between shadow-neo-sm"
                      data-testid={`attachment-item-${a.id}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Paperclip className="w-5 h-5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{a.name}</p>
                          <p className="text-xs text-zinc-600">
                            {(a.size / 1024).toFixed(1)} KB · {a.content_type}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <a
                          href={`${process.env.REACT_APP_BACKEND_URL}/api/files/${a.file_id}?auth=${localStorage.getItem("ek_token")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="border-2 border-black rounded p-1.5 bg-white hover-press shadow-neo-sm text-xs font-bold"
                          data-testid={`view-attachment-${a.id}`}
                        >
                          Görüntüle
                        </a>
                        <ConfirmButton
                          title="Ek silinsin?"
                          description={`"${a.name}" silinecek.`}
                          confirmLabel="Sil"
                          onConfirm={() => deleteAttachment(a)}
                          className="border-2 border-black rounded p-1.5 bg-white hover-press shadow-neo-sm"
                          testId={`delete-attachment-${a.id}`}
                          confirmTestId={`confirm-delete-attachment-${a.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </ConfirmButton>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </main>
      </div>
      </div>
    </div>
  );
}
