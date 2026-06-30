import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap, BookOpen, ArrowRight, Loader2 } from "lucide-react";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await login(email, password);
      toast.success(`Hoş geldin, ${user.full_name}`);
      navigate(user.role === "teacher" ? "/teacher" : "/student");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Giriş başarısız");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Left brand panel */}
      <div className="md:w-1/2 bg-[#FFE600] border-b-2 md:border-b-0 md:border-r-2 border-black p-8 md:p-12 flex flex-col justify-between grain">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-black rounded-xl flex items-center justify-center">
            <GraduationCap className="w-7 h-7 text-[#FFE600]" />
          </div>
          <span className="font-heading font-black text-2xl">Eğitim Koçu</span>
        </div>
        <div className="my-12">
          <h1 className="font-heading text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.05]">
            Kütüphanenden öğren.
            <br />
            <span className="bg-white border-2 border-black px-3 inline-block mt-3 shadow-neo">
              Halüsinasyon yok.
            </span>
          </h1>
          <p className="mt-6 text-base sm:text-lg max-w-md font-medium">
            Öğretmeninin yüklediği kaynaklardan sohbet et, bilgi kartı üret, quiz çöz,
            özet çıkar. Her cevap kaynağıyla birlikte gelir.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
          <span className="bg-white border-2 border-black px-3 py-1.5 shadow-neo-sm">RAG</span>
          <span className="bg-[#A7F3D0] border-2 border-black px-3 py-1.5 shadow-neo-sm">Mistral</span>
          <span className="bg-[#7DD3FC] border-2 border-black px-3 py-1.5 shadow-neo-sm">Kaynaklı Cevap</span>
        </div>
      </div>

      {/* Right form panel */}
      <div className="md:w-1/2 flex items-center justify-center p-6 md:p-12 bg-[#FAFAFA]">
        <form
          onSubmit={onSubmit}
          className="w-full max-w-md bg-white border-2 border-black rounded-2xl p-8 shadow-neo-lg"
          data-testid="login-form"
        >
          <div className="flex items-center gap-2 mb-6">
            <BookOpen className="w-5 h-5" />
            <span className="text-xs font-bold uppercase tracking-[0.2em]">Giriş Yap</span>
          </div>
          <h2 className="font-heading text-3xl font-black mb-6">Hesabına gir</h2>

          <label className="block text-xs font-bold uppercase tracking-wider mb-1">
            E-posta
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full border-2 border-black rounded-lg px-4 py-3 mb-4 focus:outline-none focus:shadow-neo focus:-translate-y-0.5 transition-all"
            placeholder="ornek@okul.tr"
            data-testid="login-email-input"
          />
          <label className="block text-xs font-bold uppercase tracking-wider mb-1">
            Şifre
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            className="w-full border-2 border-black rounded-lg px-4 py-3 mb-6 focus:outline-none focus:shadow-neo focus:-translate-y-0.5 transition-all"
            placeholder="••••••••"
            data-testid="login-password-input"
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#FFE600] border-2 border-black rounded-lg py-3 font-bold shadow-neo hover-press flex items-center justify-center gap-2 disabled:opacity-60"
            data-testid="login-submit-button"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            Giriş Yap
          </button>

          <p className="text-sm mt-6 text-center">
            Hesabın yok mu?{" "}
            <Link to="/register" className="font-bold underline" data-testid="login-register-link">
              Kayıt ol
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
