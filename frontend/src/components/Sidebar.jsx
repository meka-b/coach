import { Link, useLocation } from "react-router-dom";
import {
  GraduationCap,
  Home,
  Users,
  BarChart3,
  Trophy,
  MessagesSquare,
  User,
  LogOut,
  BookOpen,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import ThemeToggle from "./ThemeToggle";
import AuthImage from "./AuthImage";

function NavItem({ to, icon: Icon, label, testId }) {
  const { pathname } = useLocation();
  const active = pathname === to || (to !== "/" && pathname.startsWith(to));
  return (
    <Link
      to={to}
      data-testid={testId}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border-2 border-transparent font-bold text-sm transition-all ${
        active
          ? "bg-[#FFE600] border-black shadow-neo-sm"
          : "hover:bg-zinc-100 hover:border-black"
      }`}
    >
      <Icon className="w-4 h-4" /> {label}
    </Link>
  );
}

export default function Sidebar() {
  const { user, logout } = useAuth();
  if (!user) return null;
  const isTeacher = user.role === "teacher";

  return (
    <aside
      className="hidden md:flex flex-col gap-1 sticky top-0 h-screen w-60 bg-white border-r-2 border-black p-4 shrink-0"
      data-testid="sticky-sidebar"
    >
      <Link to="/" className="flex items-center gap-2 mb-4 px-1">
        <div className="w-10 h-10 bg-[#FFE600] border-2 border-black rounded-lg flex items-center justify-center">
          <GraduationCap className="w-5 h-5" />
        </div>
        <span className="font-heading font-black">Eğitim Koçu</span>
      </Link>

      {isTeacher ? (
        <>
          <NavItem to="/teacher" icon={Home} label="Kütüphaneler" testId="sb-libraries" />
          <NavItem to="/teacher/classes" icon={Users} label="Sınıflar" testId="sb-classes" />
          <NavItem to="/teacher/analytics" icon={BarChart3} label="Analitik" testId="sb-analytics" />
          <NavItem to="/feed" icon={MessagesSquare} label="Topluluk" testId="sb-feed" />
        </>
      ) : (
        <>
          <NavItem to="/student" icon={Home} label="Sohbetlerim" testId="sb-threads" />
          <NavItem to="/feed" icon={MessagesSquare} label="Topluluk" testId="sb-feed" />
          <NavItem to="/leaderboard" icon={Trophy} label="Liderlik" testId="sb-leaderboard" />
        </>
      )}

      <NavItem to="/profile" icon={User} label="Profil" testId="sb-profile" />

      <div className="flex-1" />

      <div className="flex items-center gap-2 px-1 py-2 border-2 border-black rounded-lg bg-zinc-50">
        <AuthImage
          fileId={user.avatar_file_id}
          alt="avatar"
          className="w-8 h-8 rounded-md object-cover border border-black"
          fallback={
            <div className="w-8 h-8 rounded-md border border-black bg-[#FFE600] flex items-center justify-center font-bold text-sm">
              {user.full_name?.[0] || "?"}
            </div>
          }
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold truncate">{user.full_name}</p>
          <p className="text-[10px] text-zinc-600 truncate">{user.email}</p>
        </div>
      </div>

      <div className="flex gap-2 mt-2">
        <ThemeToggle />
        <button
          onClick={logout}
          className="flex-1 border-2 border-black rounded-lg p-2 bg-white hover-press shadow-neo-sm font-bold text-xs flex items-center justify-center gap-1"
          data-testid="logout-button-sidebar"
        >
          <LogOut className="w-4 h-4" /> Çıkış
        </button>
      </div>
    </aside>
  );
}
