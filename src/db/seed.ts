import { db, type Stmt } from './driver';
import { uid } from '../lib/id';
import type { Muscle } from '../types';

type SeedEx = [name: string, primary: Muscle, secondary: Muscle[]];

const EXERCISES: SeedEx[] = [
  // Pectoraux
  ['Développé couché barre', 'chest', ['triceps', 'shoulders']],
  ['Développé couché haltères', 'chest', ['triceps', 'shoulders']],
  ['Développé incliné haltères', 'chest', ['shoulders', 'triceps']],
  ['Développé incliné barre', 'chest', ['shoulders', 'triceps']],
  ['Écarté poulie vis-à-vis', 'chest', ['shoulders']],
  ['Pec deck', 'chest', []],
  ['Dips', 'chest', ['triceps', 'shoulders']],
  ['Pompes', 'chest', ['triceps', 'shoulders']],
  // Épaules
  ['Développé militaire barre', 'shoulders', ['triceps']],
  ['Développé épaules haltères', 'shoulders', ['triceps']],
  ['Élévations latérales haltères', 'shoulders', []],
  ['Élévations latérales poulie', 'shoulders', []],
  ['Oiseau / Reverse pec deck', 'shoulders', ['back']],
  ['Face pull', 'shoulders', ['back']],
  // Dos
  ['Tractions', 'back', ['biceps']],
  ['Tirage vertical poulie', 'back', ['biceps']],
  ['Rowing barre', 'back', ['biceps', 'hamstrings']],
  ['Rowing haltère unilatéral', 'back', ['biceps']],
  ['Tirage horizontal poulie', 'back', ['biceps']],
  ['Pullover poulie', 'back', []],
  ['Soulevé de terre', 'back', ['hamstrings', 'quads']],
  // Bras
  ['Curl barre EZ', 'biceps', []],
  ['Curl haltères incliné', 'biceps', []],
  ['Curl marteau', 'biceps', []],
  ['Curl poulie', 'biceps', []],
  ['Extension triceps poulie haute', 'triceps', []],
  ['Barre au front', 'triceps', []],
  ['Extension nuque haltère', 'triceps', []],
  ['Développé couché prise serrée', 'triceps', ['chest']],
  // Jambes
  ['Squat barre', 'quads', ['hamstrings', 'abs']],
  ['Presse à cuisses', 'quads', ['hamstrings']],
  ['Hack squat', 'quads', []],
  ['Fentes haltères', 'quads', ['hamstrings']],
  ['Leg extension', 'quads', []],
  ['Soulevé de terre jambes tendues', 'hamstrings', ['back']],
  ['Leg curl allongé', 'hamstrings', []],
  ['Leg curl assis', 'hamstrings', []],
  ['Hip thrust', 'hamstrings', ['quads']],
  // Abdos
  ['Crunch poulie', 'abs', []],
  ['Relevés de jambes suspendu', 'abs', []],
  ['Gainage planche', 'abs', []],
  ['Ab wheel', 'abs', ['shoulders']],
];

type SeedTpl = [name: string, exercises: [exName: string, sets: number, reps: number, rest: number][]];

const TEMPLATES: SeedTpl[] = [
  [
    'Haut du corps',
    [
      ['Développé couché barre', 3, 8, 150],
      ['Tirage vertical poulie', 3, 10, 120],
      ['Développé épaules haltères', 3, 10, 120],
      ['Rowing haltère unilatéral', 3, 10, 90],
      ['Curl barre EZ', 2, 12, 75],
      ['Extension triceps poulie haute', 2, 12, 75],
    ],
  ],
  [
    'Pecs / Épaules',
    [
      ['Développé incliné haltères', 4, 8, 150],
      ['Développé couché barre', 3, 8, 150],
      ['Écarté poulie vis-à-vis', 3, 12, 90],
      ['Développé militaire barre', 3, 8, 120],
      ['Élévations latérales haltères', 4, 15, 60],
    ],
  ],
  [
    'Dos / Bras',
    [
      ['Tractions', 4, 8, 150],
      ['Rowing barre', 3, 8, 120],
      ['Tirage horizontal poulie', 3, 12, 90],
      ['Face pull', 3, 15, 60],
      ['Curl haltères incliné', 3, 10, 75],
      ['Barre au front', 3, 10, 75],
    ],
  ],
  [
    'Jambes',
    [
      ['Squat barre', 4, 6, 180],
      ['Presse à cuisses', 3, 10, 150],
      ['Soulevé de terre jambes tendues', 3, 8, 150],
      ['Leg curl assis', 3, 12, 90],
      ['Leg extension', 3, 12, 90],
      ['Crunch poulie', 3, 15, 60],
    ],
  ],
];

export async function seedIfEmpty(): Promise<void> {
  const row = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM exercises');
  if (row && Number(row.n) > 0) return;

  const now = Date.now();
  const stmts: Stmt[] = [];
  const exIds = new Map<string, string>();

  EXERCISES.forEach(([name, primary, secondary], i) => {
    const id = uid();
    exIds.set(name, id);
    stmts.push({
      sql: 'INSERT INTO exercises (id, name, primaryMuscle, secondary, archived, createdAt) VALUES (?, ?, ?, ?, 0, ?)',
      params: [id, name, primary, JSON.stringify(secondary), now + i],
    });
  });

  TEMPLATES.forEach(([name, exs], ti) => {
    const tid = uid();
    stmts.push({
      sql: 'INSERT INTO templates (id, name, position, createdAt) VALUES (?, ?, ?, ?)',
      params: [tid, name, ti, now + ti],
    });
    exs.forEach(([exName, sets, reps, rest], pi) => {
      const exId = exIds.get(exName);
      if (!exId) return;
      stmts.push({
        sql: 'INSERT INTO template_exercises (id, templateId, exerciseId, position, sets, reps, restSec) VALUES (?, ?, ?, ?, ?, ?, ?)',
        params: [uid(), tid, exId, pi, sets, reps, rest],
      });
    });
  });

  // Contenants d'exemple (à remplacer par les vraies mesures au mètre ruban)
  stmts.push({
    sql: 'INSERT INTO containers (id, name, kind, circumferenceCm, depthCm, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
    params: [uid(), 'Assiette plate (exemple)', 'plate', 85, null, now],
  });
  stmts.push({
    sql: 'INSERT INTO containers (id, name, kind, circumferenceCm, depthCm, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
    params: [uid(), 'Bol (exemple)', 'bowl', 50, 7, now + 1],
  });

  await db.batch(stmts);
}
