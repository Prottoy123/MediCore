import { useEffect, useState } from "react";
import { ArrowLeft, Eye, EyeOff, ShieldCheck, UserPlus } from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api.js";
import { setCredentials } from "../../store/slices/authSlice.js";
import { getLocalTodayDate, getRoleHomePath } from "../../utils/formatters.js";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const Register = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useSelector((state) => state.auth);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    dateOfBirth: "",
    gender: "",
    bloodGroup: "",
    emergencyContact: "",
    address: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(getRoleHomePath(user), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");

    if (form.fullName.trim().length < 2) {
      setErrorMessage("Full name must be at least 2 characters.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }
    if (form.phone.trim().length < 10) {
      setErrorMessage("Please enter a valid phone number (min 10 digits).");
      return;
    }
    if (form.password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        password: form.password,
        ...(form.dateOfBirth ? { dateOfBirth: form.dateOfBirth } : {}),
        ...(form.gender ? { gender: form.gender } : {}),
        ...(form.bloodGroup ? { bloodGroup: form.bloodGroup } : {}),
        ...(form.emergencyContact.trim()
          ? { emergencyContact: form.emergencyContact.trim() }
          : {}),
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
      };

      const response = await api.post("/auth/register", payload);
      const { user: createdUser, accessToken, refreshToken } =
        response.data?.data || {};

      dispatch(
        setCredentials({
          user: createdUser,
          accessToken,
          refreshToken,
        })
      );

      const code = createdUser?.patientProfile?.patientCode;
      toast.success(
        code
          ? `Registered! Your Unified Patient ID is ${code}`
          : "Patient account created successfully."
      );
      navigate("/patient/dashboard", { replace: true });
    } catch (error) {
      setErrorMessage(
        error.response?.data?.message ||
          "Registration failed. Please verify your details."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F6F5] px-4 py-10">
      <div className="w-full max-w-xl space-y-4">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-teal-600/40 hover:bg-teal-50/50 hover:text-teal-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>
        </div>
        <div className="w-full rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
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
            to="/login"
            className="text-xs font-semibold text-teal-700 hover:text-teal-800"
          >
            Already registered? Sign in
          </Link>
        </div>

        <div className="mt-6">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Patient Self-Registration
          </span>
          <h1 className="mt-2 font-heading text-2xl font-bold text-slate-900">
            Create your Unified Patient Account
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Receive a single Patient ID valid across every MediCore branch.
          </p>
        </div>

        {errorMessage && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Full Name *
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={handleChange("fullName")}
                placeholder="e.g., Ariful Haque"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Email Address *
              </label>
              <input
                type="email"
                value={form.email}
                onChange={handleChange("email")}
                placeholder="name@example.com"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Phone Number *
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={handleChange("phone")}
                placeholder="+8801712345678"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-mono text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Password * (min 8 characters)
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? "text" : "password"}
                  value={form.password}
                  onChange={handleChange("password")}
                  placeholder="At least 8 characters"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-10 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  required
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

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Date of Birth
              </label>
              <input
                type="date"
                max={getLocalTodayDate()}
                value={form.dateOfBirth}
                onChange={handleChange("dateOfBirth")}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Gender
                </label>
                <select
                  value={form.gender}
                  onChange={handleChange("gender")}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                >
                  <option value="">Select</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Blood Group
                </label>
                <select
                  value={form.bloodGroup}
                  onChange={handleChange("bloodGroup")}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                >
                  <option value="">Select</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Emergency Contact
              </label>
              <input
                type="tel"
                value={form.emergencyContact}
                onChange={handleChange("emergencyContact")}
                placeholder="+88017..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-mono text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Address
              </label>
              <input
                type="text"
                value={form.address}
                onChange={handleChange("address")}
                placeholder="City / Area"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? "Creating account..." : "Create Patient Account"}
          </button>
        </form>
        </div>
      </div>
    </div>
  );
};

export default Register;
