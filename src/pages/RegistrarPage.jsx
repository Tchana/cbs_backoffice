import { useCallback, useEffect, useState } from "react";
import Header from "../components/common/Header";
import AcademicYearsTab from "../components/registrar/AcademicYearsTab";
import AttendanceTab from "../components/registrar/AttendanceTab";
import RegistrationsTab from "../components/registrar/RegistrationsTab";
import { ErrorText, primaryButton, secondaryButton } from "../components/registrar/ui";
import { isAdmin } from "../lib/auth";
import { getAcademicYears } from "../services/RegistrarManagement";

const RegistrarPage = () => {
  const admin = isAdmin();
  const tabs = admin
    ? [["registrations", "Registrations"], ["attendance", "Attendance"], ["years", "Academic years"]]
    : [["attendance", "Attendance"]];
  const [tab, setTab] = useState(tabs[0][0]);
  const [years, setYears] = useState(null);
  const [error, setError] = useState("");

  const loadYears = useCallback(async () => setYears(await getAcademicYears()), []);

  useEffect(() => {
    if (admin) loadYears().catch((e) => setError(e.message));
  }, [admin, loadYears]);

  return (
    <div className="flex-1 overflow-auto relative z-10">
      <Header title={admin ? "Students & Fees" : "Attendance"} />
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-6 lg:px-8">
        {tabs.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" className={tab === key ? primaryButton : secondaryButton} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <ErrorText>{error}</ErrorText>
        {tab === "attendance" && <AttendanceTab />}
        {tab === "registrations" && years && <RegistrationsTab years={years} />}
        {tab === "years" && years && <AcademicYearsTab years={years} onChanged={loadYears} />}
      </main>
    </div>
  );
};

export default RegistrarPage;
