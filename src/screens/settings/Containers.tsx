import { useState } from 'react';
import { Plus, Ruler, Star, Trash2 } from 'lucide-react';
import type { Container, ContainerKind } from '../../types';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { containerGeometry, deleteContainer, getContainers, saveContainer } from '../../db/catalog';
import { fmt1, fmtInt } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { Button, Card, Chip, IconButton, NumberField, Screen, TextField, Empty } from '../../components/ui';
import { Sheet } from '../../components/Sheet';
import { confirmAction } from '../../components/Confirm';

const KIND_LABEL: Record<ContainerKind, string> = { plate: 'Assiette plate', bowl: 'Creuse / bol', box: 'Boîte' };

export function Containers() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const bump = useApp((s) => s.bump);
  const { data } = useQuery(getContainers, []);
  const [edit, setEdit] = useState<Partial<Container> | null>(null);

  return (
    <Screen
      title="Mes assiettes & bols"
      right={
        <IconButton label="Ajouter un contenant" onClick={() => setEdit({ kind: 'plate', circumferenceCm: 85, depthCm: null, name: '' })}>
          <Plus className="h-5 w-5" />
        </IconButton>
      }
    >
      <div className="space-y-3 pt-4">
        <Card className="border-kcal/30 bg-kcal/5">
          <div className="flex gap-3">
            <Ruler className="mt-0.5 h-5 w-5 shrink-0 text-kcal" />
            <p className="text-sm leading-relaxed text-muted">
              Fais le tour du bord extérieur avec un mètre ruban de couturière. L'app calcule le diamètre réel (D = C / π) et la surface, puis les
              transmet à l'IA comme <span className="text-ink">échelle métrique obligatoire</span> : c'est ce qui rend l'estimation des grammages fiable.
            </p>
          </div>
        </Card>

        {(data ?? []).length === 0 && <Empty title="Aucun contenant" text="Ajoute ton assiette habituelle pour des analyses précises." />}

        {(data ?? []).map((c) => {
          const g = containerGeometry(c);
          const isDefault = settings.defaultContainerId === c.id || (!settings.defaultContainerId && data?.[0]?.id === c.id);
          return (
            <Card key={c.id} onClick={() => setEdit(c)}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-semibold">
                    {c.name}
                    {isDefault && <span className="rounded-full bg-kcal/15 px-2 py-0.5 text-[10px] font-semibold text-kcal">Par défaut</span>}
                  </div>
                  <div className="num mt-1 text-xs text-muted">
                    {KIND_LABEL[c.kind]} · C {fmt1(c.circumferenceCm)} cm → ⌀ {fmt1(g.diameter)} cm · {fmtInt(g.area)} cm²
                    {c.depthCm ? ` · prof. ${fmt1(c.depthCm)} cm` : ''}
                    {g.volumeMl ? ` · ≈ ${fmtInt(g.volumeMl)} ml` : ''}
                  </div>
                </div>
                <svg width="48" height="48" viewBox="0 0 48 48" className="shrink-0">
                  <circle cx="24" cy="24" r={Math.min(22, 8 + g.diameter / 1.6)} fill="none" stroke="var(--color-line-strong)" strokeWidth="2" />
                  <circle cx="24" cy="24" r={Math.min(16, 4 + g.diameter / 2.6)} fill="none" stroke="var(--color-line)" strokeWidth="1.5" />
                </svg>
              </div>
            </Card>
          );
        })}
      </div>

      <Sheet
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? 'Modifier le contenant' : 'Nouveau contenant'}
        footer={
          edit && (
            <div className="flex gap-2">
              {edit.id && (
                <IconButton
                  label="Supprimer le contenant"
                  className="h-12 w-12 shrink-0 rounded-2xl bg-danger/15 text-danger"
                  onClick={async () => {
                    const ok = await confirmAction({ title: `Supprimer « ${edit.name} » ?`, confirmLabel: 'Supprimer le contenant', danger: true });
                    if (!ok) return;
                    await deleteContainer(edit.id!);
                    if (settings.defaultContainerId === edit.id) await update({ defaultContainerId: null });
                    bump();
                    setEdit(null);
                  }}
                >
                  <Trash2 className="h-5 w-5" />
                </IconButton>
              )}
              <Button
                variant="primary"
                full
                disabled={!edit.circumferenceCm || edit.circumferenceCm < 10}
                onClick={async () => {
                  await saveContainer({
                    id: edit.id,
                    name: edit.name || KIND_LABEL[edit.kind ?? 'plate'],
                    kind: edit.kind ?? 'plate',
                    circumferenceCm: edit.circumferenceCm ?? 85,
                    depthCm: edit.kind === 'plate' ? null : edit.depthCm ?? null,
                  });
                  haptic.success();
                  bump();
                  setEdit(null);
                }}
              >
                Enregistrer le contenant
              </Button>
            </div>
          )
        }
      >
        {edit && (
          <div className="space-y-4 pb-2">
            <TextField label="Nom" value={edit.name ?? ''} onChange={(name) => setEdit({ ...edit, name })} placeholder="Ex. Grande assiette blanche" />
            <div className="flex gap-2">
              {(Object.keys(KIND_LABEL) as ContainerKind[]).map((k) => (
                <Chip key={k} active={edit.kind === k} onClick={() => setEdit({ ...edit, kind: k })}>
                  {KIND_LABEL[k]}
                </Chip>
              ))}
            </div>
            <NumberField
              label="Circonférence mesurée"
              value={edit.circumferenceCm ?? null}
              onChange={(v) => setEdit({ ...edit, circumferenceCm: v ?? undefined })}
              suffix="cm"
            />
            {edit.kind === 'bowl' && (
              <p className="text-xs leading-relaxed text-muted">
                Pour une assiette creuse ou un bol, mesure aussi la profondeur (règle posée en travers, du bord jusqu'au fond) : l'app en déduit le
                volume utile.
              </p>
            )}
            {edit.kind !== 'plate' && (
              <NumberField
                label="Profondeur intérieure (optionnel)"
                value={edit.depthCm ?? null}
                onChange={(v) => setEdit({ ...edit, depthCm: v })}
                suffix="cm"
              />
            )}
            {edit.circumferenceCm ? (
              <div className="num rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
                Diamètre réel <span className="font-semibold text-ink">{fmt1(edit.circumferenceCm / Math.PI)} cm</span> · surface{' '}
                <span className="font-semibold text-ink">{fmtInt(containerGeometry({ circumferenceCm: edit.circumferenceCm, depthCm: edit.depthCm ?? null, kind: edit.kind ?? 'plate' }).area)} cm²</span>
              </div>
            ) : null}
            {edit.id && settings.defaultContainerId !== edit.id && (
              <Button
                full
                size="sm"
                icon={<Star className="h-4 w-4" />}
                onClick={async () => {
                  await update({ defaultContainerId: edit.id! });
                  haptic.success();
                  setEdit(null);
                }}
              >
                Définir par défaut
              </Button>
            )}
          </div>
        )}
      </Sheet>
    </Screen>
  );
}
