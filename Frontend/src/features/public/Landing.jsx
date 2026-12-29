import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  FlaskConical,
  HeartPulse,
  MapPin,
  Microscope,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
  TestTube2,
  X,
} from "lucide-react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import Loader from "../../components/ui/Loader.jsx";
import api from "../../services/api.js";
import {
  formatBDT,
  getRoleHomePath,
  groupDoctorSchedules,
} from "../../utils/formatters.js";

const PATIENT_BENEFITS = [
  {
    step: "01",
    title: "Confirmed Appointment Slots",
    description:
      "Select your preferred doctor, branch, and exact time slot online with zero double-booking.",
    icon: CalendarCheck,
  },
  {
    step: "02",
    title: "Live Waiting Room Updates",
    description:
      "Check current serial numbers and estimated wait times from home before heading to the clinic.",
    icon: Activity,
  },
  {
    step: "03",
    title: "Doctor-Verified Lab Reports",
    description:
      "Every diagnostic panel is analyzed accurately and reviewed by a specialist prior to digital release.",
    icon: FlaskConical,
  },
  {
    step: "04",
    title: "One Patient ID Everywhere",
    description:
      "Your single MC-PT health record connects consultations, prescriptions, and labs at any branch.",
    icon: Building2,
  },
];

const PATIENT_JOURNEY_STEPS = [
  {
    number: "01",
    title: "Choose Branch & Doctor",
    detail:
      "Compare BM&DC-verified specialists by center, consultation fee, and chamber hours before booking.",
    icon: Stethoscope,
  },
  {
    number: "02",
    title: "Confirm Your Time Slot",
    detail:
      "Lock a dedicated consultation time and receive your serial number right away with transparent fees.",
    icon: Clock,
  },
  {
    number: "03",
    title: "Track Turn & Complete Care",
    detail:
      "Follow live queue progress at the waiting room and complete recommended blood or imaging tests on site.",
    icon: Microscope,
  },
  {
    number: "04",
    title: "Download Verified Reports",
    detail:
      "View and print specialist-signed diagnostic reports and itemized billing receipts from your patient portal.",
    icon: FileCheck2,
  },
];

const PATIENT_SERVICES = [
  {
    title: "Specialist Consultations",
    subtitle: "Confirmed chambers with experienced BM&DC-verified doctors",
    icon: Stethoscope,
  },
  {
    title: "Live Queue Tracking",
    subtitle: "Real-time serial numbers & timely schedule delay updates",
    icon: Clock,
  },
  {
    title: "Digital Reports Vault",
    subtitle: "Sample-to-approval tracking and printable PDF lab reports",
    icon: FileCheck2,
  },
  {
    title: "Connected Diagnostics",
    subtitle: "Unified medical summary shared seamlessly across all centers",
    icon: ShieldCheck,
  },
];

const getDoctorInitials = (fullName = "") => {
  const cleaned = String(fullName).replace(/^dr\.?\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "DR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const Landing = () => {
  const { isAuthenticated, user } = useSelector((state) => state.auth);
  const { branches, loading: branchesLoading } = useSelector(
    (state) => state.branch
  );

  // Branch + Specialist directory state
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [selectedSpecialty, setSelectedSpecialty] = useState("");
  const [search, setSearch] = useState("");
  const [doctors, setDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(true);
  const [totalDoctorsCount, setTotalDoctorsCount] = useState(null);
  const [allSpecialties, setAllSpecialties] = useState([]);

  // Public diagnostic test catalog state
  const [tests, setTests] = useState([]);
  const [testsLoading, setTestsLoading] = useState(true);
  const [testSearch, setTestSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [showAllTests, setShowAllTests] = useState(false);

  // Load verified specialists directory with public filters
  useEffect(() => {
    let active = true;
    const loadDoctors = async () => {
      setDoctorsLoading(true);
      try {
        const res = await api.get("/appointments/doctors", {
          params: {
            ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
            ...(selectedSpecialty ? { specialization: selectedSpecialty } : {}),
            ...(search.trim() ? { search: search.trim() } : {}),
            limit: 12,
          },
        });
        if (!active) return;

        const payload = res.data?.data || {};
        const records = payload.records || [];
        setDoctors(records);

        // Preserve complete specialty filter list and baseline doctor count when unfiltered
        if (!selectedBranchId && !selectedSpecialty && !search.trim()) {
          const total = payload.pagination?.totalDocs ?? records.length;
          setTotalDoctorsCount(total);
          const uniqueSpecs = Array.from(
            new Set(records.map((d) => d.specialization).filter(Boolean))
          ).sort();
          setAllSpecialties(uniqueSpecs);
        }
      } catch (_error) {
        if (active) setDoctors([]);
      } finally {
        if (active) setDoctorsLoading(false);
      }
    };

    const timer = setTimeout(loadDoctors, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selectedBranchId, selectedSpecialty, search]);

  // Load active public diagnostic test catalog once for transparent fee discovery
  useEffect(() => {
    let active = true;
    const loadPublicTests = async () => {
      setTestsLoading(true);
      try {
        const res = await api.get("/diagnostics/tests");
        if (active) {
          setTests(Array.isArray(res.data?.data) ? res.data.data : []);
        }
      } catch (_error) {
        if (active) setTests([]);
      } finally {
        if (active) setTestsLoading(false);
      }
    };
    loadPublicTests();
    return () => {
      active = false;
    };
  }, []);

  const homePath = getRoleHomePath(user);
  const selectedBranch = branches.find((b) => b.id === selectedBranchId) || null;

  const branchCities = useMemo(() => {
    const cities = Array.from(
      new Set(branches.map((b) => b.city).filter(Boolean))
    );
    return cities.length > 0 ? cities.join(" · ") : "Dhaka · Rajshahi";
  }, [branches]);

  const testCategories = useMemo(() => {
    return Array.from(new Set(tests.map((t) => t.category).filter(Boolean))).sort();
  }, [tests]);

  const filteredTests = useMemo(() => {
    const query = testSearch.trim().toLowerCase();
    return tests.filter((t) => {
      if (selectedCategory && t.category !== selectedCategory) return false;
      if (!query) return true;
      return (
        t.name?.toLowerCase().includes(query) ||
        t.code?.toLowerCase().includes(query) ||
        t.category?.toLowerCase().includes(query) ||
        t.sampleType?.toLowerCase().includes(query)
      );
    });
  }, [tests, selectedCategory, testSearch]);

  const visibleTests =
    showAllTests || testSearch.trim() || selectedCategory
      ? filteredTests
      : filteredTests.slice(0, 6);

  const hasDoctorFilters = Boolean(
    selectedBranchId || selectedSpecialty || search.trim()
  );

  return (
    <div className="min-h-screen bg-[#F3F6F5] text-slate-800">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 font-heading text-base font-bold text-white shadow-sm ring-1 ring-teal-800/20">
              M
            </div>
            <div>
              <span className="font-heading text-lg font-bold tracking-tight text-slate-900">
                MediCore
              </span>
              <span className="ml-2 hidden rounded-full border border-teal-200/80 bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800 xl:inline">
                Diagnostic &amp; Healthcare Centers
              </span>
            </div>
          </Link>

          <nav
            aria-label="Primary sections"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 lg:flex"
          >
            <a href="#branches" className="transition hover:text-teal-700">
              Hospital Centers
            </a>
            <a href="#specialists" className="transition hover:text-teal-700">
              Doctors &amp; Hours
            </a>
            <a href="#diagnostics" className="transition hover:text-teal-700">
              Lab Test Fees
            </a>
            <a href="#workflow" className="transition hover:text-teal-700">
              Patient Guide
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            {isAuthenticated && user ? (
              <Link
                to={homePath}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
              >
                {user.role === "PATIENT" ? "My Patient Portal" : "My Portal"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="rounded-xl bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
                >
                  Patient Sign Up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-14 px-4 py-8 sm:px-6 sm:py-10">
        {/* Hero Overview */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-white to-[#EAF3F0] p-6 shadow-xs sm:p-10 lg:p-12">
          <div
            aria-hidden="true"
            className="bg-clinical-dots pointer-events-none absolute inset-0 opacity-70"
          />

          <div className="relative grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            {/* Hero Editorial Copy */}
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-200/80 bg-teal-50/90 px-3.5 py-1.5 text-xs font-semibold text-teal-800">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
                Trusted Hospital &amp; Diagnostic Network · BM&amp;DC Verified
              </div>

              <h1 className="mt-5 font-heading text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
                Compassionate Care &amp; Diagnostics Across Every MediCore Center
              </h1>

              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
                With one <span className="font-mono font-semibold text-slate-800">MC-PT</span>{" "}
                Patient ID across {branchCities}, reserve guaranteed consultation
                slots with verified specialists, monitor your live waiting room
                serial from home, and collect doctor-approved lab reports online.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#specialists"
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
                >
                  Find Doctors &amp; Book
                  <ArrowRight className="h-4 w-4" />
                </a>
                {isAuthenticated ? (
                  <Link
                    to={homePath}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    {user?.role === "PATIENT" ? "Go to My Patient Portal" : "Go to Dashboard"}
                  </Link>
                ) : (
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Create Patient Account
                  </Link>
                )}
                <a
                  href="#diagnostics"
                  className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-semibold text-teal-700 transition hover:text-teal-800"
                >
                  Check Lab Test Prices
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>

              {/* Hospital Trust Metrics */}
              <div className="mt-8 grid grid-cols-2 gap-3 border-t border-slate-200/80 pt-6 sm:grid-cols-4">
                <div>
                  <p className="font-heading text-2xl font-bold tabular-nums text-slate-900">
                    {branches.length || 3}
                  </p>
                  <p className="text-xs font-medium text-slate-500">
                    Hospital Centers
                  </p>
                </div>
                <div>
                  <p className="font-heading text-2xl font-bold tabular-nums text-slate-900">
                    {totalDoctorsCount ?? (doctors.length || "—")}
                  </p>
                  <p className="text-xs font-medium text-slate-500">
                    Verified Specialists
                  </p>
                </div>
                <div>
                  <p className="font-heading text-2xl font-bold tabular-nums text-slate-900">
                    {testsLoading ? "—" : tests.length}
                  </p>
                  <p className="text-xs font-medium text-slate-500">
                    Diagnostic Tests
                  </p>
                </div>
                <div>
                  <p className="font-heading text-2xl font-bold text-teal-700">
                    Live
                  </p>
                  <p className="text-xs font-medium text-slate-500">
                    Waiting Room Updates
                  </p>
                </div>
              </div>
            </div>

            {/* Patient Experience Snapshot Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-teal-900/10 bg-white/95 p-5 shadow-lg shadow-slate-900/[0.04]">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                  <div className="flex items-center gap-2">
                    <HeartPulse className="h-4 w-4 text-teal-700" />
                    <span className="font-heading text-sm font-bold text-slate-900">
                      Patient Care Experience
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Seamless Care
                  </span>
                </div>

                {/* Unified Patient ID Pass */}
                <div className="mt-4 rounded-xl bg-gradient-to-br from-teal-900 to-teal-800 p-4 text-white">
                  <div className="flex items-center justify-between text-xs text-teal-100">
                    <span className="font-medium uppercase tracking-wider">
                      MediCore Patient ID
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-medium text-white">
                      All Branches
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-lg font-bold tracking-wider">
                    MC-PT-XXXX
                  </p>
                  <p className="mt-1 text-xs text-teal-100">
                    One lifetime ID for consultations &amp; reports across Uttara, Dhanmondi &amp; Rajshahi.
                  </p>
                </div>

                {/* Live Waiting Room Serial Preview */}
                <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-[#F7FAF9] p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      Live Waiting Room Serial
                    </span>
                    <span className="font-mono font-semibold text-teal-700">
                      Est. ~10m wait
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2 py-1.5 font-medium text-emerald-800">
                      #01 Done
                    </div>
                    <div className="rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 font-semibold text-sky-800">
                      #02 Seeing
                    </div>
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 font-medium text-amber-800">
                      #03 Your Turn
                    </div>
                  </div>
                </div>

                {/* 4-Step Lab Report Transparency */}
                <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-white p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      Lab Report Verification
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Doctor Approved
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px] font-medium text-slate-600">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">
                      Ordered
                    </span>
                    <span className="text-slate-300">→</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">
                      Sample
                    </span>
                    <span className="text-slate-300">→</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">
                      In Lab
                    </span>
                    <span className="text-slate-300">→</span>
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                      Ready
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Patient Benefits */}
        <section
          aria-label="Patient benefits"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {PATIENT_BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-teal-300/80"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200/60">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-400">
                    {item.step}
                  </span>
                </div>
                <h2 className="mt-3.5 font-heading text-base font-bold text-slate-900">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {item.description}
                </p>
              </div>
            );
          })}
        </section>

        {/* Active Branches */}
        <section id="branches" className="scroll-mt-24">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                Our Locations
              </span>
              <h2 className="mt-1 font-heading text-2xl font-bold text-slate-900">
                MediCore Hospital &amp; Diagnostic Centers
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Select a nearby branch to view available specialists and consultation hours.
              </p>
            </div>
            {selectedBranchId && (
              <button
                type="button"
                onClick={() => setSelectedBranchId("")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-100"
              >
                <X className="h-3.5 w-3.5" />
                Show all branches
              </button>
            )}
          </div>

          {branchesLoading && branches.length === 0 ? (
            <Loader label="Loading hospital centers..." />
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {branches.map((branch) => {
                const isSelected = selectedBranchId === branch.id;
                return (
                  <button
                    key={branch.id}
                    type="button"
                    onClick={() =>
                      setSelectedBranchId(isSelected ? "" : branch.id)
                    }
                    className={`group flex flex-col justify-between rounded-2xl border p-6 text-left shadow-xs transition ${
                      isSelected
                        ? "border-teal-600 bg-teal-50/50 ring-1 ring-teal-600"
                        : "border-slate-200/80 bg-white hover:border-teal-300/80"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                          {branch.code}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          {branch.city}
                        </span>
                      </div>
                      <h3 className="mt-3.5 font-heading text-lg font-bold text-slate-900">
                        {branch.name}
                      </h3>
                      <p className="mt-2 flex items-start gap-2 text-sm text-slate-600">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <span>{branch.address}</span>
                      </p>
                      <p className="mt-2 flex items-center gap-2 font-mono text-xs text-slate-600">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>{branch.phone}</span>
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold">
                      <span
                        className={
                          isSelected
                            ? "text-teal-800"
                            : "text-teal-700 group-hover:text-teal-800"
                        }
                      >
                        {isSelected
                          ? "Active filter — Click to clear"
                          : "View doctors at this center"}
                      </span>
                      <ArrowRight
                        className={`h-3.5 w-3.5 transition ${
                          isSelected
                            ? "text-teal-800"
                            : "text-teal-700 group-hover:translate-x-0.5"
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Verified Specialists Directory */}
        <section id="specialists" className="scroll-mt-24">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                Consult Our Doctors
              </span>
              <h2 className="mt-1 font-heading text-2xl font-bold text-slate-900">
                Verified Specialists
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Browse BM&amp;DC-verified physicians, chamber schedules, and consultation fees.
              </p>
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search doctor or specialty..."
                className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>
          </div>

          {/* Interactive Specialty Pills & Active Filter Summary */}
          {(allSpecialties.length > 0 || hasDoctorFilters) && (
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSpecialty("")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  !selectedSpecialty
                    ? "bg-teal-700 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:text-teal-800"
                }`}
              >
                All Specialties
              </button>
              {allSpecialties.map((spec) => {
                const active = selectedSpecialty === spec;
                return (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => setSelectedSpecialty(active ? "" : spec)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-teal-700 text-white shadow-xs"
                        : "border border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:text-teal-800"
                    }`}
                  >
                    {spec}
                  </button>
                );
              })}

              {selectedBranch && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800">
                  Center: {selectedBranch.name}
                  <button
                    type="button"
                    aria-label="Clear branch filter"
                    onClick={() => setSelectedBranchId("")}
                    className="rounded-full p-0.5 hover:bg-teal-200/60"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {hasDoctorFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBranchId("");
                    setSelectedSpecialty("");
                    setSearch("");
                  }}
                  className="ml-auto text-xs font-semibold text-slate-500 underline-offset-2 hover:text-teal-700 hover:underline"
                >
                  Clear all filters
                </button>
              )}
            </div>
          )}

          {doctorsLoading ? (
            <Loader label="Loading specialists..." />
          ) : doctors.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-600">
                No verified doctors matched your current filter.
              </p>
              {hasDoctorFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBranchId("");
                    setSelectedSpecialty("");
                    setSearch("");
                  }}
                  className="mt-3 rounded-lg border border-teal-700 px-4 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {doctors.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs transition hover:border-teal-300/80"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-50 font-heading text-sm font-bold text-teal-800 ring-1 ring-teal-200/70">
                          {getDoctorInitials(doc.user?.fullName)}
                        </div>
                        <div>
                          <h3 className="font-heading text-lg font-bold text-slate-900">
                            {doc.user?.fullName}
                          </h3>
                          <p className="text-xs font-semibold text-teal-700">
                            {doc.specialization}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-700">
                        {doc.bmdcRegistration}
                      </span>
                      <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-700">
                        {formatBDT(doc.consultationFee)}
                      </span>
                      {doc.slotDurationMin && (
                        <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                          {doc.slotDurationMin}m consultation
                        </span>
                      )}
                    </div>

                    {doc.qualifications?.length > 0 && (
                      <p className="mt-3 text-xs leading-relaxed text-slate-600">
                        {doc.qualifications.join(" · ")}
                      </p>
                    )}

                    {doc.schedules?.length > 0 && (
                      <div className="mt-3.5 space-y-2 rounded-xl border border-slate-100 bg-[#F7FAF9] p-3">
                        {groupDoctorSchedules(doc.schedules).map((shift) => (
                          <div
                            key={shift.key}
                            className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-slate-200/70 pt-2 text-xs text-slate-600 first:border-t-0 first:pt-0"
                          >
                            <span className="font-medium text-slate-700">
                              {shift.branchName} · {shift.daysLabel}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs text-slate-600">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              {shift.startTime}–{shift.endTime}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 pt-1">
                    <Link
                      to={
                        user?.role === "PATIENT"
                          ? `/patient/book/${doc.id}`
                          : "/login"
                      }
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-teal-700 bg-white px-4 py-2.5 text-sm font-semibold text-teal-700 transition hover:bg-teal-700 hover:text-white"
                    >
                      {user?.role === "PATIENT"
                        ? "Book Appointment"
                        : "Sign in to Book"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Public Diagnostic Lab Catalog */}
        <section id="diagnostics" className="scroll-mt-24">
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8">
            <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                  Transparent Lab Pricing
                </span>
                <h2 className="mt-1 font-heading text-2xl font-bold text-slate-900">
                  Diagnostic Test Directory
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Check sample requirements, report delivery times, and standard test fees before your visit.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={testSearch}
                  onChange={(e) => setTestSearch(e.target.value)}
                  placeholder="Search test, code, or sample..."
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>
            </div>

            {testCategories.length > 0 && (
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    !selectedCategory
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-[#F7FAF9] text-slate-600 hover:border-teal-300 hover:text-teal-800"
                  }`}
                >
                  All Categories ({tests.length})
                </button>
                {testCategories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(active ? "" : cat)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-teal-700 text-white"
                          : "border border-slate-200 bg-[#F7FAF9] text-slate-600 hover:border-teal-300 hover:text-teal-800"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}

            {testsLoading ? (
              <Loader label="Loading diagnostic test catalog..." />
            ) : filteredTests.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-[#F7FAF9] p-8 text-center text-sm text-slate-500">
                No diagnostic tests matched your filter.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {visibleTests.map((test) => (
                    <div
                      key={test.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-[#F8FBFA] p-4 transition hover:border-teal-300/80 hover:bg-white"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                            {test.code}
                          </span>
                          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                            {test.category}
                          </span>
                        </div>
                        <h3 className="mt-2.5 font-heading text-base font-bold text-slate-900">
                          {test.name}
                        </h3>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <TestTube2 className="h-3.5 w-3.5 text-teal-700" />
                            {test.sampleType}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            ~{test.turnaroundHours}h
                          </span>
                        </div>
                        <span className="font-mono text-sm font-bold tabular-nums text-emerald-700">
                          {formatBDT(test.price)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {filteredTests.length > 6 && !testSearch.trim() && !selectedCategory && (
                  <div className="mt-5 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAllTests((prev) => !prev)}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      {showAllTests
                        ? "Show fewer tests"
                        : `View all ${filteredTests.length} diagnostic tests`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Patient Care Journey */}
        <section id="workflow" className="scroll-mt-24">
          <div className="mb-6">
            <span className="text-xs font-semibold uppercase tracking-wider text-teal-700">
              Patient Care Guide
            </span>
            <h2 className="mt-1 font-heading text-2xl font-bold text-slate-900">
              How Your MediCore Visit Works
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              A clear, predictable experience from selecting your doctor to collecting verified reports.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {PATIENT_JOURNEY_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.number}
                  className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-mono text-xs font-bold text-teal-800">
                      STEP {step.number}
                    </span>
                    <Icon className="h-5 w-5 text-teal-700" />
                  </div>
                  <h3 className="mt-4 font-heading text-base font-bold text-slate-900">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {step.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Patient Services & Portal CTA Banner */}
        <section className="rounded-3xl bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900 p-6 text-white shadow-sm sm:p-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-teal-100">
                <HeartPulse className="h-3.5 w-3.5" />
                Patient Services &amp; Portal
              </span>
              <h2 className="mt-3 font-heading text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Your Health Record, Appointments &amp; Lab Reports in One Place
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-teal-100 sm:text-base">
                Register once for a lifetime MediCore Patient ID to book specialist
                consultations across every branch, monitor live queue updates from
                your phone, and download verified reports anytime.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                {isAuthenticated ? (
                  <Link
                    to={homePath}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-teal-900 transition hover:bg-teal-50"
                  >
                    Open My Portal
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-teal-900 transition hover:bg-teal-50"
                    >
                      <CreditCard className="h-4 w-4" />
                      Create Patient Account
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
                    >
                      Patient Sign In
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-6">
              {PATIENT_SERVICES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs"
                  >
                    <Icon className="h-5 w-5 text-teal-200" />
                    <h3 className="mt-2.5 font-heading text-sm font-bold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-teal-100/90">
                      {item.subtitle}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Clean Hospital Footer */}
      <footer className="mt-10 border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 font-heading text-sm font-bold text-white">
              M
            </div>
            <div>
              <p className="font-heading font-bold text-slate-900">
                MediCore Healthcare &amp; Diagnostics
              </p>
              <p className="text-xs text-slate-500">
                Serving Patients Across {branchCities}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-500">
            <a href="#branches" className="hover:text-teal-700">
              Hospital Centers
            </a>
            <a href="#specialists" className="hover:text-teal-700">
              Doctors &amp; Hours
            </a>
            <a href="#diagnostics" className="hover:text-teal-700">
              Lab Test Fees
            </a>
            <Link to="/login" className="hover:text-teal-700">
              Patient Sign In
            </Link>
            <Link to="/register" className="hover:text-teal-700">
              Patient Sign Up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
