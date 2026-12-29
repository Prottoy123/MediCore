import { useEffect, useRef, useState } from "react";
import { Loader2, Search, UserCheck } from "lucide-react";
import api from "../../services/api.js";

/**
 * Reusable debounced patient search autocomplete for staff/admin modals.
 * Allows selecting a patient by name, phone, or MC-PT code above manual code entry.
 */
const PatientLookupInput = ({
  onSelectPatient,
  selectedCode = "",
  placeholder = "Search patient by name, phone, or MC-PT code...",
}) => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    if (!selectedCode) {
      setSelectedLabel("");
    }
  }, [selectedCode]);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return undefined;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.get("/appointments/patients/search", {
          params: { q: trimmed },
        });
        const payload = res.data?.data;
        const list = Array.isArray(payload)
          ? payload
          : payload?.records || [];
        if (active) {
          setResults(list);
          setOpen(true);
        }
      } catch (_error) {
        if (active) setResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const handleSelect = (patient) => {
    setSelectedLabel(`${patient.fullName} (${patient.patientCode})`);
    setQuery("");
    setResults([]);
    setOpen(false);
    onSelectPatient?.(patient);
  };

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
        Quick Patient Lookup
      </label>
      <div className="relative mt-1.5">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length >= 2) {
              setOpen(true);
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
        />
        {searching && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-teal-700" />
        )}
      </div>

      {selectedLabel && (
        <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
          <UserCheck className="h-3.5 w-3.5" />
          <span>Selected: {selectedLabel}</span>
        </p>
      )}

      {open && query.trim().length >= 2 && (
        <div className="absolute z-40 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {searching && results.length === 0 ? (
            <p className="px-3.5 py-3 text-xs text-slate-500">
              Searching patients...
            </p>
          ) : results.length === 0 ? (
            <p className="px-3.5 py-3 text-xs text-slate-500">
              No matching patients found. You can still type the Patient Code
              below.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {results.map((patient) => (
                <li key={patient.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(patient)}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-teal-50/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {patient.fullName}
                      </p>
                      <p className="truncate font-mono text-xs text-slate-500">
                        {patient.phone}
                        {patient.bloodGroup ? ` · ${patient.bloodGroup}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-teal-50 px-2 py-0.5 font-mono text-xs font-semibold text-teal-800">
                      {patient.patientCode}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default PatientLookupInput;
