import { useTranslation } from "react-i18next";

import { rulebookOf } from "./rulebook";

/** 룰북 패널 — 지금 편집 중인 정의를 읽을 수 있는 형태로 보여준다.
 *
 * 깨진 초안도 저장되는 저장소다(백엔드 print 라우트 주석). 여기서도 같은 태도를
 * 취한다 — 파싱이 안 되면 그 사실만 말하고, 절이 비면 그 절을 그리지 않는다.
 * 읽을 것이 없다고 화면이 실패하지는 않는다. */
export function RulebookPanel({ text }: { text: string }) {
  const { t, i18n } = useTranslation();

  let book;
  try {
    book = rulebookOf(JSON.parse(text), i18n.language);
  } catch {
    return <p>{t("boardgame.rulebook.unreadable")}</p>;
  }

  return (
    <section>
      <h3 style={{ marginBottom: "0.2em" }}>{book.title}</h3>
      {/* 부속 정보다 — 색은 토큰이 준다. #666은 다크에서 배경에 묻혔다. */}
      <p className="rulebook-sub">
        {t("boardgame.rulebook.players", { count: Number(book.subtitle.split(" · ")[0]) })}
        {" · "}
        {book.subtitle.split(" · ")[1]}
      </p>

      {book.sections.map((s) => (
        <div key={s.key} style={{ marginTop: "1em" }}>
          {/* note는 작가가 쓴 설명이라 제목 없이 그대로 둔다. 나머지는 절 이름이 있어야
              무엇을 읽고 있는지 안다. */}
          {s.key !== "note" && <h4 style={{ margin: "0 0 0.3em" }}>{t(`boardgame.rulebook.${s.key}`)}</h4>}
          {s.key === "note" ? (
            <p style={{ margin: 0, fontStyle: "italic" }}>{s.lines[0]?.text}</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: "1.2em" }}>
              {s.lines.map((line, i) => (
                <li key={`${s.key}-${i}`}>
                  {line.label && <strong>{line.label}: </strong>}
                  <code style={{ fontSize: "0.92em" }}>{line.text}</code>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      {book.sections.length === 0 && <p>{t("boardgame.rulebook.empty")}</p>}
    </section>
  );
}
