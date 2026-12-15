import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { RECORDS_CHANGED } from "../measurementApi";

interface SavedSupplement {
  supp_id: number;
  product_name: string;
}

interface TodayMeal {
  log_id: number;
  food_name: string;
}

const card = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "16px", marginBottom: "14px" };
const row = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", padding: "8px 0", fontSize: "15px" };

export default function KidneyCdssPage() {
  const { token } = useAuth();
  const [supplements, setSupplements] = useState<SavedSupplement[]>([]);
  const [meals, setMeals] = useState<TodayMeal[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const load = async () => {
      try {
        const [savedSupplements, todayMeals] = await Promise.all(
          ["/api/kidney/supplements", "/api/kidney/meals/today"].map(async (url) => {
            const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
            if (!res.ok) throw new Error();
            return (await res.json()).items ?? [];
          }),
        );
        if (cancelled) return;
        setSupplements(savedSupplements);
        setMeals(todayMeals);
        setError("");
      } catch {
        if (!cancelled) setError("저장된 기록을 불러오지 못했어요.");
      }
    };
    void load();
    window.addEventListener(RECORDS_CHANGED, load);
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      window.removeEventListener(RECORDS_CHANGED, load);
      window.removeEventListener("focus", load);
    };
  }, [token]);

  const remove = async (url: string, apply: (items: never[]) => void) => {
    try {
      const res = await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error();
      apply((await res.json()).items ?? []);
      setError("");
    } catch {
      setError("기록을 삭제하지 못했어요.");
    }
  };

  return (
    <div style={{ padding: "16px", maxWidth: "560px", margin: "0 auto", paddingBottom: "96px" }}>
      <div style={{ ...row, marginBottom: "12px" }}>
        <h2 style={{ margin: 0, fontSize: "21px" }}>내 신장 · 맞춤 식단</h2>
        <Link to="/home">← 홈</Link>
      </div>

      <section style={{ ...card, background: "#f8fafc", border: "1.5px solid #94a3b8" }} role="status">
        <strong style={{ fontSize: "18px" }}>분석 기능 미제공</strong>
        <p style={{ margin: "8px 0 0", lineHeight: 1.6 }}>
          신장 예측, 약물 상호작용 점검, 맞춤 식단 추천을 제공하지 않습니다.
          약이나 식단을 바꾸기 전에는 의사·약사와 상의하세요.
        </p>
      </section>

      {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}

      <section style={card}>
        <strong>저장된 영양제 ({supplements.length}건)</strong>
        {supplements.map((item) => (
          <div key={item.supp_id} style={row}>
            <span>{item.product_name}</span>
            <button type="button" onClick={() => void remove(`/api/kidney/supplements/${item.supp_id}`, setSupplements)}>삭제</button>
          </div>
        ))}
      </section>

      <section style={card}>
        <strong>오늘 기록된 식단 ({meals.length}건)</strong>
        {meals.map((item) => (
          <div key={item.log_id} style={row}>
            <span>{item.food_name}</span>
            <button type="button" onClick={() => void remove(`/api/kidney/meals/${item.log_id}`, setMeals)}>삭제</button>
          </div>
        ))}
      </section>
    </div>
  );
}
