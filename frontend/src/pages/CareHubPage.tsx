import {
  Activity,
  ArrowLeft,
  ChevronRight,
  HeartPulse,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router";
import "./HealthRecordsPage.css";

const careMenus = [
  {
    path: "/care/glucose",
    title: "혈당 추이 예측",
    description: "식사·생활 기록으로 앞으로의 혈당 흐름을 확인해요",
    icon: TrendingUp,
  },
  {
    path: "/care/organs",
    title: "합병증 위험관리",
    description: "신장 과부하 등 당뇨 관련 장기 위험도를 관리해요",
    icon: ShieldAlert,
  },
];

const complicationMenus = [
  {
    path: "/care/organs/kidney",
    title: "신장 부담 · 맞춤 식단",
    description: "분석 기능 미제공 · 저장된 영양제와 식단 기록 확인",
    icon: Activity,
  },
  {
    path: "/care/organs/cardio",
    title: "심혈관 · 혈관 부담",
    description: "혈압·대사 지표 기반 심혈관 부담 확인 (준비 중)",
    icon: HeartPulse,
  },
];

export default function CareHubPage() {
  return (
    <section className="health-records" aria-labelledby="care-hub-title">
      <h1 id="care-hub-title">맞춤관리</h1>
      <ul className="health-records__list">
        {careMenus.map(({ path, title, description, icon: Icon }) => (
          <li key={path}>
            <Link to={path} className="health-records__card">
              <span className="health-records__icon" aria-hidden="true">
                <Icon size={24} />
              </span>
              <span className="health-records__label">
                <strong>{title}</strong>
                <span>{description}</span>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ComplicationCarePage() {
  return (
    <section className="health-records" aria-labelledby="complication-care-title">
      <Link to="/care" className="health-records__back">
        <ArrowLeft size={18} aria-hidden="true" />
        맞춤관리
      </Link>
      <h1 id="complication-care-title">합병증 위험관리</h1>
      <ul className="health-records__list">
        {complicationMenus.map(({ path, title, description, icon: Icon }) => (
          <li key={path}>
            <Link to={path} className="health-records__card">
              <span className="health-records__icon" aria-hidden="true">
                <Icon size={24} />
              </span>
              <span className="health-records__label">
                <strong>{title}</strong>
                <span>{description}</span>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GlucosePredictionPage() {
  return (
    <section className="health-records">
      <Link to="/care" className="health-records__back">
        <ArrowLeft size={18} aria-hidden="true" />
        맞춤관리
      </Link>
      <h1>혈당 추이 예측</h1>
      <p>연속혈당(CGM)과 식사·생활 기록을 바탕으로 혈당 변화를 예측하는 모델을 준비 중이에요.</p>
    </section>
  );
}

export function CardioCarePage() {
  return (
    <section className="health-records">
      <Link to="/care/organs" className="health-records__back">
        <ArrowLeft size={18} aria-hidden="true" />
        합병증 위험관리
      </Link>
      <h1>심혈관 · 혈관 부담</h1>
      <p>혈압 및 대사 지표를 기반으로 심혈관 부담 추이를 확인하는 기능을 준비 중이에요.</p>
    </section>
  );
}