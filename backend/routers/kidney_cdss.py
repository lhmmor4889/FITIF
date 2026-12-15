import logging
import re
from contextlib import closing
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..database import get_connection, get_write_connection
from .auth import get_current_member, owned_member_id


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/kidney", tags=["Kidney CDSS"])

# 예측 모델·약물 규칙·식단 추천 엔진은 이 저장소에서 제공하지 않는다.
# 빈 결과가 "안전"이나 "주의 사항 없음"으로 읽히지 않도록 항상 아래 상태와 안내를 함께 반환한다.
ANALYSIS_STATUS = "unavailable"
ANALYSIS_MESSAGE = (
    "분석 기능 미제공: 신장 예측, 약물 상호작용 점검, 맞춤 식단 추천을 제공하지 않습니다. "
    "결과가 비어 있어도 안전하다는 뜻이 아니니 의사·약사와 상의하세요."
)


def _ensure_supplement_table() -> None:
    try:
        conn = get_write_connection()
        try:
            conn.autocommit = True
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS public.member_supplement_profile (
                        supp_id SERIAL PRIMARY KEY,
                        member_id INTEGER NOT NULL,
                        product_name VARCHAR(120) NOT NULL DEFAULT 'OCR 등록 건기식',
                        potassium_mg NUMERIC(10, 2) NOT NULL DEFAULT 0,
                        phosphorus_mg NUMERIC(10, 2) NOT NULL DEFAULT 0,
                        sodium_mg NUMERIC(10, 2) NOT NULL DEFAULT 0,
                        magnesium_mg NUMERIC(10, 2) NOT NULL DEFAULT 0,
                        protein_g NUMERIC(10, 2) NOT NULL DEFAULT 0,
                        nephrotoxic_flags TEXT NOT NULL DEFAULT '',
                        raw_ocr_text TEXT NOT NULL DEFAULT '',
                        is_active BOOLEAN NOT NULL DEFAULT TRUE,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
        finally:
            conn.close()
    except Exception as exc:
        logger.warning("Failed to ensure member_supplement_profile table: %s", exc)


def parse_supplement_structured(text: str) -> dict[str, Any]:
    def _extract(pattern: str, default_unit: str = "mg") -> float:
        total = 0.0
        for m in re.finditer(pattern, text, re.I):
            val = float(m.group(2))
            unit = (m.group(3) or default_unit).lower()
            if default_unit == "mg" and unit == "g":
                val *= 1000.0
            elif default_unit == "g" and unit == "mg":
                val /= 1000.0
            total += val
        return round(total, 2)

    potassium_mg = _extract(r"(칼륨|potassium)\s*[:：]?\s*([0-9]+(?:\.[0-9]+)?)\s*(mg|g)?", "mg")
    magnesium_mg = _extract(r"(마그네슘|magnesium)\s*[:：]?\s*([0-9]+(?:\.[0-9]+)?)\s*(mg|g)?", "mg")
    phosphorus_mg = _extract(r"(인|phosphorus)\s*[:：]?\s*([0-9]+(?:\.[0-9]+)?)\s*(mg|g)?", "mg")
    sodium_mg = _extract(r"(나트륨|sodium)\s*[:：]?\s*([0-9]+(?:\.[0-9]+)?)\s*(mg|g)?", "mg")
    protein_g = _extract(r"(단백질|protein)\s*[:：]?\s*([0-9]+(?:\.[0-9]+)?)\s*(g|mg)?", "g")

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    product_name = "OCR 등록 건기식"
    if lines:
        first = re.sub(r"[^가-힣a-zA-Z0-9\s\-_]", "", lines[0]).strip()
        if 2 <= len(first) <= 40 and not re.match(r"^(칼륨|마그네슘|나트륨|단백질|인)\s*[0-9]", first):
            product_name = first

    return {
        "product_name": product_name,
        "potassium_mg": potassium_mg,
        "phosphorus_mg": phosphorus_mg,
        "sodium_mg": sodium_mg,
        "magnesium_mg": magnesium_mg,
        "protein_g": protein_g,
        "nephrotoxic_flags": "",
    }


def _load_member_supplements(member_id: int) -> list[dict[str, Any]]:
    _ensure_supplement_table()
    items: list[dict[str, Any]] = []
    try:
        with closing(get_connection()) as conn, conn, conn.cursor() as cur:
            cur.execute(
                """
                SELECT supp_id, product_name, potassium_mg::float, phosphorus_mg::float,
                       sodium_mg::float, magnesium_mg::float, protein_g::float,
                       nephrotoxic_flags, raw_ocr_text, is_active, created_at
                FROM public.member_supplement_profile
                WHERE member_id = %s AND is_active = TRUE
                ORDER BY created_at DESC, supp_id DESC
                LIMIT 20
                """,
                (member_id,),
            )
            for row in cur.fetchall():
                items.append({
                    "supp_id": int(row[0]),
                    "product_name": str(row[1]),
                    "potassium_mg": float(row[2] or 0.0),
                    "phosphorus_mg": float(row[3] or 0.0),
                    "sodium_mg": float(row[4] or 0.0),
                    "magnesium_mg": float(row[5] or 0.0),
                    "protein_g": float(row[6] or 0.0),
                    "nephrotoxic_flags": str(row[7] or ""),
                    "raw_ocr_text": str(row[8] or ""),
                    "is_active": bool(row[9]),
                    "created_at": row[10].isoformat() if row[10] else None,
                })
    except Exception as exc:
        logger.warning("Failed to load member_supplement_profile: %s", exc)
    return items


class SupplementSaveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product_name: str = Field(default="", max_length=120)
    raw_ocr_text: str = Field(default="", max_length=4096)


class KidneyEvaluateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    patient_features: dict[str, float] = Field(default_factory=dict, max_length=32)
    weight_kg: float = Field(default=68.0, gt=0, allow_inf_nan=False)
    uacr_mg_g: float = Field(default=45.0, ge=0, allow_inf_nan=False)
    drug_tokens: list[str] | None = Field(default=None, max_length=50)
    supplement_ocr_text: str = Field(default="", max_length=4096)
    save_supplement_to_db: bool = False
    meal_nutrition: dict[str, float] | None = None
    excluded_foods: list[str] = Field(default_factory=list)
    pinned_foods: list[str] = Field(default_factory=list)
    use_db_context: bool = True


class UnavailableSection(BaseModel):
    status: str = ANALYSIS_STATUS
    message: str = ANALYSIS_MESSAGE


class KidneyPrediction(UnavailableSection):
    predicted_next_egfr: float | None = None
    predicted_drop_pct: float | None = None
    decision_tier: str = "Unavailable"


class KidneyDurResult(UnavailableSection):
    drug_renal_alerts: list[dict[str, Any]] = Field(default_factory=list)
    official_dur_pair_alerts: list[dict[str, Any]] = Field(default_factory=list)


class KidneyDietResult(UnavailableSection):
    meal_sets: list[dict[str, Any]] = Field(default_factory=list)
    meal_set_options: list[dict[str, Any]] = Field(default_factory=list)


class KidneyContextResponse(UnavailableSection):
    patient_features: dict[str, float] = Field(default_factory=dict)
    drug_tokens: list[str] = Field(default_factory=list)
    meal_nutrition: dict[str, float] = Field(default_factory=dict)
    saved_supplements: list[dict[str, Any]] = Field(default_factory=list)
    uacr_mg_g: float | None = None
    sources: dict[str, str] = Field(default_factory=dict)
    stats: dict[str, Any] = Field(default_factory=dict)


class KidneyEvaluateResponse(UnavailableSection):
    prediction: KidneyPrediction = Field(default_factory=KidneyPrediction)
    dur: KidneyDurResult = Field(default_factory=KidneyDurResult)
    diet: KidneyDietResult = Field(default_factory=KidneyDietResult)
    reports: dict[str, Any] = Field(default_factory=dict)
    applied_features: dict[str, float] = Field(default_factory=dict)
    supplement_summary: dict[str, Any] = Field(default_factory=dict)
    saved_supplements: list[dict[str, Any]] = Field(default_factory=list)
    daily_budget: dict[str, Any] | None = None
    uacr_mg_g: float
    data_sources: dict[str, str] = Field(default_factory=dict)


@router.get("/health", response_model=UnavailableSection, dependencies=[Depends(get_current_member)])
def kidney_cdss_health():
    return UnavailableSection()


@router.get("/context", response_model=KidneyContextResponse)
def get_kidney_cdss_context(member: dict = Depends(get_current_member)):
    return KidneyContextResponse(saved_supplements=_load_member_supplements(owned_member_id(member)))


@router.get("/supplements")
def list_member_supplements(member: dict = Depends(get_current_member)):
    _ensure_supplement_table()
    member_id = owned_member_id(member)
    return {"items": _load_member_supplements(member_id)}


@router.post("/supplements")
def save_member_supplement(req: SupplementSaveRequest, member: dict = Depends(get_current_member)):
    _ensure_supplement_table()
    member_id = owned_member_id(member)
    raw_text = req.raw_ocr_text.strip()
    prod_input = req.product_name.strip()
    if not prod_input and not raw_text:
        raise HTTPException(422, "건기식 제품명 또는 영양 성분을 입력해 주세요.")
    parsed = parse_supplement_structured(f"{prod_input} {raw_text}".strip())
    prod_name = prod_input or parsed["product_name"]
    try:
        with closing(get_write_connection()) as conn, conn, conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.member_supplement_profile
                    (member_id, product_name, potassium_mg, phosphorus_mg, sodium_mg, magnesium_mg, protein_g, nephrotoxic_flags, raw_ocr_text)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING supp_id
                """,
                (
                    member_id,
                    prod_name,
                    parsed["potassium_mg"],
                    parsed["phosphorus_mg"],
                    parsed["sodium_mg"],
                    parsed["magnesium_mg"],
                    parsed["protein_g"],
                    parsed["nephrotoxic_flags"],
                    req.raw_ocr_text.strip(),
                ),
            )
            supp_id = cur.fetchone()[0]
    except Exception as exc:
        logger.exception("Failed to save supplement profile")
        raise HTTPException(500, f"건기식 성분 저장 실패: {exc}") from None

    return {"supp_id": supp_id, "parsed": {**parsed, "product_name": prod_name}, "items": _load_member_supplements(member_id)}


@router.delete("/supplements/{supp_id}")
def delete_member_supplement(supp_id: int, member: dict = Depends(get_current_member)):
    _ensure_supplement_table()
    member_id = owned_member_id(member)
    try:
        with closing(get_write_connection()) as conn, conn, conn.cursor() as cur:
            cur.execute(
                "UPDATE public.member_supplement_profile SET is_active = FALSE WHERE member_id = %s AND supp_id = %s",
                (member_id, supp_id),
            )
    except Exception as exc:
        logger.warning("Failed to deactivate supplement: %s", exc)
    return {"items": _load_member_supplements(member_id)}


@router.post("/evaluate", response_model=KidneyEvaluateResponse)
def evaluate_kidney_cdss(req: KidneyEvaluateRequest, member: dict = Depends(get_current_member)):
    member_id = owned_member_id(member)
    if req.save_supplement_to_db and req.supplement_ocr_text.strip():
        save_member_supplement(SupplementSaveRequest(raw_ocr_text=req.supplement_ocr_text), member)
    return KidneyEvaluateResponse(
        saved_supplements=_load_member_supplements(member_id) if req.use_db_context else [],
        uacr_mg_g=req.uacr_mg_g,
    )


class KidneyMealLogRequest(BaseModel):
    meal_label: str = Field(default="?? ?? ??")
    calories_kcal: float = 0.0
    protein_g: float = 0.0
    sodium_mg: float = 0.0
    potassium_mg: float = 0.0
    phosphorus_mg: float = 0.0
    meal_type: str = Field(default="dinner", max_length=24)


def _load_today_meals(member_id: int) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    try:
        with closing(get_connection()) as conn, conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, food_name, meal_type,
                       COALESCE(calories_kcal, 0)::float,
                       COALESCE(protein_g, 0)::float,
                       COALESCE(sodium_mg, 0)::float,
                       COALESCE(potassium_mg, 0)::float,
                       COALESCE(phosphorus_mg, 0)::float,
                       created_at
                FROM public.diet_intake_log
                WHERE member_id = %s AND intake_date = CURRENT_DATE
                ORDER BY created_at DESC, id DESC
                LIMIT 30
                """,
                (member_id,),
            )
            for r in cur.fetchall():
                rows.append({
                    "log_id": int(r[0]),
                    "food_name": str(r[1] or ""),
                    "meal_type": str(r[2] or "dinner"),
                    "calories_kcal": float(r[3] or 0.0),
                    "protein_g": float(r[4] or 0.0),
                    "sodium_mg": float(r[5] or 0.0),
                    "potassium_mg": float(r[6] or 0.0),
                    "phosphorus_mg": float(r[7] or 0.0),
                    "created_at": r[8].isoformat() if r[8] else None,
                })
    except Exception as exc:
        logger.warning("Failed to load today meals: %s", exc)
    return rows


@router.get("/meals/today")
def list_today_kidney_meals(current_member: dict[str, Any] = Depends(get_current_member)):
    member_id = owned_member_id(current_member)
    return {"items": _load_today_meals(member_id)}


@router.delete("/meals/{log_id}")
def delete_today_kidney_meal(log_id: int, current_member: dict[str, Any] = Depends(get_current_member)):
    member_id = owned_member_id(current_member)
    conn = get_write_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM public.diet_intake_log WHERE id = %s AND member_id = %s AND intake_date = CURRENT_DATE",
                (log_id, member_id),
            )
        conn.commit()
        return {"status": "ok", "items": _load_today_meals(member_id)}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"식단 기록 삭제 실패: {exc}") from None
    finally:
        conn.close()


@router.post("/meals/log")
def log_kidney_recommended_meal(
    req: KidneyMealLogRequest,
    current_member: dict[str, Any] = Depends(get_current_member),
):
    member_id = owned_member_id(current_member)
    raw_meal = str(getattr(req, "meal_type", "") or "").strip().lower()
    meal_map = {
        "breakfast": "breakfast",
        "아침": "breakfast",
        "lunch": "lunch",
        "점심": "lunch",
        "dinner": "dinner",
        "저녁": "dinner",
        "snack": "snack",
        "간식": "snack",
    }
    meal_type = meal_map.get(raw_meal, "dinner")
    conn = get_write_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.diet_intake_log
                    (member_id, food_name, meal_type, calories_kcal, protein_g, sodium_mg, potassium_mg, phosphorus_mg, intake_date, created_at)
                VALUES
                    (%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_DATE, NOW())
                """,
                (
                    member_id,
                    req.meal_label,
                    meal_type,
                    req.calories_kcal,
                    req.protein_g,
                    req.sodium_mg,
                    req.potassium_mg,
                    req.phosphorus_mg,
                ),
            )
        conn.commit()
        return {"status": "ok", "logged": req.meal_label, "meal_type": meal_type, "items": _load_today_meals(member_id)}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"식단 DB 기록 실패: {exc}") from None
    finally:
        conn.close()
