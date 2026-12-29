import { useEffect, useState } from "react";
import { ArrowLeft, Eye, EyeOff, Lock, LogIn, Mail, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import api from "../../services/api.js";
import { setCredentials } from "../../store/slices/authSlice.js";
import { getRoleHomePath } from "../../utils/formatters.js";

const DEMO_ACCOUNTS = [
  {
    label: "HQ Admin",
    subtitle: "All Branches",
    email: "admin@medicore.com",
    badge: "ADMIN",
  },
  {
    label: "Doctor (Cardiology)",
    subtitle: "Uttara Flagship",
    email: "doctor.farhana@medicore.com",
    badge: "DOCTOR",
  },
  {
    label: "Doctor (Report Approver)",
    subtitle: "Pathology Sign-off",
    email: "doctor.mahmud@medicore.com",
    badge: "APPROVER",
  },
  {
    label: "Staff (Front Desk)",
    subtitle: "Uttara Branch",
    email: "frontdesk.uttara@medicore.com",
    badge: "FRONT_DESK",
  },
  {
    label: "Staff (Lab)",
    subtitle: "Uttara Branch",
    email: "lab.uttara@medicore.com",
    badge: "LAB",
  },
  {
    label: "Staff (Finance)",
    subtitle: "Uttara Branch",
    email: "finance.uttara@medicore.com",
    badge: "FINANCE",
  },
  {
    label: "Staff (Operations)",
    subtitle: "Dhanmondi Branch",
    email: "ops.dhanmondi@medicore.com",
    badge: "OPERATIONS",
  },
  {
    label: "Patient (Global)",
    subtitle: "MC-PT-1001",
    email: "patient.rafiq@medicore.com",
    badge: "PATIENT",
  },
];

const Login = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, user } = useSelector((state) => state.auth);

  const prefilledEmail = searchParams.get("email")?.trim() || "";
  const isOnboarding = searchParams.get("onboarding") === "1";

  const [identifier, setIdentifier] = useState(prefilledEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeDemoEmail, setActiveDemoEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (prefilledEmail && !identifier) {
      setIdentifier(prefilledEmail);
    }
  }, [prefilledEmail, identifier]);

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(getRoleHomePath(user), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const executeLogin = async (loginIdentifier, loginPassword, isDemo = false) => {
    setErrorMessage("");
    setSubmitting(true);
    if (isDemo) setActiveDemoEmail(loginIdentifier);

    try {
      const response = await api.post("/auth/login", {
        identifier: loginIdentifier.trim(),
        password: loginPassword,
      });

      const { user: loggedUser, accessToken, refreshToken } =
        response.data?.data || {};

      dispatch(
        setCredentials({
          user: loggedUser,
          accessToken,
          refreshToken,
        })
      );

      toast.success(`Welcome back, ${loggedUser.fullName}`);

      if (loggedUser.mustChangePassword) {
        navigate("/setup-password", { replace: true });
        return;
      }

      const targetPath = isDemo
        ? getRoleHomePath(loggedUser)
        : location.state?.from?.pathname || getRoleHomePath(loggedUser);
      navigate(targetPath, { replace: true });
    } catch (error) {
      const msg =
        error.response?.data?.message ||
        "Unable to sign in. Check your credentials and try again.";
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
      setActiveDemoEmail("");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setErrorMessage("Please enter your email or phone and password.");
      return;
    }
    await executeLogin(identifier, password, false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F6F5] px-4 py-10">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-teal-600/40 hover:bg-teal-50/50 hover:text-teal-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>
        </div>
        {/* Main Sign In Card */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-700 font-heading text-base font-bold text-white">
                M
              </div>
              <span className="font-heading text-lg font-bold text-slate-900">
                MediCore
              </span>
            </Link>
            <Link
              to="/register"
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
            >
              New patient? Register
            </Link>
          </div>

          <h1 className="mt-6 font-heading text-2xl font-bold text-slate-900">
            Sign in to your workspace
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Use your email or phone number to access your clinical portal.
          </p>

          {isOnboarding && (
            <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50/80 px-4 py-3 text-xs leading-relaxed text-teal-900">
              <span className="font-semibold">Account Onboarding:</span> Sign in
              with your email and the one-time temporary password from your
              welcome email. You will be guided immediately to set your personal
              password.
            </div>
          )}

          {errorMessage && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="login-identifier"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Email or Phone
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@medicore.com or +88017..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {submitting && !activeDemoEmail ? "Signing in..." : "Sign In"}
            </button>
          </form>
        </div>

        {/* 1-Click Evaluator Demo Login Panel */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-teal-700" />
              <h2 className="font-heading text-lg font-semibold text-slate-900">
                1-Click Evaluator Demo Panel
              </h2>
            </div>
            <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs text-slate-700">
              Password: Password@123
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Click any role below to sign in instantly and test its workspace.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((account) => {
              const isLoadingThis = submitting && activeDemoEmail === account.email;
              return (
                <button
                  key={account.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setIdentifier(account.email);
                    setPassword("Password@123");
                    executeLogin(account.email, "Password@123", true);
                  }}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-[#F3F6F5] px-4 py-3 text-left transition hover:border-teal-600 hover:bg-teal-50/40 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {isLoadingThis ? "Signing in..." : account.label}
                    </p>
                    <p className="truncate font-mono text-xs text-slate-500">
                      {account.email}
                    </p>
                  </div>
                  <span className="ml-2 shrink-0 rounded-md bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-teal-800 ring-1 ring-slate-200">
                    {account.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
