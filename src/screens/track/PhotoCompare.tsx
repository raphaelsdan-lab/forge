import { useEffect, useMemo, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import type { PhotoPose, ProgressPhoto } from '../../types';
import { useQuery } from '../../hooks/useQuery';
import { getPhotos } from '../../db/body';
import { photoSrc } from '../../lib/files';
import { diffDays, formatDayShort } from '../../lib/dates';
import { Chip, Empty, Screen, Segmented } from '../../components/ui';
import { POSE_LABEL } from './TrackHome';

function useSrc(p: ProgressPhoto | undefined) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setSrc(null);
    if (p) photoSrc(p.ref).then((s) => alive && setSrc(s)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [p]);
  return src;
}

export function PhotoCompare() {
  const { data } = useQuery(getPhotos, []);
  const [pose, setPose] = useState<PhotoPose>('front');
  const [mode, setMode] = useState<'slider' | 'side'>('slider');
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [afterId, setAfterId] = useState<string | null>(null);
  const [pos, setPos] = useState(50);

  const list = useMemo(() => (data ?? []).filter((p) => p.pose === pose).sort((a, b) => (a.date < b.date ? -1 : 1)), [data, pose]);
  useEffect(() => {
    setBeforeId(list[0]?.id ?? null);
    setAfterId(list[list.length - 1]?.id ?? null);
  }, [list]);

  const before = list.find((p) => p.id === beforeId);
  const after = list.find((p) => p.id === afterId);
  const sb = useSrc(before);
  const sa = useSrc(after);

  return (
    <Screen title="Avant / Après">
      <div className="space-y-4 pt-4">
        <div className="flex gap-2">
          {(Object.keys(POSE_LABEL) as PhotoPose[]).map((p) => (
            <Chip key={p} active={pose === p} onClick={() => setPose(p)}>
              {POSE_LABEL[p]}
            </Chip>
          ))}
        </div>
        {list.length < 2 ? (
          <Empty title="Il faut au moins 2 photos de cette pose" text="Prends une photo régulièrement (ex. chaque dimanche matin)." />
        ) : (
          <>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'slider', label: 'Curseur' },
                { value: 'side', label: 'Côte à côte' },
              ]}
            />
            {mode === 'slider' ? (
              <div className="relative aspect-[3/4] w-full touch-none overflow-hidden rounded-3xl bg-surface-2 select-none">
                {sa && <img src={sa} alt="Après" className="absolute inset-0 h-full w-full object-cover" />}
                {sb && (
                  <img
                    src={sb}
                    alt="Avant"
                    className="absolute inset-0 h-full w-full object-cover"
                    style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
                  />
                )}
                <div className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }}>
                  <div className="absolute top-1/2 left-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow-lg">
                    <MoveHorizontal className="h-5 w-5" />
                  </div>
                </div>
                <span className="absolute top-3 left-3 rounded-lg bg-black/70 px-2 py-1 text-xs">{before && formatDayShort(before.date)}</span>
                <span className="absolute top-3 right-3 rounded-lg bg-black/70 px-2 py-1 text-xs">{after && formatDayShort(after.date)}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={pos}
                  onChange={(e) => setPos(Number(e.target.value))}
                  className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
                  aria-label="Position du curseur avant/après"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {[sb, sa].map((s, i) => (
                  <div key={i} className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-surface-2">
                    {s && <img src={s} alt="" className="h-full w-full object-cover" />}
                    <span className="absolute top-2 left-2 rounded-lg bg-black/70 px-2 py-1 text-xs">
                      {i === 0 ? before && formatDayShort(before.date) : after && formatDayShort(after.date)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {before && after && (
              <p className="text-center text-sm text-muted">{Math.abs(diffDays(after.date, before.date))} jours d'écart</p>
            )}
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted">Avant</div>
              <div className="no-scrollbar flex gap-2 overflow-x-auto">
                {list.map((p) => (
                  <Chip key={p.id} active={p.id === beforeId} onClick={() => setBeforeId(p.id)}>
                    {formatDayShort(p.date)}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted">Après</div>
              <div className="no-scrollbar flex gap-2 overflow-x-auto">
                {list.map((p) => (
                  <Chip key={p.id} active={p.id === afterId} onClick={() => setAfterId(p.id)}>
                    {formatDayShort(p.date)}
                  </Chip>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </Screen>
  );
}
