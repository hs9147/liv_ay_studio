import { useState } from "react";
import { useTranslation } from "react-i18next";

import { RefUpdate, useApplyRefUpdate, useRefUpdateDiff, useRefUpdates } from "./useNodes";

function RefUpdateItem({ workId, update }: { workId: string; update: RefUpdate }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [changed, setChanged] = useState(false);
  const preview = useRefUpdateDiff(workId, update.node_id, open);
  const apply = useApplyRefUpdate();
  const data = preview.data;
  const busy = checking || apply.isPending;

  const applyReviewed = async () => {
    if (!data || busy) return;
    setChecking(true);
    setChanged(false);
    apply.reset();
    try {
      // 적용 직전에 다시 읽는다. 검토 중 소스가 바뀌었으면 새 diff를 먼저 보여준다.
      const fresh = await preview.refetch();
      if (fresh.isError || !fresh.data) return;
      if (fresh.data.from !== data.from || fresh.data.to !== data.to) {
        setChanged(true);
        return;
      }
      apply.mutate({ workNodeId: workId, refNodeId: update.node_id });
    } finally {
      setChecking(false);
    }
  };

  return (
    <li>
      <code>{update.node_id}</code>
      <span>{t("refs.versions", {
        from: update.pinned_version ?? t("refs.unpinned"), to: update.latest_version,
      })}</span>
      <button type="button" aria-expanded={open} disabled={busy}
        onClick={() => { setOpen((value) => !value); setChanged(false); }}>
        {open ? t("refs.close") : t("refs.review")}
      </button>
      {open && (
        <section className="ref-update-diff">
          {preview.isFetching && <p role="status">{t("diff.loading")}</p>}
          {preview.isError && <p role="alert">{t("refs.loadFailed")}</p>}
          {changed && <p role="alert">{t("refs.changed")}</p>}
          {data && !preview.isError && (
            <>
              <h5>{t("refs.versions", { from: data.from ?? t("refs.unpinned"), to: data.to })}</h5>
              {Object.keys(data.diff.added).length + Object.keys(data.diff.removed).length
                + Object.keys(data.diff.changed).length === 0 && <p>{t("diff.none")}</p>}
              <dl>
                {Object.entries(data.diff.added).map(([field, value]) => (
                  <div key={`added-${field}`}>
                    <dt>{t("refs.added", { field })}</dt>
                    <dd><pre>{JSON.stringify(value, null, 2)}</pre></dd>
                  </div>
                ))}
                {Object.entries(data.diff.removed).map(([field, value]) => (
                  <div key={`removed-${field}`}>
                    <dt>{t("refs.removed", { field })}</dt>
                    <dd><pre>{JSON.stringify(value, null, 2)}</pre></dd>
                  </div>
                ))}
                {Object.entries(data.diff.changed).map(([field, value]) => (
                  <div key={`changed-${field}`}>
                    <dt>{t("refs.fieldChanged", { field })}</dt>
                    <dd>
                      <p>{t("refs.before")}</p><pre>{JSON.stringify(value.from, null, 2)}</pre>
                      <p>{t("refs.after")}</p><pre>{JSON.stringify(value.to, null, 2)}</pre>
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          <button type="button" disabled={!data || preview.isError || preview.isFetching || busy}
            onClick={() => void applyReviewed()}>
            {busy ? t("refs.applying") : t("work.refApply")}
          </button>
          {apply.isError && <p role="alert">{t("refs.applyFailed")}</p>}
        </section>
      )}
    </li>
  );
}

export function RefUpdatesPanel({ workId }: { workId: string }) {
  const { t } = useTranslation();
  const updates = useRefUpdates(workId);
  return (
    <section className="ref-updates">
      <h4>{t("work.refTitle")}</h4>
      {updates.isPending && <p>{t("common.loading")}</p>}
      {updates.isError && <p role="alert">{t("refs.loadFailed")}</p>}
      {updates.data?.length === 0 && <p>{t("work.refNone")}</p>}
      {updates.data && <ul>{updates.data.map((update) => (
        <RefUpdateItem key={update.node_id} workId={workId} update={update} />
      ))}</ul>}
    </section>
  );
}
