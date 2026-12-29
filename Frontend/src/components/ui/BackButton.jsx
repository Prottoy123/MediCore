import { ArrowLeft } from "lucide-react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { getRoleHomePath } from "../../utils/formatters.js";

const BackButton = ({ fallbackPath, label = "Back", className = "" }) => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useSelector((state) => state.auth);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    const target =
      fallbackPath || (isAuthenticated ? getRoleHomePath(user) : "/");
    navigate(target);
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-xs transition hover:border-teal-600/40 hover:bg-teal-50/50 hover:text-teal-800 ${className}`}
    >
      <ArrowLeft className="h-4 w-4" />
      <span>{label}</span>
    </button>
  );
};

export default BackButton;
