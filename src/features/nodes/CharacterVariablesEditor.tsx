// E9 인물 상태·관계 타임라인 편집 — variables[] = {order, delta:{relationships,…}}.
// 관계 = scene id 변수(v3.0 §2.2): 최초(min order)=initial_relations, 최종=속편.
import { useTranslation } from "react-i18next";

interface RelationVals {
  affection?: number;
  hostility?: number;
  trust?: number;
  fear?: number;
}
interface Delta {
  relationships?: Record<string, RelationVals>;
  [k: string]: unknown;
}
export interface Variable {
  order?: number;
  delta?: Delta;
  [k: string]: unknown;
}
export interface CharRef {
  node_id: string;
  name: string;
}

const REL_KEYS = ["affection", "hostility", "trust", "fear"] as const;

export function CharacterVariablesEditor({
  value,
  characters,
  onChange,
}: {
  value: Variable[];
  characters: CharRef[];
  onChange: (v: Variable[]) => void;
}) {
  const { t } = useTranslation();
  const vars = value ?? [];
  const nameOf = (id: string) => characters.find((c) => c.node_id === id)?.name || id;
  const update = (i: number, next: Variable) => onChange(vars.map((v, idx) => (idx === i ? next : v)));

  const addVariable = () => {
    const maxOrder = vars.reduce((m, v) => Math.max(m, v.order ?? 0), -1);
    onChange([...vars, { order: maxOrder + 1, delta: {} }]);
  };
  const setRel = (i: number, targetId: string, key: string, val: number) => {
    const v = vars[i];
    const rels = { ...(v.delta?.relationships ?? {}) };
    rels[targetId] = { ...rels[targetId], [key]: val };
    update(i, { ...v, delta: { ...v.delta, relationships: rels } });
  };
  const addRel = (i: number, targetId: string) => {
    if (!targetId) return;
    const v = vars[i];
    const rels = { ...(v.delta?.relationships ?? {}) };
    if (!rels[targetId]) rels[targetId] = { affection: 0, hostility: 0, trust: 0, fear: 0 };
    update(i, { ...v, delta: { ...v.delta, relationships: rels } });
  };
  const removeRel = (i: number, targetId: string) => {
    const v = vars[i];
    const rels = { ...(v.delta?.relationships ?? {}) };
    delete rels[targetId];
    update(i, { ...v, delta: { ...v.delta, relationships: rels } });
  };

  return (
    <section className="panel variables">
      <h3>{t("variables.title")}</h3>
      {vars.length === 0 && <p>{t("variables.noVariables")}</p>}
      {vars.map((v, i) => {
        const rels = v.delta?.relationships ?? {};
        const available = characters.filter((c) => !(c.node_id in rels));
        return (
          <div key={i} className="variable">
            <div className="variable-head">
              <label>
                <span>{t("variables.order")}</span>
                <input
                  type="number"
                  value={v.order ?? 0}
                  onChange={(e) => update(i, { ...v, order: Number(e.target.value) })}
                />
              </label>
              <button type="button" onClick={() => onChange(vars.filter((_, idx) => idx !== i))}>
                {t("variables.removeVariable")}
              </button>
            </div>
            <div className="relations">
              <h4>{t("variables.relations")}</h4>
              {Object.entries(rels).map(([targetId, vals]) => (
                <div key={targetId} className="relation">
                  <span className="target">{nameOf(targetId)}</span>
                  {REL_KEYS.map((k) => (
                    <label key={k}>
                      <span>{t(`variables.${k}`)}</span>
                      <input
                        type="number"
                        value={vals[k] ?? 0}
                        onChange={(e) => setRel(i, targetId, k, Number(e.target.value))}
                      />
                    </label>
                  ))}
                  <button type="button" onClick={() => removeRel(i, targetId)}>
                    {t("variables.removeRelation")}
                  </button>
                </div>
              ))}
              <select value="" onChange={(e) => addRel(i, e.target.value)} disabled={available.length === 0}>
                <option value="">{t("variables.selectTarget")}</option>
                {available.map((c) => (
                  <option key={c.node_id} value={c.node_id}>
                    {c.name || c.node_id}
                  </option>
                ))}
              </select>
            </div>
          </div>
        );
      })}
      <button type="button" onClick={addVariable}>
        {t("variables.addVariable")}
      </button>
    </section>
  );
}
