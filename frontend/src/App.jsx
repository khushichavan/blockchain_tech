import { useEffect, useMemo, useState } from "react";
import { createPatient, getHealth, getPatients, verifyPatient } from "./api";

const initialForm = {
  name: "",
  age: "",
  condition: "",
  notes: ""
};

function App() {
  const [patients, setPatients] = useState([]);
  const [health, setHealth] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [verifyingId, setVerifyingId] = useState("");
  const [verification, setVerification] = useState({});

  async function loadAll() {
    setLoading(true);
    setError("");
    try {
      const [patientsRes, healthRes] = await Promise.all([getPatients(), getHealth()]);
      setPatients(patientsRes.items || []);
      setHealth(healthRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const healthRes = await getHealth();
        setHealth(healthRes);
      } catch {
        // Keep last known health in UI when polling fails.
      }
    }, 8000);

    return () => clearInterval(timer);
  }, []);

  const stats = useMemo(() => {
    const total = patients.length;
    const uniqueConditions = new Set(patients.map((p) => p.condition.toLowerCase())).size;
    const today = new Date().toISOString().slice(0, 10);
    const todaysEntries = patients.filter((p) => p.createdAt.startsWith(today)).length;
    return { total, uniqueConditions, todaysEntries };
  }, [patients]);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setFeedback("");

    try {
      await createPatient({
        ...form,
        age: Number(form.age)
      });
      setFeedback("Patient added and anchored on blockchain.");
      setForm(initialForm);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(id) {
    setVerifyingId(id);
    setError("");
    try {
      const result = await verifyPatient(id);
      setVerification((prev) => ({ ...prev, [id]: result }));
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifyingId("");
    }
  }

  const chainConfigured = Boolean(health?.blockchain?.configured);
  const chainReason = health?.blockchain?.reason || "";

  return (
    <div className="page-shell">
      <div className="bg-orb orb-a" />
      <div className="bg-orb orb-b" />

      <main className="container">
        <header className="hero">
          <div>
            <p className="eyebrow">Patient Data Management</p>
            <h1>MedLedger Mini</h1>
            <p className="subtext">
              A lightweight dashboard to manage patient records with blockchain-backed integrity.
            </p>
            <button className="refresh-btn" onClick={loadAll} disabled={loading}>
              {loading ? "Refreshing..." : "Refresh Data"}
            </button>
          </div>
          <div className={`status-pill ${chainConfigured ? "ok" : "bad"}`}>
            {chainConfigured ? "Blockchain Connected" : "Blockchain Not Configured"}
          </div>
        </header>

        <section className="stats-grid">
          <article className="stat-card">
            <h2>Total Records</h2>
            <p>{stats.total}</p>
          </article>
          <article className="stat-card">
            <h2>Conditions Tracked</h2>
            <p>{stats.uniqueConditions}</p>
          </article>
          <article className="stat-card">
            <h2>Added Today</h2>
            <p>{stats.todaysEntries}</p>
          </article>
        </section>

        <section className="content-grid">
          <article className="panel">
            <h3>Add New Patient</h3>
            <form onSubmit={handleSubmit} className="form-grid">
              <label>
                Full Name
                <input
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  placeholder="John Doe"
                  required
                />
              </label>

              <label>
                Age
                <input
                  name="age"
                  type="number"
                  min="1"
                  value={form.age}
                  onChange={handleChange}
                  placeholder="35"
                  required
                />
              </label>

              <label>
                Condition
                <input
                  name="condition"
                  value={form.condition}
                  onChange={handleChange}
                  placeholder="Hypertension"
                  required
                />
              </label>

              <label className="full-width">
                Clinical Notes
                <textarea
                  name="notes"
                  value={form.notes}
                  onChange={handleChange}
                  rows="4"
                  placeholder="Medication plan, allergy notes, follow-up schedule..."
                />
              </label>

              <button type="submit" disabled={submitting || !chainConfigured}>
                {submitting ? "Saving..." : "Save Patient + Anchor On-Chain"}
              </button>
            </form>

            {!chainConfigured && (
              <p className="hint">
                {chainReason ||
                  "Deploy the contract first. Backend must expose a valid contract address."}
              </p>
            )}
          </article>

          <article className="panel">
            <h3>Patient Records</h3>

            {loading ? <p className="muted">Loading records...</p> : null}

            {!loading && patients.length === 0 ? (
              <p className="muted">No patients yet. Add your first record from the form.</p>
            ) : null}

            {!loading && patients.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Condition</th>
                      <th>Age</th>
                      <th>On-chain</th>
                    </tr>
                  </thead>
                  <tbody>
                    {patients.map((patient) => {
                      const result = verification[patient.id];
                      return (
                        <tr key={patient.id}>
                          <td>
                            <strong>{patient.name}</strong>
                            <div className="cell-sub">{new Date(patient.createdAt).toLocaleString()}</div>
                          </td>
                          <td>{patient.condition}</td>
                          <td>{patient.age}</td>
                          <td>
                            <button
                              className="verify-btn"
                              onClick={() => handleVerify(patient.id)}
                              disabled={verifyingId === patient.id}
                            >
                              {verifyingId === patient.id ? "Checking..." : "Verify"}
                            </button>
                            {result ? (
                              <div className={`badge ${result.isValid ? "ok" : "bad"}`}>
                                {result.isValid ? "Valid" : "Mismatch"}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </article>
        </section>

        {feedback ? <p className="feedback ok">{feedback}</p> : null}
        {error ? <p className="feedback bad">{error}</p> : null}
      </main>
    </div>
  );
}

export default App;
