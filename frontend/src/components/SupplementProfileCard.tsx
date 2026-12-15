import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, ExternalLink, Pill, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { useAuth } from "../auth/useAuth";

export interface SavedSupplementItem {
  supp_id: number;
  product_name: string;
  potassium_mg: number;
  phosphorus_mg: number;
  sodium_mg: number;
  magnesium_mg: number;
  protein_g: number;
  nephrotoxic_flags?: string;
  raw_ocr_text?: string;
  created_at?: string | null;
}

function formatNutrientChips(item: SavedSupplementItem): string[] {
  const chips: string[] = [];
  if (item.potassium_mg > 0) chips.push(`칼륨 ${Math.round(item.potassium_mg)}mg`);
  if (item.phosphorus_mg > 0) chips.push(`인 ${Math.round(item.phosphorus_mg)}mg`);
  if (item.sodium_mg > 0) chips.push(`나트륨 ${Math.round(item.sodium_mg)}mg`);
  if (item.magnesium_mg > 0) chips.push(`마그네슘 ${Math.round(item.magnesium_mg)}mg`);
  if (item.protein_g > 0) chips.push(`단백질 ${item.protein_g}g`);
  return chips;
}

export default function SupplementProfileCard() {
  const { token } = useAuth();
  const [items, setItems] = useState<SavedSupplementItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [productName, setProductName] = useState("");
  const [rawText, setRawText] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    fetch("/api/kidney/supplements", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("조회 실패"))))
      .then((data) => {
        if (!cancelled) {
          setItems(Array.isArray(data?.items) ? data.items : []);
          setError("");
        }
      })
      .catch(() => {
        if (!cancelled) setError("저장된 건기식 목록을 불러오지 못했어요.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!token || saving) return;
    const pname = productName.trim();
    const rtext = rawText.trim();
    if (!pname) {
      setError("건기식 제품명을 입력해 주세요. (예: 알티지 오메가3, 홍삼)");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/kidney/supplements", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          product_name: pname,
          raw_ocr_text: rtext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "저장에 실패했어요.");
      }
      setItems(Array.isArray(data?.items) ? data.items : []);
      setProductName("");
      setRawText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "건기식 저장 중 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(suppId: number) {
    if (!token) return;
    setError("");
    try {
      const res = await fetch(`/api/kidney/supplements/${suppId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data?.items)) {
        setItems(data.items);
      }
    } catch {
      setError("건기식을 삭제하지 못했어요.");
    }
  }

  async function handleCopyShareList() {
    if (items.length === 0) return;
    const lines = [
      "[FITIF 내 복용 건기식 리스트]",
      ...items.map((item, idx) => {
        const chips = formatNutrientChips(item);
        const detail = chips.length > 0 ? ` (${chips.join(", ")})` : item.raw_ocr_text ? ` (${item.raw_ocr_text})` : "";
        return `${idx + 1}. ${item.product_name}${detail}`;
      }),
      "※ 개인 건강 수치(eGFR 등)는 제외된 공유용 목록입니다.",
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setError("클립보드 복사에 실패했어요.");
    }
  }

  return (
    <section
      aria-labelledby="profile-supplements-title"
      style={{
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        borderRadius: "16px",
        padding: "16px",
        margin: "16px 0",
        boxShadow: "0 2px 8px rgba(15, 23, 42, 0.04)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Pill size={19} color="#0f766e" aria-hidden="true" />
          <h2 id="profile-supplements-title" style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
            내 건기식 리스트 ({items.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyShareList()}
          disabled={items.length === 0}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "6px 10px",
            borderRadius: "8px",
            border: "1px solid #cbd5e1",
            background: copied ? "#ecfdf5" : "#f8fafc",
            color: copied ? "#047857" : items.length === 0 ? "#94a3b8" : "#334155",
            fontSize: "12px",
            fontWeight: 700,
            cursor: items.length === 0 ? "not-allowed" : "pointer",
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "복사됨" : "조합 공유용 복사"}
        </button>
      </div>

      <p style={{ margin: "0 0 12px 0", fontSize: "12.5px", color: "#64748b", lineHeight: 1.45 }}>
        여기에 등록한 건기식은 <strong>기록용</strong>으로만 저장됩니다. 처방약 교차 검사와 영양 한도 분석은 제공하지 않으니 함께 복용해도 되는지 의사·약사와 상의하세요.
      </p>

      <form onSubmit={(e) => void handleAdd(e)} style={{ display: "grid", gap: "8px", marginBottom: "14px" }}>
        <label style={{ display: "grid", gap: "4px", fontSize: "12px", fontWeight: 700, color: "#334155" }}>
          건기식 · 제품명 (필수)
          <input
            type="text"
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
            placeholder="예: 알티지 오메가3, 정관장 홍삼, 노니"
            maxLength={120}
            style={{
              padding: "9px 11px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              fontSize: "13.5px",
              color: "#0f172a",
            }}
          />
        </label>

        <label style={{ display: "grid", gap: "4px", fontSize: "12px", fontWeight: 700, color: "#334155" }}>
          영양 함량 · 원재료 (선택 / 추후 라벨 OCR 자동입력)
          <input
            type="text"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="예: 칼륨 500mg, 인 200mg, 녹차추출물 (비워두고 저장 가능)"
            maxLength={1000}
            style={{
              padding: "9px 11px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              fontSize: "13.5px",
              color: "#0f172a",
            }}
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          style={{
            display: "inline-flex",
            justifyContent: "center",
            alignItems: "center",
            gap: "6px",
            padding: "10px 12px",
            borderRadius: "10px",
            border: "none",
            background: "#0f766e",
            color: "#ffffff",
            fontSize: "13.5px",
            fontWeight: 700,
            cursor: saving ? "wait" : "pointer",
          }}
        >
          <Plus size={16} />
          {saving ? "저장 중..." : "건기식 카드 추가"}
        </button>
      </form>

      {error && (
        <p role="alert" style={{ margin: "0 0 10px 0", fontSize: "12.5px", color: "#b91c1c", fontWeight: 600 }}>
          {error}
        </p>
      )}

      {loading ? (
        <p style={{ margin: "8px 0", fontSize: "13px", color: "#64748b" }}>건기식 목록을 불러오는 중입니다...</p>
      ) : items.length === 0 ? (
        <div
          style={{
            background: "#f8fafc",
            borderRadius: "10px",
            padding: "12px",
            fontSize: "12.5px",
            color: "#64748b",
            textAlign: "center",
          }}
        >
          등록된 건기식이 아직 없어요. 제품명만 먼저 입력해서 리스트를 만들어 보세요.
        </div>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "8px" }}>
          {items.map((item) => {
            const chips = formatNutrientChips(item);
            return (
              <li
                key={item.supp_id}
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  padding: "10px 12px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "10px",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a", marginBottom: "4px" }}>
                    {item.product_name}
                  </div>
                  {chips.length > 0 ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                      {chips.map((c) => (
                        <span
                          key={c}
                          style={{
                            fontSize: "11.5px",
                            fontWeight: 700,
                            background: "#e0f2fe",
                            color: "#0369a1",
                            padding: "2px 7px",
                            borderRadius: "999px",
                          }}
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  ) : item.raw_ocr_text ? (
                    <div style={{ fontSize: "12px", color: "#475569", wordBreak: "break-word" }}>
                      {item.raw_ocr_text}
                    </div>
                  ) : (
                    <div style={{ fontSize: "11.5px", color: "#94a3b8" }}>제품명 등록됨 (함량 미입력)</div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleDelete(item.supp_id)}
                  aria-label={`${item.product_name} 삭제`}
                  style={{
                    background: "#fff",
                    border: "1px solid #fecaca",
                    color: "#dc2626",
                    borderRadius: "8px",
                    padding: "6px",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div
        style={{
          marginTop: "14px",
          paddingTop: "12px",
          borderTop: "1px dashed #cbd5e1",
          display: "grid",
          gap: "8px",
        }}
      >
        <div style={{ fontSize: "12px", fontWeight: 800, color: "#475569" }}>
          건기식 점검 · 커뮤니티 바로가기
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          <Link
            to="/care/organs/kidney"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "7px 10px",
              borderRadius: "9px",
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              color: "#047857",
              fontSize: "12px",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            <ShieldCheck size={14} />
            신장 · 식단 기록 보기
          </Link>
          <a
            href="https://www.foodsafetykorea.go.kr/portal/healthyfoodlife/searchHomeHF.do?menu_grp=MENU_NEW01&menu_no=2823"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "7px 10px",
              borderRadius: "9px",
              background: "#f1f5f9",
              border: "1px solid #cbd5e1",
              color: "#334155",
              fontSize: "12px",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            식품안전나라 제품 검색
            <ExternalLink size={12} />
          </a>
          <a
            href="https://search.naver.com/search.naver?where=article&query=%EA%B1%B4%EA%B0%95%EA%B8%B0%EB%8A%A5%EC%8B%9D%ED%92%88+%EC%A1%B0%ED%95%A9+%EC%B6%94%EC%B2%9C"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "7px 10px",
              borderRadius: "9px",
              background: "#f1f5f9",
              border: "1px solid #cbd5e1",
              color: "#334155",
              fontSize: "12px",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            건기식 조합 커뮤니티
            <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </section>
  );
}