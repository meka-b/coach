import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ThemeProvider } from "@/lib/theme";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import TeacherDashboard from "@/pages/TeacherDashboard";
import StudentDashboard from "@/pages/StudentDashboard";
import ChatThread from "@/pages/ChatThread";
import ProfilePage from "@/pages/ProfilePage";
import TeacherClasses from "@/pages/TeacherClasses";
import TeacherAnalytics from "@/pages/TeacherAnalytics";

function Protected({ children, role }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) {
    return <Navigate to={user.role === "teacher" ? "/teacher" : "/student"} replace />;
  }
  return children;
}

function RootRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === "teacher" ? "/teacher" : "/student"} replace />;
}

function App() {
  return (
    <div className="App">
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route
                path="/teacher"
                element={
                  <Protected role="teacher">
                    <TeacherDashboard />
                  </Protected>
                }
              />
              <Route
                path="/teacher/classes"
                element={
                  <Protected role="teacher">
                    <TeacherClasses />
                  </Protected>
                }
              />
              <Route
                path="/teacher/analytics"
                element={
                  <Protected role="teacher">
                    <TeacherAnalytics />
                  </Protected>
                }
              />
              <Route
                path="/student"
                element={
                  <Protected role="student">
                    <StudentDashboard />
                  </Protected>
                }
              />
              <Route
                path="/profile"
                element={
                  <Protected>
                    <ProfilePage />
                  </Protected>
                }
              />
              <Route
                path="/chat/:threadId"
                element={
                  <Protected role="student">
                    <ChatThread />
                  </Protected>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <Toaster position="top-right" />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </div>
  );
}

export default App;
