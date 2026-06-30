import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap, ArrowRight, Loader2, UserCog, User } from "lucide-react";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    email: "",
    password: "",
    full_name: "",
    role: "student",
  });
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await register(form);
      toast.success("Hesap oluşturuldu");
      navigate(user.role === "teacher" ? "/teacher" : "/student");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Kayıt başarısız");
    } finally {
      setLoading(false);
    }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAFAFA]">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md bg-white border-2 border-black rounded-2xl p-8 shadow-neo-lg"
        data-testid="register-form"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-[#FFE600] border-2 border-black rounded-lg flex items-center justify-center">
            <GraduationCap className="w-5 h-5" />
          </div>
          <span className="font-heading font-black text-xl">Eğitim Koçu</span>
        </div>
        <h2 className="font-heading text-3xl font-black mb-6">Yeni hesap</h2>

        <label className="block text-xs font-bold uppercase tracking-wider mb-1">
          Ad Soyad
        </label>
        <input
          required
          value={form.full_name}
          onChange={set("full_name")}
          className="w-full border-2 border-black rounded-lg px-4 py-3 mb-4 focus:outline-none focus:shadow-neo focus:-translate-y-0.5 transition-all"
          placeholder="Ali Yılmaz"
          data-testid="register-name-input"
        />

        <label className="block text-xs font-bold uppercase tracking-wider mb-1">
          E-posta
        </label>
        <input
          type="email"
          required
          value={form.email}
          onChange={set("email")}
          className="w-full border-2 border-black rounded-lg px-4 py-3 mb-4 focus:outline-none focus:shadow-neo focus:-translate-y-0.5 transition-all"
          placeholder="ornek@okul.tr"
          data-testid="register-email-input"
        />

        <label className="block text-xs font-bold uppercase tracking-wider mb-1">
          Şifre
        </label>
        <input
          type="password"
          required
          minLength={6}
          value={form.password}
          onChange={set("password")}
          className="w-full border-2 border-black rounded-lg px-4 py-3 mb-4 focus:outline-none focus:shadow-neo focus:-translate-y-0.5 transition-all"
          placeholder="En az 6 karakter"
          data-testid="register-password-input"
        />

        <label className="block text-xs font-bold uppercase tracking-wider mb-2">
          Rol
        </label>
        <div className="grid grid-cols-2 gap-3 mb-6">
          <button
            type="button"
            onClick={() => setForm({ ...form, role: "student" })}
            className={`border-2 border-black rounded-lg p-3 flex flex-col items-center gap-1 font-bold transition-all ${
              form.role === "student"
                ? "bg-[#FFE600] shadow-neo"
                : "bg-white hover:bg-zinc-50"
            }`}
            data-testid="register-role-student"
          >
            <User className="w-5 h-5" />
            Öğrenci
          </button>
          <button
            type="button"
            onClick={() => setForm({ ...form, role: "teacher" })}
            className={`border-2 border-black rounded-lg p-3 flex flex-col items-center gap-1 font-bold transition-all ${
              form.role === "teacher"
                ? "bg-[#A7F3D0] shadow-neo"
                : "bg-white hover:bg-zinc-50"
            }`}
            data-testid="register-role-teacher"
          >
            <UserCog className="w-5 h-5" />
            Öğretmen
          </button>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-black text-white border-2 border-black rounded-lg py-3 font-bold shadow-neo hover-press flex items-center justify-center gap-2 disabled:opacity-60"
          data-testid="register-submit-button"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
          Kayıt Ol
        </button>

        <p className="text-sm mt-6 text-center">
          Zaten hesabın var mı?{" "}
          <Link to="/login" className="font-bold underline" data-testid="register-login-link">
            Giriş yap
          </Link>
        </p>
      </form>
    </div>
  );
}
