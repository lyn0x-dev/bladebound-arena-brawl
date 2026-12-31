import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

const TITLE = "ساحة السيف — لعبة مبارزة بالسيوف ثلاثية الأبعاد";
const DESCRIPTION =
  "لعبة مبارزة بالسيوف ثلاثية الأبعاد بمنظور الشخص الثالث. قاتل موجات من الفرسان بالضربات المتتالية والصد والمراوغة حتى تواجه الزعيم.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

// The markup below is the original page's HUD and menu. The game (src/game/startGame.ts)
// finds these elements by id and drives them directly, so ids and structure must stay.
function Index() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import("@/game/startGame").then((m) => {
      if (!cancelled) stop = m.startGame(root);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  return (
    <div ref={rootRef} className="sword-arena">
      <div id="hud" className="a">
        <div>
          أنت
          <div className="bar">
            <i id="hp" />
          </div>
          <div className="bar">
            <i id="st" />
          </div>
          <div className="bar rage">
            <i id="rg" />
          </div>
        </div>
        <div id="info" />
      </div>
      <div id="msg" className="a" />
      <div id="touch">
        <div id="joy" className="a" />
        <div id="btns" className="a">
          <button data-k="heavy">قوية</button>
          <button data-k="light">ضربة</button>
          <button data-k="roll">تدحرج</button>
          <button data-k="block">صد</button>
        </div>
      </div>
      <div id="skills" className="a">
        <button />
        <button />
        <button />
        <button />
        <button />
      </div>
      <button id="ult" className="a">
        غضب المحارب
      </button>
      <div id="menu" className="a">
        <h1>ساحة السيف</h1>
        <p>
          اهزم خمس موجات من الفرسان ثم الزعيم.
          <br />
          الحركة: WASD أو الأسهم · ضربة متتالية: J أو الزر الأيسر · ضربة قوية: K أو الزر الأيمن
          <br />
          صد: L أو Shift (اضغط لحظة وصول الضربة لترد الهجوم) · تدحرج: المسافة · الكاميرا: الماوس ·
          المهارات: 1 2 3 4 5 · غضب المحارب (بعد امتلاء العدّاد بالصد المثالي): R · إيقاف: P أو Esc
          <br />
          سلاسل: ضربة ← ضربة ← قوية = ضربة قاضية · ضربة ← قوية ← مهارة = مهارة أقوى · أمسك 1 لإعصار أطول
        </p>
        <button id="go">ابدأ القتال</button>
      </div>
    </div>
  );
}
